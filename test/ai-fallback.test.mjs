// AI fallback test: Gemini fail -> Groq, Groq fail -> OpenRouter,
// teeno fail -> saaf error aur packet nahi katega.
// Run: node test/ai-fallback.test.mjs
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
const DB = { prepare: stmt, async batch(stmts) { for (const s of stmts) await s.run(); } };

// har provider ka jawab/fail test se control hota hai
const behaviour = { gemini: 200, groq: 200, openrouter: 200 };
const calls = { gemini: 0, groq: 0, openrouter: 0 };
const prompts = {};
const seenAuth = {};
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  const provider = u.includes("generativelanguage") ? "gemini"
    : u.includes("api.groq.com") ? "groq"
    : u.includes("openrouter.ai") ? "openrouter" : null;
  if (!provider) return { ok: true, json: async () => ({}) };
  // status check wale halke call (GET) alag ginne hain
  if (!opts.method || opts.method === "GET") {
    return { ok: behaviour[provider] === 200, status: behaviour[provider], json: async () => ({}) };
  }
  calls[provider]++;
  const body = JSON.parse(opts.body);
  prompts[provider] = provider === "gemini"
    ? body.contents[0].parts[0].text
    : body.messages[0].content;
  seenAuth[provider] = opts.headers.Authorization || opts.headers["x-goog-api-key"] || "";
  const status = behaviour[provider];
  if (status !== 200) return { ok: false, status, json: async () => ({}) };
  const answer = "Masala chai costs 20 rupees.";
  return provider === "gemini"
    ? { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: answer }] } }] }) }
    : { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: answer } }] }) };
};

const env = { DB, GEMINI_API_KEY: "test-gemini", GROQ_API_KEY: "test-groq", OPENROUTER_API_KEY: "test-openrouter" };

let passed = 0, failed = 0;
function check(name, cond, extra = "") {
  console.log((cond ? "PASS" : "FAIL"), name, cond ? "" : extra);
  cond ? passed++ : failed++;
}
async function call(path, method = "GET", body, cookie, ip) {
  const res = await onRequest({
    request: new Request("https://x" + path, {
      method,
      body: body ? JSON.stringify(body) : undefined,
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
        ...(ip ? { "CF-Connecting-IP": ip } : {}),
      },
    }),
    env,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, cookie: (res.headers.get("set-cookie") || "").split(";")[0] };
}
const ask = (key, question, ip) => call("/api/widget/ask", "POST", { key, question }, null, ip);

let r = await call("/api/auth/signup", "POST", { name: "Asha", email: "asha@example.com", password: "password123", businessName: "Asha Chai" });
const cookie = r.cookie, key = r.data.business.publicKey;
await call("/api/business/documents", "PUT", { docs: [{ id: "d1", name: "Menu", addedAt: "2026-12-31", chunks: [{ text: "Masala chai costs 20 rupees. Open 7 AM to 10 PM.", page: null }] }] }, cookie);
const used = () => sqlite.prepare("SELECT questions_used FROM businesses LIMIT 1").get().questions_used;

// 1) Gemini chal raha hai: Groq/OpenRouter ko haath nahi lagega
r = await ask(key, "masala chai price alpha?", "1.0.0.1");
check("gemini se jawab", r.data.answer?.includes("20 rupees"), JSON.stringify(r.data));
check("groq/openrouter nahi chale", calls.groq === 0 && calls.openrouter === 0, JSON.stringify(calls));
check("packet ek kata", used() === 1);

// 2) Gemini limit (429): Groq jawab dega, packet ek hi katega
behaviour.gemini = 429;
r = await ask(key, "masala chai price beta?", "1.0.0.2");
check("gemini 429 -> groq se jawab", r.data.answer?.includes("20 rupees") && calls.groq === 1, JSON.stringify({ d: r.data, calls }));
check("openrouter nahi chala", calls.openrouter === 0);
check("packet ek hi kata", used() === 2);
check("groq key header mein gayi", seenAuth.groq === "Bearer test-groq");
check("groq prompt gemini jaisa hi", prompts.groq === prompts.gemini);

// 3) Gemini + Groq fail: OpenRouter jawab dega
behaviour.gemini = 500; behaviour.groq = 429;
r = await ask(key, "masala chai price gamma?", "1.0.0.3");
check("gemini+groq fail -> openrouter se jawab", r.data.answer?.includes("20 rupees") && calls.openrouter === 1, JSON.stringify({ d: r.data, calls }));
check("packet ek hi kata", used() === 3);
check("openrouter prompt bhi waisa hi", prompts.openrouter === prompts.gemini);
check("jawab mein key nahi leak", !JSON.stringify(r.data).includes("test-"));

// 4) Teeno fail: saaf error, packet nahi katega
behaviour.openrouter = 503;
r = await ask(key, "masala chai price delta?", "1.0.0.4");
check("teeno fail -> saaf offline jawab", r.status === 200 && r.data.aiOffline === true && r.data.answer.includes("offline"), JSON.stringify(r.data));
check("teeno fail par packet nahi kata", used() === 3 && r.data.questionsLeft === 197, JSON.stringify(r.data));

// 5) Teeno par limit (429): busy message, packet nahi katega
behaviour.gemini = 429; behaviour.groq = 429; behaviour.openrouter = 429;
r = await ask(key, "masala chai price epsilon?", "1.0.0.5");
check("teeno 429 -> busy message", r.data.busy === true, JSON.stringify(r.data));
check("busy par packet nahi kata", used() === 3);

// 6) Sirf Groq key ho (Gemini key na ho): phir bhi chalega
delete env.GEMINI_API_KEY; delete env.OPENROUTER_API_KEY;
behaviour.groq = 200;
r = await ask(key, "masala chai price zeta?", "1.0.0.6");
check("sirf groq key se jawab", r.data.answer?.includes("20 rupees"), JSON.stringify(r.data));

// 7) Koi key nahi: saaf 503, packet nahi katega
delete env.GROQ_API_KEY;
const usedBefore = used();
r = await ask(key, "masala chai price eta?", "1.0.0.7");
check("koi key nahi -> 503 offline", r.status === 503, JSON.stringify(r));
check("key na ho to packet nahi kata", used() === usedBefore);

// 8) Status: kaun si key lagi hai dikhe, key value nahi
env.GROQ_API_KEY = "test-groq"; env.OPENROUTER_API_KEY = "test-openrouter";
behaviour.groq = 200; behaviour.openrouter = 200;
r = await call("/api/status");
check("status live + providers", r.data.live === true && r.data.providers.groq === true && r.data.providers.gemini === false, JSON.stringify(r.data));
check("status mein key nahi leak", !JSON.stringify(r.data).includes("test-"));

// 9) Owner AI test: har provider ka haal, login bina nahi
r = await call("/api/business/ai-test", "POST", {});
check("ai-test login bina band", r.status === 401, JSON.stringify(r));
r = await call("/api/business/ai-test", "POST", {}, cookie);
check("ai-test: groq/openrouter ok, gemini no-key",
  r.data.providers?.groq === "ok" && r.data.providers?.openrouter === "ok" && r.data.providers?.gemini === "no-key",
  JSON.stringify(r.data));

behaviour.groq = 401;
r = await call("/api/business/ai-test", "POST", {}, cookie);
check("ai-test fail par error code dikhe, key nahi",
  r.data.providers?.groq === "fail:groq-http-401" && !JSON.stringify(r.data).includes("test-"),
  JSON.stringify(r.data));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
