NOTE: `docuchat-ai.pages.dev` naam pehle se kisi aur ka hai, isliye project naam `docuchat-ai-junaid` rakho.

# Deploy steps (one time)

Laptop par (JUNAIDPC), project folder mein:

1. Database banao:
   `npx wrangler d1 create docuchat-ai-db`
   Jo database_id mile, woh `wrangler.toml` mein REPLACE_AFTER_D1_CREATE ki jagah daalo.
2. Website + backend deploy karo:
   `npx wrangler pages deploy public --project-name=docuchat-ai-junaid`
3. Gemini key secret mein daalo (key screen par dikhegi nahi):
   `npx wrangler pages secret put GEMINI_API_KEY --project-name=docuchat-ai-junaid`
   Key paste karke Enter dabao.
4. Dobara deploy karo taaki secret lag jaye:
   `npx wrangler pages deploy public --project-name=docuchat-ai-junaid`
5. Kholo: https://docuchat-ai-junaid.pages.dev — upar Live indicator green hona chahiye.
   Data daalo, sawal poochho, refresh karke dekho data waisa hi rahega.

GitHub: github.com/new par public repo `docuchat-ai` banao, phir:
`git remote add origin https://github.com/junaidsfy/docuchat-ai.git`
`git push -u origin main`

## SaaS Phase 1 preview deploy

Branch `saas-phase1` par kaam hua hai, live demo (main) untouched hai.
Preview ke liye laptop se:

```
git fetch origin
git checkout saas-phase1
npx wrangler pages deploy public --project-name=docuchat-ai-junaid --branch=saas-phase1
```

Preview URL: https://saas-phase1.docuchat-ai-junaid.pages.dev
Dashboard: /app.html — signup karke data daalo, widget test karo.

Preview secrets (alag se lagane padenge, production wale preview mein nahi aate):
`npx wrangler pages secret put GEMINI_API_KEY --project-name=docuchat-ai-junaid --env preview`
Isi tarah RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET (pehle TEST keys) aur
GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET.
Secret lagane ke baad ek baar phir deploy karo.
D1 tables backend khud bana leta hai (ensureTables), migration file
`migrations/0002_saas.sql` record ke liye hai.
