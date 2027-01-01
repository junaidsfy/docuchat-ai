// SaaS Phase 1 test: real SQLite behind a D1-shaped adapter,
// fake Gemini + fake Razorpay order API. Run: node test/saas.test.mjs
import { DatabaseSync } from "node:sqlite";
import { createHmac } from "node:crypto";
import { onRequest } from "../functions/api/[[path]].js";

const sqlite = new DatabaseSync(":memory:");
// start from the OLD demo schema to prove the upgrade path works
sqlite.exec("CREATE TABLE documents (id TEXT PRIMARY KEY, name TEXT, demo INTEGER, added_at TEXT)");
sqlite.exec("CREATE TABLE chunks (id INTEGER PRIMARY KEY AUTOINCREMENT, doc_id TEXT, idx INTEGER, text TEXT, page INTEGER)");
sqlite.exec("INSERT INTO documents VALUES ('demo1','Demo',1,'2026-12-30')");
sqlite.exec("INSERT INTO chunks (doc_id, idx, text, page) VALUES ('demo1',0,'Demo laser costs Rs 2,999.',NULL)");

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

const RAZORPAY_SECRET = "test_secret_not_real";
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes(":generateContent")) {
    const prompt = JSON.parse(opts.body).contents[0].parts[0].text;
    const answer = prompt.includes("Starter Plan: Rs 1,499") && /price|prise|kitne/i.test(prompt.split("Question:")[1] || "")
      ? "Plans start at Rs 1,499 per month."
      : prompt.includes("Open Monday to Saturday") && /timming|kab khulta|timing/i.test(prompt.split("Question:")[1] || "")
      ? "Open Monday to Saturday, 10 AM to 8 PM."
      : prompt.includes("Sector 11, Pratap Vihar") && /address|kahan/i.test(prompt.split("Question:")[1] || "")
      ? "Sector 11, Pratap Vihar, Ghaziabad."
      : prompt.includes("Masala chai costs 20")
      ? "Masala chai costs 20 rupees."
      : prompt.includes("Haircut costs 299")
        ? "A haircut costs 299 rupees."
        : "This information is not available in your data.";
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: answer }] } }] }) };
  }
  if (u.includes("api.resend.com/emails")) {
    globalThis.__emails = globalThis.__emails || [];
    globalThis.__emails.push(JSON.parse(opts.body));
    return { ok: true, json: async () => ({ id: "email_1" }) };
  }
  if (u.includes("api.razorpay.com/v1/orders")) {
    const body = JSON.parse(opts.body);
    globalThis.__orderSeq = (globalThis.__orderSeq || 0) + 1;
    const id = globalThis.__orderSeq === 1 ? "order_test_1" : "order_test_" + globalThis.__orderSeq;
    globalThis.__lastOrderId = id;
    return { ok: true, json: async () => ({ id, amount: body.amount }) };
  }
  return { ok: true, json: async () => ({}) };
};
const env = { DB, GEMINI_API_KEY: "test-key", RAZORPAY_KEY_ID: "rzp_test_key", RAZORPAY_KEY_SECRET: RAZORPAY_SECRET };

let passed = 0, failed = 0;
function check(name, cond, extra = "") {
  console.log((cond ? "PASS" : "FAIL"), name, cond ? "" : extra);
  cond ? passed++ : failed++;
}
async function call(path, method = "GET", body, cookie) {
  const res = await onRequest({
    request: new Request("https://x" + path, {
      method,
      body: body ? JSON.stringify(body) : undefined,
      headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    }),
    env,
  });
  const data = await res.json().catch(() => ({}));
  const setCookie = res.headers.get("set-cookie") || "";
  return { status: res.status, data, cookie: setCookie.split(";")[0] };
}

// demo still works after upgrade
let r = await call("/api/documents");
check("demo docs intact", r.data.docs?.[0]?.name === "Demo", JSON.stringify(r.data));
r = await call("/api/ask", "POST", { question: "laser price?" });
check("demo ask works", !!r.data.answer, JSON.stringify(r.data));

