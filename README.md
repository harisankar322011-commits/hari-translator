# Hari Translator

A custom dictionary language engine with a local phrasebook teacher, built as a dependency-free Node.js and vanilla JavaScript web app.

## Features

- Browse a catalog of 200 languages.
- Translate with a custom JSON dictionary engine—no external translation API.
- Translate known phrases in both directions and return alternative entries.
- Detect the source language when a phrase matches exactly one dictionary language.
- Search, import, and export a browser-local phrasebook.
- Practice saved phrases with local flashcards and multiple-choice quizzes.
- Use keyboard shortcuts, a responsive layout, and accessible status announcements.

The starter lexicon contains 8 phrases across 12 languages. The 200-language catalog is a language selector, not a claim of 200-language dictionary coverage. The engine intentionally returns an error instead of inventing a translation when an entry is missing.

## Quick start

1. Run `npm start` with Node.js 22 or newer.
2. Open `http://localhost:3000`.

No API key, package installation, environment file, or external translation service is required. The server binds to `127.0.0.1` by default. Set `PORT` or `HOST` only if you need a different loopback configuration.

## Extend the dictionary

Edit `data/dictionary.json`. Each object in `phrases` maps language codes to equivalent text:

```json
{
  "version": 1,
  "phrases": [
    { "en": "hello", "es": "hola", "fr": "bonjour" },
    { "en": "thank you", "es": "gracias", "fr": "merci" }
  ]
}
```

Each row needs at least two valid language codes. The engine creates direct and reverse lookups for every language pair in the row. Matching ignores case, surrounding punctuation, and repeated whitespace. Restart the server after editing the file.

This is an exact dictionary engine, not a neural machine-translation model. Add more phrase rows and languages as your lexicon grows.

## Scripts

- `npm start` - start the server.
- `npm run dev` - start the server with automatic restarts.
- `npm test` - run engine and API tests.
- `npm run check` - check JavaScript syntax.

## Project structure

- `data/dictionary.json` - editable multilingual phrase data.
- `public/` - responsive web interface and shared 200-language catalog.
- `src/engine.js` - dictionary indexing, normalization, translation, and detection.
- `src/app.js` - request validation and HTTP routing.
- `src/server.js` - loopback-only server entry point.
- `test/` - engine and API tests.
