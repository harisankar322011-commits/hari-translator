import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const publicDirectory = fileURLToPath(new URL('../public/', import.meta.url));
const maxBodyBytes = 16_384;
const defaultModel = 'mistral-5-0-nano';

export const languages = Object.freeze({
  ar: 'Arabic',
  bn: 'Bengali',
  de: 'German',
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  gu: 'Gujarati',
  hi: 'Hindi',
  it: 'Italian',
  ja: 'Japanese',
  kn: 'Kannada',
  ko: 'Korean',
  ml: 'Malayalam',
  mr: 'Marathi',
  pt: 'Portuguese',
  ru: 'Russian',
  ta: 'Tamil',
  te: 'Telugu',
  ur: 'Urdu',
  zh: 'Chinese'
});

const levels = new Set(['beginner', 'intermediate', 'advanced']);

const staticFiles = new Map([
  ['/', { name: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/index.html', { name: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/styles.css', { name: 'styles.css', type: 'text/css; charset=utf-8' }],
  ['/app.js', { name: 'app.js', type: 'text/javascript; charset=utf-8' }],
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

function validateLessonInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be a JSON object.', 'INVALID_BODY');
  }
  if (!Object.hasOwn(languages, body.language)) {
    throw new HttpError(400, 'Choose a supported language.', 'INVALID_LANGUAGE');
  }
  if (!levels.has(body.level)) {
    throw new HttpError(400, 'Choose beginner, intermediate, or advanced.', 'INVALID_LEVEL');
  }
  return { language: body.language, level: body.level };
}

async function callMistral({ fetchImpl, apiKey, model, messages, temperature, jsonMode = false }) {
  if (!apiKey) {
    throw new HttpError(
      503,
      'AI features are not configured. Add MISTRAL_API_KEY to .env and restart the server.',
      'AI_NOT_CONFIGURED'
    );
  }

  const payload = { model, temperature, messages };
  if (jsonMode) {
    payload.response_format = { type: 'json_object' };
  }

  let response;
  try {
    response = await fetchImpl('https://api.mistral.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(payload)
    });
  } catch {
    throw new HttpError(502, 'The AI service could not be reached. Please try again.', 'AI_UNAVAILABLE');
  }

  if (!response.ok) {
    throw new HttpError(502, 'The AI service could not complete the request. Please try again.', 'AI_REQUEST_FAILED');
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new HttpError(502, 'The AI service returned an invalid response.', 'AI_INVALID_RESPONSE');
  }

  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new HttpError(502, 'The AI service returned an empty response.', 'AI_EMPTY_RESPONSE');
  }
  return content.trim();
}

function parseLesson(content) {
  const normalized = content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let lesson;
  try {
    lesson = JSON.parse(normalized);
  } catch {
    throw new HttpError(502, 'The lesson service returned invalid JSON.', 'AI_INVALID_LESSON');
  }

  const question = typeof lesson?.question === 'string' ? lesson.question.trim() : '';
  const explanation = typeof lesson?.explanation === 'string' ? lesson.explanation.trim() : '';
  const answer = typeof lesson?.answer === 'string' ? lesson.answer.trim() : '';
  const options = Array.isArray(lesson?.options)
    ? lesson.options.map((option) => (typeof option === 'string' ? option.trim() : option))
    : [];
  const validOptions =
    options.length === 4 &&
    options.every((option) => typeof option === 'string' && option.length > 0) &&
    new Set(options).size === 4;

  if (!question || !explanation || !validOptions || !options.includes(answer)) {
    throw new HttpError(502, 'The lesson service returned an incomplete lesson.', 'AI_INVALID_LESSON');
  }

  return { question, options, answer, explanation };
}

async function handleTranslate(req, res, options) {
  const input = validateTranslationInput(await readJson(req));
  const translation = await callMistral({
    ...options,
    temperature: 0.2,
    messages: [
      {
        role: 'system',
        content: `You are an expert translator and language teacher. Translate the user's text from ${languages[input.sourceLanguage]} to ${languages[input.targetLanguage]}. Preserve the meaning, tone, names, and formatting. Return only the translation, without quotes or explanations.`
      },
      { role: 'user', content: input.text }
    ]
  });

  sendJson(res, 200, { ...input, translation });
}

async function handleLesson(req, res, options) {
  const input = validateLessonInput(await readJson(req));
  const content = await callMistral({
    ...options,
    temperature: 0.7,
    jsonMode: true,
    messages: [
      {
        role: 'system',
        content: `You are a patient language teacher. Create one practical multiple-choice lesson for a ${input.level} learner of ${languages[input.language]}. Return only a JSON object with exactly these keys: question, options, answer, explanation. Options must be an array of exactly four unique strings. Answer must exactly match one option. Make the question clear, the distractors plausible, and the explanation concise and encouraging.`
      },
      {
        role: 'user',
        content: `Create a ${input.level} ${languages[input.language]} lesson about everyday communication.`
      }
    ]
  });

  sendJson(res, 200, { ...input, ...parseLesson(content) });
}

async function handleApi(req, res, pathname, options) {
  if (pathname === '/api/health') {
    if (req.method !== 'GET') {
      throw new HttpError(405, 'Method not allowed.', 'METHOD_NOT_ALLOWED');
    }
    sendJson(res, 200, { ok: true, aiConfigured: Boolean(options.apiKey) });
    return;
  }

  if (pathname === '/api/translate') {
    if (req.method !== 'POST') {
      throw new HttpError(405, 'Method not allowed.', 'METHOD_NOT_ALLOWED');
    }
    await handleTranslate(req, res, options);
    return;
  }

  if (pathname === '/api/lesson') {
    if (req.method !== 'POST') {
      throw new HttpError(405, 'Method not allowed.', 'METHOD_NOT_ALLOWED');
    }
    await handleLesson(req, res, options);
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

export function createApp({
  fetchImpl = globalThis.fetch,
  apiKey = process.env.MISTRAL_API_KEY,
  model = process.env.MISTRAL_MODEL || defaultModel
} = {}) {
  const options = { fetchImpl, apiKey, model };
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
