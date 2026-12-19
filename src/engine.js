import { readFileSync } from 'node:fs';
import { languages as catalogLanguages } from '../public/languages.js';

export class DictionaryError extends Error {
  constructor(code, message, statusCode = 422) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function normalizeText(text) {
  if (typeof text !== 'string') {
    return '';
  }
  return text
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

function loadPhrases() {
  const data = JSON.parse(readFileSync(new URL('../data/dictionary.json', import.meta.url), 'utf8'));
  if (!Array.isArray(data.phrases)) {
    throw new Error('data/dictionary.json must contain a phrases array.');
  }
  return data.phrases;
}

function entryKey(sourceLanguage, targetLanguage, normalizedText) {
  return `${sourceLanguage}\u0000${targetLanguage}\u0000${normalizedText}`;
}

export function createDictionaryEngine({ phrases = loadPhrases(), catalog = catalogLanguages } = {}) {
  if (!Array.isArray(phrases)) {
    throw new TypeError('Dictionary phrases must be an array.');
  }

  const index = new Map();
  const textIndex = new Map();
  const coveredLanguages = new Set();
  let phraseCount = 0;
  let entryCount = 0;

  phrases.forEach((row, rowIndex) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw new Error(`Dictionary phrase at index ${rowIndex} must be an object.`);
    }
    const values = Object.entries(row).filter(
      ([code, text]) => Object.hasOwn(catalog, code) && typeof text === 'string' && text.trim()
    );
    if (values.length < 2) {
      return;
    }

    phraseCount += 1;
    for (const [code] of values) {
      coveredLanguages.add(code);
    }

    for (const [sourceLanguage, sourceText] of values) {
      const normalizedSource = normalizeText(sourceText);
      if (!normalizedSource) {
        continue;
      }
      for (const [targetLanguage, targetText] of values) {
        if (sourceLanguage === targetLanguage) {
          continue;
        }
        const entry = {
          sourceLanguage,
          targetLanguage,
          sourceText: sourceText.trim(),
          targetText: targetText.trim()
        };
        const key = entryKey(sourceLanguage, targetLanguage, normalizedSource);
        if (!index.has(key)) {
          index.set(key, []);
        }
        index.get(key).push(entry);
        entryCount += 1;

        if (!textIndex.has(normalizedSource)) {
          textIndex.set(normalizedSource, new Map());
        }
        const languageEntries = textIndex.get(normalizedSource);
        if (!languageEntries.has(sourceLanguage)) {
          languageEntries.set(sourceLanguage, []);
        }
        languageEntries.get(sourceLanguage).push(entry);
      }
    }
  });

  function detectLanguage(text) {
    const normalized = normalizeText(text);
    const candidates = normalized ? [...(textIndex.get(normalized)?.keys() ?? [])] : [];
    if (candidates.length === 0) {
      throw new DictionaryError(
        'TEXT_NOT_IN_DICTIONARY',
        'We could not detect the language because this phrase is not in the custom dictionary.'
      );
    }
    if (candidates.length > 1) {
      throw new DictionaryError(
        'AMBIGUOUS_LANGUAGE',
        'This phrase matches more than one language. Choose the source language explicitly.'
      );
    }
    return candidates[0];
  }

  function translate({ text, sourceLanguage, targetLanguage }) {
    const normalized = normalizeText(text);
    if (!normalized) {
      throw new DictionaryError('TEXT_REQUIRED', 'Enter some text to translate.', 400);
    }

    let source = sourceLanguage;
    let detectedLanguage;
    if (source === 'auto') {
      source = detectLanguage(text);
      detectedLanguage = source;
    }
    if (source === targetLanguage) {
      throw new DictionaryError('SAME_LANGUAGE', 'Source and target languages must be different.', 400);
    }

    const matches = index.get(entryKey(source, targetLanguage, normalized)) ?? [];
    if (matches.length === 0) {
      const sourceName = catalog[source] ?? source;
      const targetName = catalog[targetLanguage] ?? targetLanguage;
      throw new DictionaryError(
        'ENTRY_NOT_FOUND',
        `No ${sourceName} → ${targetName} entry exists for “${text}”. Add it to data/dictionary.json or choose another phrase.`
      );
    }

    const [primary, ...rest] = matches;
    const alternatives = [
      ...new Set(rest.map((entry) => entry.targetText).filter((text) => text && text !== primary.targetText))
    ].slice(0, 3);

    return {
      translation: primary.targetText,
      alternatives,
      matchedText: primary.sourceText,
      ...(detectedLanguage ? { detectedLanguage } : {})
    };
  }

  return {
    translate,
    detectLanguage,
    stats: {
      phraseCount,
      entryCount,
      languages: [...coveredLanguages].sort()
    }
  };
}
