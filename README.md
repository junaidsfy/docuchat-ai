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

## SaaS (Phase 1)

Businesses sign up at `/app.html`, add their data, and get a chatbot they can
put on their website with one line (`public/widget.js`). Plans: Starter ₹1,499/month (1,000 questions), Growth ₹2,499
(3,000), Pro ₹3,999 (8,000). One-time setup ₹999, free for the first 5
businesses. Free trial: 200 questions, 7 days. Clients never see any API key —
questions are counted against their packet in D1.

Secrets needed on Cloudflare Pages (production + preview):
`GEMINI_API_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`,
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (Google login button appears
only when the Google secrets are set; redirect URI is
`/api/auth/google/callback` on the same domain).

Tests: `node test/saas.test.mjs` (35 checks, fake Gemini/Razorpay),
`node test/protection.test.mjs` (21 checks), `node test/security.test.mjs`
(39 attack checks), `node test/channels.test.mjs` (25 channel checks).

## Channels (Phase 3 Instagram + Phase 4 WhatsApp)

One Meta webhook for both: `GET/POST /api/webhooks/meta` (verify token
handshake + `X-Hub-Signature-256` check; bad signature = no reply, no
packet deduction). Customer DM/message goes through the same answer path
as the website widget — packet counting, rate limit, repeat cache,
off-topic strikes with owner number. Duplicate webhook retries are
ignored by message id, so the packet is never cut twice. Channel access
tokens are stored AES-GCM encrypted (`CHANNEL_ENCRYPTION_KEY`), never
returned to the browser; one WhatsApp/Instagram account can connect to
only one business. Dashboard Step 2 has connect/disconnect per channel.

Meta app setup: Callback URL `/api/webhooks/meta`, Redirect URL
`/api/auth/meta/callback` (same preview/production domain).
Extra secrets: `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`,
`CHANNEL_ENCRYPTION_KEY`. Client accounts additionally need Meta App
Review + Business Verification (Advanced Access); own/test accounts work
with Standard Access. Privacy policy: `/privacy.html`, data deletion:
`/data-deletion.html`.

Load protection: one visitor can ask 10 questions/minute, then gets a
"wait a minute" message. Repeat questions are answered from a 6-hour
cache — no AI load and no packet deduction (data updates clear the
cache). Questions with no overlap with the business data are turned
away without calling the AI or deducting the packet; after 3 such
questions in an hour the visitor is shown the owner's phone/WhatsApp
number (set in the dashboard). Gemini calls run through a queue
(max 3 at once, line up to 30, one retry on 429); if the platform is
very busy (30 AI answers/minute, env `GEMINI_GLOBAL_PER_MINUTE`) the
visitor gets a "try again in a minute" message with the owner's
number and no packet deduction. The dashboard shows 30-day counts:
stopped, repeats answered free, off-topic turned away.

Low-question alert: when 100 or 10% questions remain (or the packet ends),
the dashboard shows a clear banner with a one-tap extra-packet button
(500 questions ₹749, 1,000 questions ₹1,499 — adds to the current packet).
An email alert is built in and sends once per threshold via Resend when
`RESEND_API_KEY` and `EMAIL_FROM` secrets are set; until then only the
dashboard banner shows.

## Email verification, password reset, payment webhook

Signup par verification email jata hai (Resend, `RESEND_API_KEY` +
`EMAIL_FROM` secrets); link 24 ghante, ek baar. Password reset link
1 ghanta, ek baar, reset par purane session bekaar. Token database
mein sirf hash mein rehte hain.

Trial chatbot tabhi verified email maangta hai jab `EMAIL_FROM` apne
verified domain ka ho. Test sender (`onboarding@resend.dev`) sirf
account owner ko bhejta hai, isliye us haalat mein rok band rehti hai
taaki customer band na ho — domain verify karke `EMAIL_FROM` badalte
hi rok apne aap chalu ho jayegi. Google login wale verified maane
jate hain; is feature se pehle ke account bhi.

Razorpay webhook: `POST /api/webhooks/razorpay`, signature
`RAZORPAY_WEBHOOK_SECRET` se check hoti hai (secret na ho to 503).
`payment.captured` / `order.paid` par amount server record se milakar
packet/plan ek hi baar credit hota hai — customer tab band kar de tab
bhi. Dashboard setup: Razorpay Dashboard → Settings → Webhooks →
URL `https://<domain>/api/webhooks/razorpay`, events `payment.captured`,
`order.paid`, `payment.failed`; wahi secret preview secret
`RAZORPAY_WEBHOOK_SECRET` mein rakho.

Tests: `node test/auth-email.test.mjs` (35 checks).

## Security precautions 38-50 (2026-12-31)

Login par email khabar (ghante mein ek), password reset par purane
session band, disposable email par signup band, gmail alias se dobara
trial band, chatbot prompt mein sirf apni dukaan ka data + leak rok,
demo par bhi global bheed cap, Razorpay refund/chargeback webhook par
packet/plan wapas ghate (`refund.created`, `refund.processed`,
`payment.dispute.created` events bhi webhook mein jodo), apna data
export (`/api/business/export`, dashboard mein "Download my data"),
audit log (`/api/business/audit` apna, `/api/master/audit` sirf
`MASTER_EMAILS` list wale owner — list khaali ho to sab band), email
link hamesha apne domain ke (`PUBLIC_ORIGIN` env se badal sakte ho),
7 din idle session band, error hamesha generic.
Tests: `node test/security-38-50.test.mjs` (41 checks).
