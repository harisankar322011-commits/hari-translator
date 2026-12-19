# Hari Translator

A thoughtful language translator and teacher built as a dependency-free Node.js and vanilla JavaScript web app.

## Features

- Translate between 20 world languages with Mistral AI.
- Practice with interactive vocabulary and translation lessons.
- Review saved phrases and track practice progress locally in your browser.
- Use a responsive, accessible interface on any device.

## Quick start

1. Copy `.env.example` to `.env` and add your Mistral API key.
2. Run `npm start`.
3. Open `http://localhost:3000`.

The server binds to `127.0.0.1` by default. Translation and AI-generated lessons require `MISTRAL_API_KEY`; the interface, phrasebook, and local progress tracking work without credentials.

## Scripts

- `npm start` - start the production server.
- `npm run dev` - start the server with automatic restarts.
- `npm test` - run the automated tests.
- `npm run check` - check JavaScript syntax.

## Project structure

- `public/` - responsive web interface.
- `src/app.js` - request validation, AI integration, and HTTP routing.
- `src/server.js` - server entry point and environment loading.
- `test/` - automated tests.
