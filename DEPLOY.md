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