// config: plans + no google yet
r = await call("/api/config");
check("config plans 1499/2499/3999", r.data.plans.starter.amountPaise === 149900 && r.data.plans.growth.amountPaise === 249900 && r.data.plans.pro.amountPaise === 399900);
check("config google off until keys", r.data.googleLogin === false);

// signup business A (chai shop)
r = await call("/api/auth/signup", "POST", { name: "Asha", email: "asha@example.com", password: "password123", businessName: "Asha Chai" });
check("signup A", r.status === 200 && r.data.business.plan === "trial" && r.data.business.questionsLimit === 200, JSON.stringify(r.data));
check("no setup fee field", !("setupPaid" in r.data.business));
const cookieA = r.cookie, keyA = r.data.business.publicKey;
check("session cookie set", cookieA.startsWith("dc_session="));

// duplicate email blocked, wrong password blocked
r = await call("/api/auth/signup", "POST", { email: "asha@example.com", password: "password123" });
check("duplicate email 409", r.status === 409);
r = await call("/api/auth/login", "POST", { email: "asha@example.com", password: "wrong-password" });
check("wrong password 401", r.status === 401);
r = await call("/api/auth/login", "POST", { email: "asha@example.com", password: "password123" });
check("login A", r.status === 200 && r.data.business.name === "Asha Chai");

// A adds data, asks, packet counts down
r = await call("/api/business/documents", "PUT", { docs: [{ id: "d1", name: "Menu", addedAt: "2026-12-31", chunks: [{ text: "Masala chai costs 20 rupees. Open 7 AM to 10 PM.", page: null }] }] }, cookieA);
check("A saves data", r.data.ok === true, JSON.stringify(r.data));
r = await call("/api/business/ask", "POST", { question: "Masala chai price?" }, cookieA);
check("A ask answer", r.data.answer?.includes("20 rupees"), JSON.stringify(r.data));
check("packet counted 199 left", r.data.questionsLeft === 199, JSON.stringify(r.data));

// signup business B (salon) — data isolation
r = await call("/api/auth/signup", "POST", { name: "Bikram", email: "bikram@example.com", password: "password123", businessName: "Bikram Salon" });
const cookieB = r.cookie, keyB = r.data.business.publicKey;
await call("/api/business/documents", "PUT", { docs: [{ id: "d1", name: "Rates", addedAt: "2026-12-31", chunks: [{ text: "Haircut costs 299 rupees.", page: null }] }] }, cookieB);
r = await call("/api/business/documents", "GET", null, cookieB);
check("B sees only own data", r.data.docs.length === 1 && r.data.docs[0].name === "Rates", JSON.stringify(r.data));
r = await call("/api/business/documents", "GET", null, cookieA);
check("A data untouched by B", r.data.docs.length === 1 && r.data.docs[0].name === "Menu");

// widget ask with public key (no login), counts against A
r = await call("/api/widget/ask", "POST", { key: keyA, question: "chai kitne ki hai?" });
check("widget answer", r.data.answer?.includes("20 rupees"), JSON.stringify(r.data));
check("widget counted 198 left", r.data.questionsLeft === 198);
r = await call("/api/widget/info?key=" + keyB);
check("widget info name", r.data.name === "Bikram Salon" && r.data.websiteEnabled === true);
r = await call("/api/widget/ask", "POST", { key: "dc_wrong", question: "hi" });
check("widget bad key 404", r.status === 404);

// regression 2027-01-02: "Pricing" section must answer "What is the price?"
// (PDF chunks: intro mentions price, pricing chunk itself has no word "price")
await call("/api/business/documents", "PUT", { docs: [{ id: "d2", name: "Info.pdf", addedAt: "2027-01-02", chunks: [
  { text: "When a customer asks about price, timing, or services, we reply instantly.", page: 1 },
  { text: "Channels Website and Instagram are live. Pricing Starter Plan: Rs 1,499 per month, 1,000 questions. Growth Plan: Rs 2,499 per month.", page: 1 },
  { text: "Free trial Every plan starts with a 7-day free trial with 200 free questions.", page: 1 },
  { text: "Hours Open Monday to Saturday, 10 AM to 8 PM. Sunday closed.", page: 1 },
  { text: "Visit us Sector 11, Pratap Vihar, Ghaziabad.", page: 1 },
] }] }, cookieB);
r = await call("/api/business/ask", "POST", { question: "What is the price?" }, cookieB);
check("pricing section answers price question", r.data.answer?.includes("1,499"), JSON.stringify(r.data));

