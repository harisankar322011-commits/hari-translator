# Hari Translator

An online language translator with a local language teacher, built as a dependency-free Node.js and vanilla JavaScript web app.

## Features

- Browse a catalog of 200 languages.
- Translate online through MyMemory’s keyless free public API, with alternative translations and request timeouts.
- Fall back to a browser-local translation cache when the provider is unavailable.
- Search, import, and export a browser-local phrasebook.
- Practice saved phrases with local flashcards and multiple-choice quizzes.
- Track practice progress locally and use keyboard shortcuts, a responsive layout, and accessible status announcements.

The only external service is MyMemory’s free public translation API. Translation text is sent to MyMemory and requires internet access; the phrasebook and teacher work locally. Provider rate limits and language coverage apply, and unsupported language pairs return a clear error.

## Quick start

1. Run `npm start` with Node.js 22 or newer.
2. Open `http://localhost:3000`.

No API key, package installation, or environment file is required. The server binds to `127.0.0.1` by default. Set `PORT` or `HOST` only if you need a different loopback configuration.

## Scripts

- `npm start` - start the server.
- `npm run dev` - start the server with automatic restarts.
- `npm test` - run the automated tests.
- `npm run check` - check JavaScript syntax.

## Project structure

- `public/` - responsive web interface and the shared 200-language catalog.
- `src/app.js` - request validation, public-provider integration, and HTTP routing.
- `src/server.js` - loopback-only server entry point.
- `test/` - automated tests with mocked provider responses.
