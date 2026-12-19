import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../src/app.js';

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

function aiResponse(content, status = 200) {
  const body = status === 200 ? { choices: [{ message: { content } }] } : { error: 'upstream failure' };
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

test('health endpoint reports server and AI configuration', async () => {
  await withServer({ apiKey: 'test-key' }, async (base) => {
    const { response, data } = await request(base, '/api/health');
    assert.equal(response.status, 200);
    assert.deepEqual(data, { ok: true, aiConfigured: true });
  });
});

test('static app is served with security headers', async () => {
  await withServer({}, async (base) => {
    const { response, text } = await request(base, '/');
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(text, /Hari/);
  });
});

test('translation validates text and languages before calling AI', async () => {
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
  });
});

test('translation returns the AI translation and sends the expected request', async () => {
  let capturedRequest;
  const fetchImpl = async (url, init) => {
    capturedRequest = { url, init, body: JSON.parse(init.body) };
    return aiResponse('Bonjour le monde');
  };

  await withServer({ apiKey: 'test-key', model: 'test-model', fetchImpl }, async (base) => {
    const { response, data } = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'Hello world', sourceLanguage: 'en', targetLanguage: 'fr' }
    });
    assert.equal(response.status, 200);
    assert.equal(data.translation, 'Bonjour le monde');
    assert.equal(data.sourceLanguage, 'en');
    assert.equal(data.targetLanguage, 'fr');
    assert.equal(capturedRequest.url, 'https://api.mistral.ai/v1/chat/completions');
    assert.equal(capturedRequest.body.model, 'test-model');
    assert.equal(capturedRequest.body.messages[1].content, 'Hello world');
  });
});

test('translation explains when AI credentials are missing', async () => {
  await withServer({ apiKey: '' }, async (base) => {
    const { response, data } = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'Hello', sourceLanguage: 'en', targetLanguage: 'es' }
    });
    assert.equal(response.status, 503);
    assert.equal(data.code, 'AI_NOT_CONFIGURED');
    assert.match(data.error, /MISTRAL_API_KEY/);
  });
});

test('translation hides upstream failures behind a useful error', async () => {
  const fetchImpl = async () => aiResponse('', 500);
  await withServer({ apiKey: 'test-key', fetchImpl }, async (base) => {
    const { response, data } = await request(base, '/api/translate', {
      method: 'POST',
      body: { text: 'Hello', sourceLanguage: 'en', targetLanguage: 'es' }
    });
    assert.equal(response.status, 502);
    assert.equal(data.code, 'AI_REQUEST_FAILED');
    assert.doesNotMatch(data.error, /upstream failure/);
  });
});

test('lesson endpoint returns a validated multiple-choice lesson', async () => {
  const lesson = {
    question: 'How do you say hello in Spanish?',
    options: ['Hola', 'Adiós', 'Gracias', 'Por favor'],
    answer: 'Hola',
    explanation: 'Hola is the common greeting for hello.'
  };
  const fetchImpl = async () => aiResponse(JSON.stringify(lesson));

  await withServer({ apiKey: 'test-key', fetchImpl }, async (base) => {
    const { response, data } = await request(base, '/api/lesson', {
      method: 'POST',
      body: { language: 'es', level: 'beginner' }
    });
    assert.equal(response.status, 200);
    assert.deepEqual(data, { language: 'es', level: 'beginner', ...lesson });
  });
});

test('lesson endpoint rejects malformed AI lessons', async () => {
  const fetchImpl = async () =>
    aiResponse(JSON.stringify({ question: 'Hello?', options: ['one'], answer: 'one', explanation: 'No.' }));

  await withServer({ apiKey: 'test-key', fetchImpl }, async (base) => {
    const { response, data } = await request(base, '/api/lesson', {
      method: 'POST',
      body: { language: 'es', level: 'beginner' }
    });
    assert.equal(response.status, 502);
    assert.equal(data.code, 'AI_INVALID_LESSON');
  });
});

test('lesson endpoint validates the requested level', async () => {
  await withServer({}, async (base) => {
    const { response, data } = await request(base, '/api/lesson', {
      method: 'POST',
      body: { language: 'es', level: 'expert' }
    });
    assert.equal(response.status, 400);
    assert.equal(data.code, 'INVALID_LEVEL');
  });
});

test('unknown API routes return a JSON 404', async () => {
  await withServer({}, async (base) => {
    const { response, data } = await request(base, '/api/missing');
    assert.equal(response.status, 404);
    assert.equal(data.code, 'NOT_FOUND');
  });
});