// Hinglish / galat typing regression (Junaid 2027-01-02): customer perfect
// typing nahi karega — retrieval in sawalon par bhi sahi section laye
for (const q of ["price kya hai", "kitne ka hai", "prise batao"]) {
  r = await call("/api/business/ask", "POST", { question: q }, cookieB);
  check(`hinglish price: ${q}`, r.data.answer?.includes("1,499"), JSON.stringify(r.data));
}
for (const q of ["timming kya hai", "kab khulta hai"]) {
  r = await call("/api/business/ask", "POST", { question: q }, cookieB);
  check(`hinglish timing: ${q}`, r.data.answer?.includes("10 AM"), JSON.stringify(r.data));
}
r = await call("/api/business/ask", "POST", { question: "address kahan hai" }, cookieB);
check("hinglish address", r.data.answer?.includes("Pratap Vihar"), JSON.stringify(r.data));

// channels: choose whatsapp+instagram, website off blocks widget
r = await call("/api/business", "PATCH", { channels: { website: false, whatsapp: true, instagram: true } }, cookieA);
check("channels saved", r.data.business.channels.whatsapp === true && r.data.business.channels.website === false);
r = await call("/api/widget/ask", "POST", { key: keyA, question: "chai price?" });
check("widget off message", r.data.answer?.includes("switched off"), JSON.stringify(r.data));
await call("/api/business", "PATCH", { channels: { website: true } }, cookieA);

// limit over: drain B packet directly, then ask
sqlite.exec("UPDATE businesses SET questions_used = questions_limit WHERE name = 'Bikram Salon'");
r = await call("/api/widget/ask", "POST", { key: keyB, question: "haircut price?" });
check("limit over message", r.data.limitOver === true && r.data.answer.includes("limit is over"), JSON.stringify(r.data));

// Razorpay: order + bad signature + good signature activates plan
r = await call("/api/billing/order", "POST", { plan: "starter" }, cookieA);
check("order created 149900 plan only, no setup", r.data.amount === 149900 && !("setupDue" in r.data) && r.data.orderId === "order_test_1", JSON.stringify(r.data));
r = await call("/api/billing/verify", "POST", { razorpay_order_id: "order_test_1", razorpay_payment_id: "pay_1", razorpay_signature: "bad" }, cookieA);
check("bad signature rejected", r.status === 400);
const sig = createHmac("sha256", RAZORPAY_SECRET).update("order_test_1|pay_1").digest("hex");
r = await call("/api/billing/verify", "POST", { razorpay_order_id: "order_test_1", razorpay_payment_id: "pay_1", razorpay_signature: sig }, cookieA);
check("payment activates starter 1000", r.data.business.plan === "starter" && r.data.business.questionsLimit === 1000 && r.data.business.questionsLeft === 1000, JSON.stringify(r.data));
r = await call("/api/billing/verify", "POST", { razorpay_order_id: "order_test_1", razorpay_payment_id: "pay_1", razorpay_signature: sig }, cookieA);
check("verify idempotent", r.status === 200 && r.data.business.questionsUsed === 0);

// unauthenticated dashboard blocked
r = await call("/api/business/documents");
check("no login 401", r.status === 401);
r = await call("/api/auth/me");
check("me null when logged out", r.data.user === null);

// logout kills session
await call("/api/auth/logout", "POST", {}, cookieA);
r = await call("/api/auth/me", "GET", null, cookieA);
check("logout works", r.data.user === null);

