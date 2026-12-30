# DocuChat AI

A RAG AI chatbot: add your data (PDF, Excel, Word, text), then ask questions.
Answers come only from your data, in proper English.

## How it works

- Frontend: static site in `public/` (Cloudflare Pages)
- Backend: Cloudflare Pages Functions in `functions/api/` — picks the most
  relevant chunks, asks Gemini (`gemini-2.5-flash`), returns the answer
- Data: documents and chunks are stored in Cloudflare D1 (`docuchat-ai-db`),
  so data survives refresh and device changes
- The Gemini API key lives only as a Cloudflare secret (`GEMINI_API_KEY`).
  It is never in the code, never in GitHub, and never sent to the browser.
- The Live indicator at the top is green when the AI answers, red when offline.

## Deploy

```bash
npx wrangler d1 create docuchat-ai-db   # put the id in wrangler.toml
npx wrangler pages deploy public --project-name=docuchat-ai
npx wrangler pages secret put GEMINI_API_KEY --project-name=docuchat-ai
```

Built by Junaid Saifi.
