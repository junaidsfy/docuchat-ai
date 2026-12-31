// Load protection test: rate limit, repeat cache, faltu sawal par owner
// number, bheed par busy message, Gemini queue. Run: node test/protection.test.mjs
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

let geminiCalls = 0, geminiNow = 0, geminiPeak = 0, geminiDelayMs = 0;
globalThis.fetch = async (url, opts = {}) => {
  if (String(url).includes(":generateContent")) {
    geminiCalls++; geminiNow++; geminiPeak = Math.max(geminiPeak, geminiNow);
    if (geminiDelayMs) await new Promise((r) => setTimeout(r, geminiDelayMs));
    geminiNow--;
    const prompt = JSON.parse(opts.body).contents[0].parts[0].text;
    const answer = prompt.includes("Masala chai costs 20")
      ? "Masala chai costs 20 rupees. Open 7 AM to 10 PM."
      : "This information is not available in your data.";
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: answer }] } }] }) };
  }
  return { ok: true, json: async () => ({}) };
};
const env = { DB, GEMINI_API_KEY: "test-key" };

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

// setup: chai shop + data + owner phone
let r = await call("/api/auth/signup", "POST", { name: "Asha", email: "asha@example.com", password: "password123", businessName: "Asha Chai" });
const cookie = r.cookie, key = r.data.business.publicKey;
await call("/api/business/documents", "PUT", { docs: [{ id: "d1", name: "Menu", addedAt: "2026-12-31", chunks: [{ text: "Masala chai costs 20 rupees. Open 7 AM to 10 PM.", page: null }] }] }, cookie);
r = await call("/api/business", "PATCH", { contactPhone: "+91 98765 43210" }, cookie);
check("owner phone saved", r.data.business.contactPhone === "+91 98765 43210", JSON.stringify(r.data));

// repeat sawal: pehla AI se, dusra cache se, packet ek hi katega
r = await ask(key, "Masala chai price?", "1.1.1.1");
check("first answer from AI", r.data.answer?.includes("20 rupees") && !r.data.cached, JSON.stringify(r.data));
check("packet 199 left", r.data.questionsLeft === 199, JSON.stringify(r.data));
const callsBefore = geminiCalls;
r = await ask(key, "price of masala chai", "2.2.2.2");
check("repeat from cache", r.data.cached === true && r.data.answer?.includes("20 rupees"), JSON.stringify(r.data));
check("repeat packet nahi kata", r.data.questionsLeft === 199, JSON.stringify(r.data));
check("repeat par AI nahi chala", geminiCalls === callsBefore);

// data badla to cache saaf — purana jawab nahi jayega
await call("/api/business/documents", "PUT", { docs: [{ id: "d1", name: "Menu", addedAt: "2026-12-31", chunks: [{ text: "Masala chai costs 20 rupees. Open 7 AM to 10 PM.", page: null }] }] }, cookie);
r = await ask(key, "Masala chai price?", "2.2.2.2");
check("data update ke baad cache saaf", !r.data.cached && r.data.questionsLeft === 198, JSON.stringify(r.data));

// faltu sawal: AI nahi chalega, packet nahi katega, 3rd par owner number
const calls2 = geminiCalls;
r = await ask(key, "Who won the cricket match yesterday?", "3.3.3.3");
check("faltu 1: mana, number nahi", r.data.offTopic === true && !r.data.contactPhone, JSON.stringify(r.data));
r = await ask(key, "Tell me a joke about elephants", "3.3.3.3");
check("faltu 2: mana, number nahi", r.data.offTopic === true && !r.data.contactPhone, JSON.stringify(r.data));
r = await ask(key, "What is the capital of France?", "3.3.3.3");
check("faltu 3: owner number dikha", r.data.contactPhone === "+91 98765 43210" && r.data.answer.includes("owner"), JSON.stringify(r.data));
check("faltu par packet nahi kata", r.data.questionsLeft === 198, JSON.stringify(r.data));
check("faltu par AI nahi chala", geminiCalls === calls2);

// rate limit: ek visitor minute mein 10, 11th rukega
let last;
for (let i = 1; i <= 11; i++) last = await ask(key, `chai timing day ${i}?`, "4.4.4.4");
check("11th sawal rate-limited", last.data.rateLimited === true && last.data.answer.includes("wait a minute"), JSON.stringify(last.data));
r = await ask(key, "chai timing?", "5.5.5.5");
check("dusra visitor nahi ruka", !r.data.rateLimited && !!r.data.answer, JSON.stringify(r.data));

// queue: 9 sawal ek saath, AI ek time par max 3, sabko jawab mile
geminiDelayMs = 60; geminiPeak = 0;
const many = await Promise.all(
  Array.from({ length: 9 }, (_, i) => ask(key, `masala chai open hours visit ${i}?`, `6.6.6.${i}`))
);
geminiDelayMs = 0;
check("queue: sabko jawab mila", many.every((m) => m.data.answer?.includes("20 rupees")), JSON.stringify(many.map((m) => m.data)));
check("queue: AI ek saath max 3", geminiPeak <= 3, "peak=" + geminiPeak);

// bheed: platform par minute mein 30 AI jawab ho chuke -> busy + owner number
const bizId = sqlite.prepare("SELECT id FROM businesses LIMIT 1").get().id;
const ins = sqlite.prepare("INSERT INTO ask_log (business_id, visitor, kind, ts) VALUES (?, 'x', 'answered', ?)");
for (let i = 0; i < 30; i++) ins.run(bizId, Date.now());
const leftBefore = sqlite.prepare("SELECT questions_used FROM businesses WHERE id = ?").get(bizId).questions_used;
r = await ask(key, "masala chai special offer?", "7.7.7.7");
check("bheed par busy message + number", r.data.busy === true && r.data.contactPhone === "+91 98765 43210", JSON.stringify(r.data));
const leftAfter = sqlite.prepare("SELECT questions_used FROM businesses WHERE id = ?").get(bizId).questions_used;
check("busy par packet nahi kata", leftAfter === leftBefore);

// dashboard ginati
r = await call("/api/auth/me", "GET", null, cookie);
const p = r.data.business.protection;
check("dashboard: roke gaye ginati", p.stopped >= 2, JSON.stringify(p));
check("dashboard: repeat ginati", p.repeats >= 1, JSON.stringify(p));
check("dashboard: faltu ginati", p.offTopic >= 3, JSON.stringify(p));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
