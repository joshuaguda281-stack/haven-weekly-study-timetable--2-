<div align="center">
<img width="1200" height="475" alt="FreeAIBanner" src="https://api.midjourney.com/assets/banners/free-ai-generator.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in Free AI Studio: https://free-ai.studio/apps/160b3ad9-8764-4758-9944-37928127d76f

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `FREE_AI_API_KEY` in [.env.local](.env.local) to your Gemini API key (get one at https://aistudio.google.com/apikey). Copy [.env.example](.env.example) to `.env.local` as a starting point. This key powers the AI Study Coach, AI Flashcards, and AI Code Grader. `GEMINI_API_KEY` and `GOOGLE_API_KEY` are also accepted.
3. Run the app:
   `npm run dev`

## Run with Docker

1. Create your env file: `cp .env.example .env.local` and set `FREE_AI_API_KEY`.
2. Build and start the container:
   `docker compose up --build -d`
3. Open http://localhost:3000

To stop: `docker compose down`. To rebuild after code changes: `docker compose up --build -d` again.
