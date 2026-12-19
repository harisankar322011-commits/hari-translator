import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { languageCodes, languages } from '../public/languages.js';

async function withServer(options, run) {
  const server = http.createServer(createApp(options));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
}

async function request(base, pathname, { method = 'GET', body } = {}) {
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  return { response, data, text };
}

function providerResponse({ text = 'Hola', status = 200, quotaFinished = false, details = '', matches = [] } = {}) {
  return new Response(
    JSON.stringify({
      responseData: { translatedText: text },
      responseStatus: status,
      quotaFinished,
      responseDetails: details,
      matches
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

test('health endpoint reports the public provider and catalog size', async () => {
  await withServer({}, async (base) => {
    const { response, data } = await request(base, '/api/health');
    assert.equal(response.status, 200);
    assert.deepEqual(data, { ok: true, provider: 'MyMemory', languageCount: 200 });
  });
});

test('language catalog contains 200 unique languages', async () => {
  assert.equal(languageCodes.length, 200);
  assert.equal(new Set(languageCodes).size, 200);
  assert.equal(Object.keys(languages).length, 200);

  await withServer({}, async (base) => {
    const { response, data } = await request(base, '/api/languages');
    assert.equal(response.status, 200);
    assert.equal(data.count, 200);
    assert.equal(data.languages.en, 'English');
    assert.equal(data.languages.es, 'Spanish');
    assert.equal(data.languages.yue, 'Cantonese');
  });
});

test('static app and shared catalog module are served with security headers', async () => {
  await withServer({}, async (base) => {
    const page = await request(base, '/');
    assert.equal(page.response.status, 200);
    assert.match(page.response.headers.get('content-type'), /text\/html/);
    assert.match(page.response.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(page.text, /200-language catalog/);
    assert.match(page.text, /translation-alternatives/);
    assert.match(page.text, /phrasebook-search/);

    const catalog = await request(base, '/languages.js');
    assert.equal(catalog.response.status, 200);
    assert.match(catalog.response.headers.get('content-type'), /text\/javascript/);
    assert.match(catalog.text, /languageCodes/);
  });
});

test('translation validates text and languages before calling the provider', async () => {
  await withServer({}, async (base) => {
    const missingText = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: ' ', sourceLanguage: 'en', targetLanguage: 'fr' }
    });
    assert.equal(missingText.response.status, 400);
    assert.equal(missingText.data.code, 'TEXT_REQUIRED');

    const sameLanguage = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'Hello', sourceLanguage: 'en', targetLanguage: 'en' }
    });
    assert.equal(sameLanguage.response.status, 400);
    assert.equal(sameLanguage.data.code, 'SAME_LANGUAGE');

    const unknownLanguage = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'Hello', sourceLanguage: 'en', targetLanguage: 'not-a-language' }
    });
    assert.equal(unknownLanguage.response.status, 400);
    assert.equal(unknownLanguage.data.code, 'INVALID_TARGET_LANGUAGE');
  });
});

test('translation uses the keyless public provider and returns its translation', async () => {
  let capturedUrl;
  let capturedInit;
  const fetchImpl = async (url, init) => {
    capturedUrl = url;
    capturedInit = init;
    return providerResponse({ text: 'Bonjour' });
  };

  await withServer({ fetchImpl }, async (base) => {
    const { response, data } = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'Hello world', sourceLanguage: 'en', targetLanguage: 'fr' }
    });
    assert.equal(response.status, 200);
    assert.equal(data.translation, 'Bonjour');
    assert.equal(data.provider, 'MyMemory');
    const providerUrl = new URL(capturedUrl);
    assert.equal(providerUrl.origin, 'https://api.mymemory.translated.net');
    assert.equal(providerUrl.searchParams.get('q'), 'Hello world');
    assert.equal(providerUrl.searchParams.get('langpair'), 'en|fr');
    assert.equal(capturedInit.headers.Authorization, undefined);
    assert.ok(capturedInit.signal);
  });
});

test('translation returns unique provider alternatives', async () => {
  const fetchImpl = async () =>
    providerResponse({
      text: 'Bonjour',
      matches: [
        { translation: 'Bonjour' },
        { translation: 'Salut' },
        { translation: 'Salut' },
        { translation: 'Coucou' },
        { translation: '' }
      ]
    });

  await withServer({ fetchImpl }, async (base) => {
    const { response, data } = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'Hello', sourceLanguage: 'en', targetLanguage: 'fr' }
    });
    assert.equal(response.status, 200);
    assert.deepEqual(data.alternatives, ['Salut', 'Coucou']);
  });
});

test('provider timeouts return a gateway timeout', async () => {
  const fetchImpl = async () => {
    const error = new Error('timed out');
    error.name = 'TimeoutError';
    throw error;
  };

  await withServer({ fetchImpl }, async (base) => {
    const { response, data } = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'Hello', sourceLanguage: 'en', targetLanguage: 'es' }
    });
    assert.equal(response.status, 504);
    assert.equal(data.code, 'TRANSLATION_TIMEOUT');
  });
});

test('unsupported provider pairs return a clear client error', async () => {
  const fetchImpl = async () => providerResponse({ text: null });
  await withServer({ fetchImpl }, async (base) => {
    const { response, data } = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'Hello', sourceLanguage: 'en', targetLanguage: 'aa' }
    });
    assert.equal(response.status, 422);
    assert.equal(data.code, 'LANGUAGE_PAIR_UNSUPPORTED');
  });
});

test('provider language errors are not exposed as internal details', async () => {
  const fetchImpl = async () => providerResponse({ text: null, status: 400, details: 'INVALID TARGET LANGUAGE' });
  await withServer({ fetchImpl }, async (base) => {
    const { response, data } = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'Hello', sourceLanguage: 'en', targetLanguage: 'aa' }
    });
    assert.equal(response.status, 422);
    assert.equal(data.code, 'LANGUAGE_PAIR_UNSUPPORTED');
    assert.doesNotMatch(data.error, /INVALID TARGET/);
  });
});

test('provider quota responses return a retryable rate-limit error', async () => {
  const fetchImpl = async () => providerResponse({ text: null, quotaFinished: true });
  await withServer({ fetchImpl }, async (base) => {
    const { response, data } = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'Hello', sourceLanguage: 'en', targetLanguage: 'es' }
    });
    assert.equal(response.status, 429);
    assert.equal(data.code, 'PROVIDER_RATE_LIMITED');
  });
});

test('provider outages return a useful gateway error', async () => {
  const fetchImpl = async () => new Response('unavailable', { status: 503 });
  await withServer({ fetchImpl }, async (base) => {
    const { response, data } = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'Hello', sourceLanguage: 'en', targetLanguage: 'es' }
    });
    assert.equal(response.status, 502);
    assert.equal(data.code, 'TRANSLATION_FAILED');
  });
});

test('removed AI lesson routes return JSON 404 responses', async () => {
  await withServer({}, async (base) => {
    const { response, data } = await request(base, '/api/lesson', {
      method: 'POST',
      body: { language: 'es', level: 'beginner' }
    });
    assert.equal(response.status, 404);
    assert.equal(data.code, 'NOT_FOUND');
  });
});
