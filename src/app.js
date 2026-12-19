import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { languages } from '../public/languages.js';

const publicDirectory = fileURLToPath(new URL('../public/', import.meta.url));
const maxBodyBytes = 16_384;
const defaultTranslatorUrl = 'https://api.mymemory.translated.net/get';

const staticFiles = new Map([
  ['/', { name: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/index.html', { name: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/styles.css', { name: 'styles.css', type: 'text/css; charset=utf-8' }],
  ['/app.js', { name: 'app.js', type: 'text/javascript; charset=utf-8' }],
  ['/languages.js', { name: 'languages.js', type: 'text/javascript; charset=utf-8' }],
  ['/favicon.svg', { name: 'favicon.svg', type: 'image/svg+xml' }]
]);

class HttpError extends Error {
  constructor(statusCode, message, code = 'REQUEST_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; base-uri 'self'; connect-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data:; object-src 'none'; script-src 'self'; style-src 'self'"
  );
}

function sendJson(res, statusCode, body) {
  if (res.headersSent) {
    res.end();
    return;
  }
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store'
  });
  res.end(payload);
}

async function readJson(req) {
  const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new HttpError(415, 'Content-Type must be application/json.', 'UNSUPPORTED_MEDIA_TYPE');
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBodyBytes) {
      throw new HttpError(413, 'Request body is too large.', 'PAYLOAD_TOO_LARGE');
    }
    chunks.push(chunk);
  }

  if (size === 0) {
    throw new HttpError(400, 'Request body is required.', 'EMPTY_BODY');
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.', 'INVALID_JSON');
  }
}

function validateTranslationInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be a JSON object.', 'INVALID_BODY');
  }

  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) {
    throw new HttpError(400, 'Text is required.', 'TEXT_REQUIRED');
  }
  if (text.length > 2_000) {
    throw new HttpError(400, 'Text cannot exceed 2,000 characters.', 'TEXT_TOO_LONG');
  }

  const { sourceLanguage, targetLanguage } = body;
  if (!Object.hasOwn(languages, sourceLanguage)) {
    throw new HttpError(400, 'Choose a supported source language.', 'INVALID_SOURCE_LANGUAGE');
  }
  if (!Object.hasOwn(languages, targetLanguage)) {
    throw new HttpError(400, 'Choose a supported target language.', 'INVALID_TARGET_LANGUAGE');
  }
  if (sourceLanguage === targetLanguage) {
    throw new HttpError(400, 'Source and target languages must be different.', 'SAME_LANGUAGE');
  }

  return { text, sourceLanguage, targetLanguage };
}

async function callPublicTranslator({ fetchImpl, translatorUrl }, input) {
  const url = new URL(translatorUrl);
  url.searchParams.set('q', input.text);
  url.searchParams.set('langpair', `${input.sourceLanguage}|${input.targetLanguage}`);

  let response;
  try {
    response = await fetchImpl(url.toString(), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000)
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new HttpError(504, 'The public translation service timed out. Please try again.', 'TRANSLATION_TIMEOUT');
    }
    throw new HttpError(502, 'The public translation service could not be reached. Please try again.', 'TRANSLATION_UNAVAILABLE');
  }

  if (response.status === 429) {
    throw new HttpError(429, 'The public translation quota has been reached. Please try again later.', 'PROVIDER_RATE_LIMITED');
  }
  if (!response.ok) {
    throw new HttpError(502, 'The public translation service could not complete the request. Please try again.', 'TRANSLATION_FAILED');
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new HttpError(502, 'The public translation service returned an invalid response.', 'TRANSLATION_INVALID_RESPONSE');
  }

  const providerStatus = Number(data?.responseStatus);
  if (data?.quotaFinished || providerStatus === 429) {
    throw new HttpError(429, 'The public translation quota has been reached. Please try again later.', 'PROVIDER_RATE_LIMITED');
  }

  const translatedText = data?.responseData?.translatedText;
  const providerDetails = String(data?.responseDetails ?? '');
  if (providerStatus !== 200 || /language/i.test(providerDetails)) {
    if (/language/i.test(providerDetails)) {
      throw new HttpError(422, 'The public provider does not support this language pair. Try another pair.', 'LANGUAGE_PAIR_UNSUPPORTED');
    }
    throw new HttpError(502, 'The public translation service could not translate this text. Please try again.', 'TRANSLATION_FAILED');
  }

  if (typeof translatedText !== 'string' || !translatedText.trim()) {
    throw new HttpError(422, 'The public provider does not have a translation for this language pair or text. Try another pair.', 'LANGUAGE_PAIR_UNSUPPORTED');
  }

  const translation = translatedText.trim();
  const alternatives = Array.isArray(data?.matches)
    ? [
        ...new Set(
          data.matches
            .map((match) => (typeof match?.translation === 'string' ? match.translation.trim() : ''))
            .filter((alternative) => alternative && alternative !== translation)
        )
      ].slice(0, 3)
    : [];

  return { translation, alternatives };
}

async function handleTranslate(req, res, options) {
  const input = validateTranslationInput(await readJson(req));
  const result = await callPublicTranslator(options, input);
  sendJson(res, 200, { ...input, ...result, provider: 'MyMemory' });
}

async function handleApi(req, res, pathname, options) {
  if (pathname === '/api/health') {
    if (req.method !== 'GET') {
      throw new HttpError(405, 'Method not allowed.', 'METHOD_NOT_ALLOWED');
    }
    sendJson(res, 200, { ok: true, provider: 'MyMemory', languageCount: Object.keys(languages).length });
    return;
  }

  if (pathname === '/api/languages') {
    if (req.method !== 'GET') {
      throw new HttpError(405, 'Method not allowed.', 'METHOD_NOT_ALLOWED');
    }
    sendJson(res, 200, { languages, count: Object.keys(languages).length });
    return;
  }

  if (pathname === '/api/translate') {
    if (req.method !== 'POST') {
      throw new HttpError(405, 'Method not allowed.', 'METHOD_NOT_ALLOWED');
    }
    await handleTranslate(req, res, options);
    return;
  }

  throw new HttpError(404, 'API route not found.', 'NOT_FOUND');
}

async function handleRequest(req, res, options) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    await handleApi(req, res, url.pathname, options);
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    throw new HttpError(405, 'Method not allowed.', 'METHOD_NOT_ALLOWED');
  }

  const staticFile = staticFiles.get(url.pathname);
  if (!staticFile) {
    throw new HttpError(404, 'Page not found.', 'NOT_FOUND');
  }

  const content = await readFile(path.join(publicDirectory, staticFile.name));
  res.writeHead(200, {
    'Content-Type': staticFile.type,
    'Content-Length': content.length,
    'Cache-Control': staticFile.name === 'index.html' ? 'no-cache' : 'public, max-age=300'
  });
  res.end(req.method === 'HEAD' ? undefined : content);
}

export function createApp({ fetchImpl = globalThis.fetch, translatorUrl = defaultTranslatorUrl } = {}) {
  const options = { fetchImpl, translatorUrl };
  return (req, res) => {
    setSecurityHeaders(res);
    handleRequest(req, res, options).catch((error) => {
      if (error instanceof HttpError) {
        sendJson(res, error.statusCode, { error: error.message, code: error.code });
        return;
      }
      console.error(error);
      sendJson(res, 500, { error: 'Something went wrong. Please try again.', code: 'INTERNAL_ERROR' });
    });
  };
}
