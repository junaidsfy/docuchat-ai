// Local test: fake D1 (in-memory) + fake Gemini fetch.
import { onRequest } from "../functions/api/[[path]].js";

const tables = { documents: [], chunks: [] };
function stmt(sql) {
  return {
    sql, args: [],
    bind(...a) { this.args = a; return this; },
    async all() {
      if (sql.startsWith("SELECT * FROM documents")) return { results: tables.documents };
      if (sql.startsWith("SELECT text")) return { results: tables.chunks.filter(c => c.doc_id === this.args[0]).sort((a,b)=>a.idx-b.idx) };
      return { results: [] };
    },
  };
}
const DB = {
  prepare: stmt,
  async batch(stmts) {
    for (const s of stmts) {
      if (s.sql.startsWith("DELETE FROM chunks")) tables.chunks = [];
      else if (s.sql.startsWith("DELETE FROM documents")) tables.documents = [];
      else if (s.sql.startsWith("INSERT INTO documents")) tables.documents.push({ id: s.args[0], name: s.args[1], demo: s.args[2], added_at: s.args[3] });
      else if (s.sql.startsWith("INSERT INTO chunks")) tables.chunks.push({ doc_id: s.args[0], idx: s.args[1], text: s.args[2], page: s.args[3] });
    }
  },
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
const env = { DB, GEMINI_API_KEY: "test-key-not-real" };
const req = (path, method = "GET", body) => ({ request: new Request("https://x" + path, { method, body: body ? JSON.stringify(body) : undefined, headers: { "Content-Type": "application/json" } }), env });

let r = await (await onRequest(req("/api/status"))).json();
console.log("status live:", r.live === true ? "PASS" : "FAIL", r);

r = await (await onRequest(req("/api/documents", "PUT", { docs: [{ id: "d1", name: "Clinic", demo: false, addedAt: "2026-12-30", chunks: [{ text: "Laser treatment costs Rs 2,999 per session.", page: null }, { text: "Clinic timings are 10 AM to 8 PM.", page: null }] }] }))).json();
console.log("put docs:", r.ok ? "PASS" : "FAIL", r);

r = await (await onRequest(req("/api/documents"))).json();
console.log("get docs after save:", r.docs?.[0]?.chunks?.length === 2 ? "PASS" : "FAIL");

r = await (await onRequest(req("/api/ask", "POST", { question: "Laser ka price kitna hai?" }))).json();
console.log("ask price:", r.answer?.includes("2,999") ? "PASS" : "FAIL", r.answer);
console.log("prompt has context:", geminiPrompt.includes("Laser treatment costs") ? "PASS" : "FAIL");

r = await (await onRequest(req("/api/status"))).json();
const noKey = await (await onRequest({ request: new Request("https://x/api/status"), env: { DB } })).json();
console.log("status no key offline:", noKey.live === false ? "PASS" : "FAIL");
