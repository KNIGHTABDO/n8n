# n8n Workflow Studio

Dark-themed web app to describe a workflow and iteratively generate a full n8n workflow JSON using Gemini 2.x Flash, with inspiration from local example workflows.

## Setup

1. Ensure you have Node 18+.
2. Place your existing n8n workflow JSON files into `workflows/`.
3. Install dependencies:

```bash
npm install
```

4. Configure environment:

```bash
cp .env.example .env
# Edit .env and add GEMINI_API_KEY if you want real Gemini
```

5. Run the server:

```bash
npm run dev
```

Open `http://localhost:3000`.

## How it works
- Indexes `workflows/*.json` and exposes a search endpoint.
- Iterative AI endpoint `/api/ai/step` that either asks for more info or returns a final workflow JSON.
- Frontend shows similar workflows, Q&A, and the generated JSON with copy and n8n link.

## Gemini
- If `GEMINI_API_KEY` is set, uses `@google/generative-ai` with `GEMINI_MODEL` (default `gemini-2.0-flash-exp`).
- Without a key, a stub generator returns a basic workflow after minimal input.

## Deploy notes
- Keep API keys server-side.
- Place production workflows under `workflows/` before starting the server.