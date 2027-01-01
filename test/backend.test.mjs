// Local test: real SQLite behind a D1-shaped adapter + fake Gemini fetch.
import { DatabaseSync } from "node:sqlite";
import { onRequest } from "../functions/api/[[path]].js";

const sqlite = new DatabaseSync(":memory:");
function stmt(sql) {
  return {
    sql, args: [],
    bind(...a) { this.args = a; return this; },
    async first() { return sqlite.prepare(sql).get(...this.args) || null; },
    async all() { return { results: sqlite.prepare(sql).all(...this.args) }; },
    async run() { const r = sqlite.prepare(sql).run(...this.args); return { meta: { changes: Number(r.changes) } }; },
  };
}
const DB = {
  prepare: stmt,
  async batch(stmts) { for (const s of stmts) await s.run(); },
};
let geminiPrompt = "";
globalThis.fetch = async (url, opts) => {
  if (String(url).includes(":generateContent")) {
    geminiPrompt = JSON.parse(opts.body).contents[0].parts[0].text;
    const answer = geminiPrompt.includes("Laser treatment costs")
      ? "Laser treatment costs Rs 2,999 per session."
      : "This information is not available in your data.";
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: answer }] } }] }) };
  }
  return { ok: true, json: async () => ({}) };
};
const env = { DB, GEMINI_API_KEY: "test-key", DEMO_OWNER_EMAILS: "owner@example.com" };
const req = (path, method = "GET", body, cookie) => ({
  request: new Request("https://x" + path, {
    method,
    body: body ? JSON.stringify(body) : undefined,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
  }),
  env,
});

let failed = 0;
const check = (name, cond, extra = "") => { console.log(name + ":", cond ? "PASS" : "FAIL", cond ? "" : extra); if (!cond) failed++; };

let res = await onRequest(req("/api/status"));
let r = await res.json();
check("status live", r.live === true, JSON.stringify(r));
check("status server+ai alag", r.server === true && r.ai === true, JSON.stringify(r));

// demo data badalne ke liye login zaroori hai
res = await onRequest(req("/api/auth/signup", "POST", { email: "owner@example.com", password: "password123", businessName: "Clinic" }));
const cookie = (res.headers.get("set-cookie") || "").split(";")[0];
r = await (await onRequest(req("/api/documents", "PUT", { docs: [{ id: "d1", name: "Clinic", demo: false, addedAt: "2026-12-30", chunks: [{ text: "Laser treatment costs Rs 2,999 per session.", page: null }, { text: "Clinic timings are 10 AM to 8 PM.", page: null }] }] }, cookie))).json();
check("put docs", r.ok === true, JSON.stringify(r));

r = await (await onRequest(req("/api/documents"))).json();
check("get docs after save", r.docs?.[0]?.chunks?.length === 2);

r = await (await onRequest(req("/api/ask", "POST", { question: "Laser ka price kitna hai?" }))).json();
check("ask price", !!r.answer?.includes("2,999"), r.answer);
check("prompt has context", geminiPrompt.includes("Laser treatment costs"));

const noKey = await (await onRequest({ request: new Request("https://x/api/status"), env: { DB } })).json();
check("status no key offline", noKey.live === false);

process.exit(failed ? 1 : 0);
