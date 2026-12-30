// DocuChat AI backend — Cloudflare Pages Functions.
// The Gemini API key lives only in the GEMINI_API_KEY secret on Cloudflare.
// Documents and chunks are stored in the D1 database bound as DB.

const MODEL = "gemini-2.5-flash";
const NOT_AVAILABLE = "This information is not available in your data.";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

async function ensureTables(db) {
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, name TEXT, demo INTEGER, added_at TEXT)"
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS chunks (id INTEGER PRIMARY KEY AUTOINCREMENT, doc_id TEXT, idx INTEGER, text TEXT, page INTEGER)"
    ),
  ]);
}

async function getDocuments(db) {
  await ensureTables(db);
  const docs = (await db.prepare("SELECT * FROM documents ORDER BY added_at").all()).results || [];
  const out = [];
  for (const d of docs) {
    const chunks =
      (await db
        .prepare("SELECT text, page FROM chunks WHERE doc_id = ? ORDER BY idx")
        .bind(d.id)
        .all()).results || [];
    out.push({
      id: d.id,
      name: d.name,
      demo: !!d.demo,
      addedAt: d.added_at,
      chunks: chunks.map((c) => ({ text: c.text, page: c.page })),
    });
  }
  return out;
}

async function putDocuments(db, docs) {
  await ensureTables(db);
  const stmts = [db.prepare("DELETE FROM chunks"), db.prepare("DELETE FROM documents")];
  for (const d of docs.slice(0, 50)) {
    stmts.push(
      db
        .prepare("INSERT INTO documents (id, name, demo, added_at) VALUES (?, ?, ?, ?)")
        .bind(String(d.id), String(d.name || "Document"), d.demo ? 1 : 0, String(d.addedAt || ""))
    );
    (d.chunks || []).slice(0, 2000).forEach((c, i) => {
      stmts.push(
        db
          .prepare("INSERT INTO chunks (doc_id, idx, text, page) VALUES (?, ?, ?, ?)")
          .bind(String(d.id), i, String(c.text || "").slice(0, 4000), c.page ?? null)
      );
    });
  }
  await db.batch(stmts);
}

const STOP = new Set(
  "the a an is are was were what when where which who how why can could do does did in on at of to for and or with my your our it this that be have has kya hai hain ka ki ke ko mein me se aur kab kahan kaise kitna kitni".split(" ")
);
const SYNONYMS = {
  price: ["price", "cost", "charge", "fee", "daam", "rate"],
  timing: ["timing", "timings", "time", "hours", "open", "samaya", "baje"],
  appointment: ["appointment", "book", "booking", "visit"],
  address: ["address", "location", "pata", "kahan"],
};

function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

function topChunks(question, docs, limit = 4) {
  const qTokens = tokenize(question);
  const expanded = new Set(qTokens);
  for (const [key, words] of Object.entries(SYNONYMS)) {
    if (words.some((w) => qTokens.includes(w))) words.forEach((w) => expanded.add(w)), expanded.add(key);
  }
  const ranked = [];
  let order = 0;
  for (const doc of docs) {
    for (const chunk of doc.chunks || []) {
      const text = String(chunk.text || "").toLowerCase();
      let score = 0;
      for (const t of expanded) if (text.includes(t)) score += qTokens.includes(t) ? 2 : 1;
      ranked.push({ text: chunk.text, score, order: order++ });
    }
  }
  ranked.sort((a, b) => b.score - a.score || a.order - b.order);
  const positive = ranked.filter((r) => r.score > 0);
  return (positive.length ? positive : ranked).slice(0, limit);
}

async function askGemini(env, question, context) {
  const prompt =
    "You are DocuChat AI. Answer the user's question using only the information below.\n" +
    "Rules:\n" +
    "1. Always reply in clear, proper English, even if the question or the information is in another language.\n" +
    "2. Use only the information below. Do not add anything from outside it.\n" +
    "3. Never mention documents, sources, sections, or where the information came from. No citations, no labels, no headings.\n" +
    "4. Keep the answer short and clear, in plain text.\n" +
    `5. If the answer is not in the information, reply exactly: "${NOT_AVAILABLE}"\n\n` +
    "Information:\n" + context + "\n\nQuestion: " + question;
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 800, thinkingConfig: { thinkingBudget: 0 } },
      }),
    }
  );
  if (!res.ok) throw new Error("gemini-http-" + res.status);
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim();
  if (!text) throw new Error("gemini-empty");
  return text;
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "") || "/";

  try {
    if (path === "/api/status" && request.method === "GET") {
      if (!env.GEMINI_API_KEY) return json({ live: false, reason: "no-key" });
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}`,
        { headers: { "x-goog-api-key": env.GEMINI_API_KEY } }
      );
      return json({ live: res.ok });
    }

    if (path === "/api/documents" && request.method === "GET") {
      return json({ docs: await getDocuments(env.DB) });
    }

    if (path === "/api/documents" && request.method === "PUT") {
      const body = await request.json().catch(() => null);
      if (!body || !Array.isArray(body.docs)) return json({ error: "docs array required" }, 400);
      await putDocuments(env.DB, body.docs);
      return json({ ok: true, docs: body.docs.length });
    }

    if (path === "/api/ask" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      const question = String(body?.question || "").trim().slice(0, 1000);
      if (!question) return json({ error: "question required" }, 400);
      if (!env.GEMINI_API_KEY) return json({ error: "AI is offline" }, 503);
      const docs = await getDocuments(env.DB);
      const top = topChunks(question, docs);
      if (!top.length) return json({ answer: NOT_AVAILABLE });
      const context = top.map((r) => r.text).join("\n\n---\n\n");
      const answer = await askGemini(env, question, context);
      return json({ answer });
    }

    return json({ error: "not found" }, 404);
  } catch (err) {
    return json({ error: "backend error" }, 502);
  }
}
