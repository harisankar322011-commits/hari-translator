import assert from 'node:assert/strict';
import test from 'node:test';
import { createDictionaryEngine, normalizeText } from '../src/engine.js';

const phrases = [
  { en: 'hello', es: 'hola', fr: 'bonjour' },
  { en: 'good morning', es: 'buenos días', fr: 'bonjour' },
  { en: 'no', es: 'no', fr: 'non' }
];

test('normalization handles case, punctuation, Unicode, and whitespace', () => {
  assert.equal(normalizeText('  “Hello   WORLD!”  '), 'hello world');
  assert.equal(normalizeText('¿Cómo estás?'), 'cómo estás');
  assert.equal(normalizeText('  HELLO\nWORLD  '), 'hello world');
});

test('dictionary translates in both directions and returns alternatives', () => {
  const engine = createDictionaryEngine({ phrases });
  assert.equal(engine.translate({ text: 'Hello!', sourceLanguage: 'en', targetLanguage: 'es' }).translation, 'hola');
  assert.equal(engine.translate({ text: 'hola', sourceLanguage: 'es', targetLanguage: 'en' }).translation, 'hello');
  assert.deepEqual(
    engine.translate({ text: 'bonjour', sourceLanguage: 'fr', targetLanguage: 'en' }).alternatives,
    ['good morning']
  );
});

test('dictionary detects known languages and rejects ambiguous detection', () => {
  const engine = createDictionaryEngine({ phrases });
  const result = engine.translate({ text: 'hello', sourceLanguage: 'auto', targetLanguage: 'es' });
  assert.equal(result.detectedLanguage, 'en');
  assert.equal(result.translation, 'hola');
  assert.throws(
    () => engine.translate({ text: 'no', sourceLanguage: 'auto', targetLanguage: 'fr' }),
    (error) => error.code === 'AMBIGUOUS_LANGUAGE'
  );
});

test('dictionary reports missing entries instead of inventing translations', () => {
  const engine = createDictionaryEngine({ phrases });
  assert.throws(
    () => engine.translate({ text: 'unknown phrase', sourceLanguage: 'en', targetLanguage: 'es' }),
    (error) => error.code === 'ENTRY_NOT_FOUND'
  );
  assert.throws(
    () => engine.detectLanguage('unknown phrase'),
    (error) => error.code === 'TEXT_NOT_IN_DICTIONARY'
  );
});

test('starter dictionary loads eight phrases across twelve languages', () => {
  const engine = createDictionaryEngine();
  assert.equal(engine.stats.phraseCount, 8);
  assert.equal(engine.stats.languages.length, 12);
  assert.equal(engine.translate({ text: 'hello', sourceLanguage: 'en', targetLanguage: 'hi' }).translation, 'हैलो');
});

test('invalid dictionary rows fail explicitly', () => {
  assert.throws(() => createDictionaryEngine({ phrases: [null] }), /index 0/);
});
