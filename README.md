# Math Class Assistant

Next.js app for math tutoring with image input and proposition-grounded citations, using any OpenAI-compatible API (OpenAI, Qwen/DashScope, etc).

## Features

- Chat workspace with text + drag/drop image input.
- Two chat tabs: `Tutor` and `Assignments` (paper-friendly formatted workings).
- API route for GPT-4o text/vision responses.
- API route supports OpenAI-compatible endpoints (including Qwen via DashScope).
- Proposition retrieval from parsed course PDFs in `Content/`.
- Citation badges linking directly to source PDFs/pages.
- Markdown + LaTeX rendering with KaTeX.

## Setup

1. Install dependencies:

```bash
npm install
```

2. Configure environment:

```bash
cp .env.example .env.local
```

Provider examples:

- OpenAI:
  - `OPENAI_API_KEY=...`
  - `OPENAI_MODEL=gpt-4o`
- Qwen (DashScope):
  - `OPENAI_API_KEY=...`
  - `OPENAI_BASE_URL=https://dashscope-intl.aliyuncs.com/compatible-mode/v1`
  - `OPENAI_MODEL=qwen-vl-max-latest`
  - `OPENAI_USE_RESPONSE_FORMAT=false`

3. Build proposition index from course PDFs:

```bash
npm run parse:propositions
```

4. Start development server:

```bash
npm run dev
```

## Key Paths

- `app/page.tsx`: main shell.
- `components/chat-shell.tsx`: chat UI and client logic.
- `app/api/chat/route.ts`: OpenAI integration and course grounding.
- `app/api/source/route.ts`: serves PDFs for clickable citations.
- `scripts/build-propositions.ts`: parses PDFs into `data/propositions.json`.
- `lib/proposition-store.ts`: retrieval and context formatting.
