import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { createDictionaryEngine } from '../src/engine.js';
import { languageCodes, languages } from '../public/languages.js';

const testPhrases = [
  { en: 'hello', es: 'hola', fr: 'bonjour' },
  { en: 'thank you', es: 'gracias', fr: 'merci' },
  { en: 'good morning', es: 'buenos días', fr: 'bonjour' },
  { en: 'yes', es: 'sí', fr: 'oui' },
  { en: 'no', es: 'no', fr: 'non' }
];

async function withTestServer(run) {
  const engine = createDictionaryEngine({ phrases: testPhrases });
  const server = http.createServer(createApp({ engine }));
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

test('health endpoint reports dictionary engine statistics', async () => {
  await withTestServer(async (base) => {
    const { response, data } = await request(base, '/api/health');
    assert.equal(response.status, 200);
    assert.deepEqual(data, {
      ok: true,
      engine: 'dictionary',
      languageCount: 200,
      phraseCount: 5,
      coveredLanguageCount: 3
    });
  });
});

test('language catalog contains 200 unique languages', async () => {
  assert.equal(languageCodes.length, 200);
  assert.equal(new Set(languageCodes).size, 200);
  assert.equal(Object.keys(languages).length, 200);

  await withTestServer(async (base) => {
    const { response, data } = await request(base, '/api/languages');
    assert.equal(response.status, 200);
    assert.equal(data.count, 200);
    assert.equal(data.languages.en, 'English');
    assert.equal(data.languages.es, 'Spanish');
    assert.equal(data.languages.yue, 'Cantonese');
  });
});

test('static app and shared catalog module are served with security headers', async () => {
  await withTestServer(async (base) => {
    const page = await request(base, '/');
    assert.equal(page.response.status, 200);
    assert.match(page.response.headers.get('content-type'), /text\/html/);
    assert.match(page.response.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(page.text, /200-language catalog/);
    assert.match(page.text, /Custom dictionary engine/);
    assert.match(page.text, /translation-alternatives/);
    assert.match(page.text, /phrasebook-search/);

    const catalog = await request(base, '/languages.js');
    assert.equal(catalog.response.status, 200);
    assert.match(catalog.response.headers.get('content-type'), /text\/javascript/);
    assert.match(catalog.text, /languageCodes/);
  });
});

test('engine endpoint exposes dictionary coverage', async () => {
  await withTestServer(async (base) => {
    const { response, data } = await request(base, '/api/engine');
    assert.equal(response.status, 200);
    assert.deepEqual(data, {
      engine: 'dictionary',
      phraseCount: 5,
      entryCount: 30,
      languages: ['en', 'es', 'fr']
    });
  });
});

test('translation performs exact and reverse dictionary lookups', async () => {
  await withTestServer(async (base) => {
    const forward = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: ' Hello! ', sourceLanguage: 'en', targetLanguage: 'es' }
    });
    assert.equal(forward.response.status, 200);
    assert.equal(forward.data.translation, 'hola');
    assert.equal(forward.data.engine, 'Hari Dictionary');

    const reverse = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'hola', sourceLanguage: 'es', targetLanguage: 'en' }
    });
    assert.equal(reverse.response.status, 200);
    assert.equal(reverse.data.translation, 'hello');
  });
});

test('translation returns dictionary alternatives', async () => {
  await withTestServer(async (base) => {
    const { response, data } = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'bonjour', sourceLanguage: 'fr', targetLanguage: 'en' }
    });
    assert.equal(response.status, 200);
    assert.equal(data.translation, 'hello');
    assert.deepEqual(data.alternatives, ['good morning']);
  });
});

test('translation detects a known source language', async () => {
  await withTestServer(async (base) => {
    const { response, data } = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'hello', sourceLanguage: 'auto', targetLanguage: 'es' }
    });
    assert.equal(response.status, 200);
    assert.equal(data.sourceLanguage, 'en');
    assert.equal(data.detectedLanguage, 'en');
    assert.equal(data.translation, 'hola');
  });
});

test('dictionary errors explain ambiguous and missing phrases', async () => {
  await withTestServer(async (base) => {
    const ambiguous = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'no', sourceLanguage: 'auto', targetLanguage: 'fr' }
    });
    assert.equal(ambiguous.response.status, 422);
    assert.equal(ambiguous.data.code, 'AMBIGUOUS_LANGUAGE');

    const missing = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'unknown phrase', sourceLanguage: 'en', targetLanguage: 'es' }
    });
    assert.equal(missing.response.status, 422);
    assert.equal(missing.data.code, 'ENTRY_NOT_FOUND');

    const undetected = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'unknown phrase', sourceLanguage: 'auto', targetLanguage: 'es' }
    });
    assert.equal(undetected.response.status, 422);
    assert.equal(undetected.data.code, 'TEXT_NOT_IN_DICTIONARY');
  });
});

test('translation validates text and language selections', async () => {
  await withTestServer(async (base) => {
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

    const invalidTarget = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'Hello', sourceLanguage: 'en', targetLanguage: 'auto' }
    });
    assert.equal(invalidTarget.response.status, 400);
    assert.equal(invalidTarget.data.code, 'INVALID_TARGET_LANGUAGE');
  });
});

test('removed lesson routes return JSON 404 responses', async () => {
  await withTestServer(async (base) => {
    const { response, data } = await request(base, '/api/lesson', {
      method: 'POST',
      body: { language: 'es', level: 'beginner' }
    });
    assert.equal(response.status, 404);
    assert.equal(data.code, 'NOT_FOUND');
  });
});