// low-question alert email + extra packet (top-up)
// A is on starter 1000, used 0. Drain to 950 used -> next ask leaves 49 (low).
env.RESEND_API_KEY = "test_resend_key";
env.EMAIL_FROM = "DocuChat AI <alerts@example.com>";
r = await call("/api/auth/login", "POST", { email: "asha@example.com", password: "password123" });
const cookieA2 = r.cookie;
sqlite.exec("UPDATE businesses SET questions_used = 950, alerts_sent = NULL WHERE name = 'Asha Chai'");
r = await call("/api/business/ask", "POST", { question: "Masala chai price?" }, cookieA2);
check("low flag in answer", r.data.lowQuestions === true && r.data.questionsLeft === 49, JSON.stringify(r.data));
const lowEmails = () => (globalThis.__emails || []).filter((e) => e.subject.includes("questions left"));
check("low email sent once", lowEmails().length === 1 && lowEmails()[0].to[0] === "asha@example.com" && lowEmails()[0].subject.includes("49"), JSON.stringify(globalThis.__emails));
r = await call("/api/business/ask", "POST", { question: "Masala chai price?" }, cookieA2);
check("no repeat low email", lowEmails().length === 1);

// top-up order + verify adds 500 to packet, clears alert
r = await call("/api/billing/order", "POST", { plan: "topup500" }, cookieA2);
check("topup order 74900 only packet price", r.data.amount === 74900 && !("setupDue" in r.data), JSON.stringify(r.data));
const topupOrderId = globalThis.__lastOrderId;
const sig2 = createHmac("sha256", RAZORPAY_SECRET).update(topupOrderId + "|pay_2").digest("hex");
r = await call("/api/billing/verify", "POST", { razorpay_order_id: topupOrderId, razorpay_payment_id: "pay_2", razorpay_signature: sig2 }, cookieA2);
check("topup adds 500 (limit 1500)", r.data.business.questionsLimit === 1500, JSON.stringify(r.data.business));
check("topup keeps used count", r.data.business.questionsUsed === 952, JSON.stringify(r.data.business));

// promo code: galat code fail, sahi code +7 din +200 sawal, dobara nahi
env.PROMO_CODES = "TESTWEEK7";
r = await call("/api/business/promo", "POST", { code: "WRONG1" }, cookieA2);
check("promo wrong code rejected", r.status === 400, JSON.stringify(r.data));
const beforePromo = sqlite.prepare("SELECT questions_limit, period_end FROM businesses WHERE name='Asha Chai'").get();
r = await call("/api/business/promo", "POST", { code: "testweek7" }, cookieA2);
check("promo adds 200 questions", r.data.business && r.data.business.questionsLimit === beforePromo.questions_limit + 200, JSON.stringify(r.data));
check("promo extends period ~7 days", r.data.business && new Date(r.data.business.periodEnd) - new Date(beforePromo.period_end) >= 6.9 * 86400000, JSON.stringify(r.data.business));
r = await call("/api/business/promo", "POST", { code: "TESTWEEK7" }, cookieA2);
check("promo second use blocked", r.status === 409, JSON.stringify(r.data));

// expiry se 1 din pehle mail, ek hi baar
sqlite.exec("UPDATE businesses SET period_end = datetime('now','+20 hours'), expiry_reminded_for = NULL WHERE name='Asha Chai'");
sqlite.exec("DELETE FROM auth_attempts WHERE email='expiry-sweep'");
await call("/api/status");
await new Promise((res) => setTimeout(res, 100));
const expiryEmails = () => (globalThis.__emails || []).filter((e) => e.subject.includes("ends tomorrow"));
check("expiry reminder mail sent", expiryEmails().length === 1 && expiryEmails()[0].to[0] === "asha@example.com", JSON.stringify(globalThis.__emails));
sqlite.exec("DELETE FROM auth_attempts WHERE email='expiry-sweep'");
await call("/api/status");
await new Promise((res) => setTimeout(res, 100));
check("expiry reminder not repeated", expiryEmails().length === 1);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
