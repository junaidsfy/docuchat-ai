// Email verification + password reset + Razorpay webhook test.
// Run: node test/auth-email.test.mjs
import { DatabaseSync } from "node:sqlite";
import { createHmac } from "node:crypto";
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

const WEBHOOK_SECRET = "whsec_test_not_real";
const sentEmails = [];
let orderSeq = 0;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("api.resend.com")) {
    sentEmails.push(JSON.parse(opts.body));
    return { ok: true, json: async () => ({ id: "email_1" }) };
  }
  if (u.includes(":generateContent")) {
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: "Masala chai costs 20 rupees." }] } }] }) };
  }
  if (u.includes("api.razorpay.com/v1/orders")) {
    const body = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ id: "order_wh_" + (++orderSeq), amount: body.amount }) };
  }
  return { ok: true, json: async () => ({}) };
};
// EMAIL_FROM apne domain ka = verification enforcement chalu
const env = {
  DB, GEMINI_API_KEY: "test-gemini-key",
  RESEND_API_KEY: "re_test", EMAIL_FROM: "DocuChat AI <hello@docuchat.example>",
  RAZORPAY_KEY_ID: "rzp_test_key", RAZORPAY_KEY_SECRET: "test_secret",
  RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
};

let passed = 0, failed = 0;
function check(name, cond, extra = "") {
  console.log((cond ? "PASS" : "FAIL"), name, cond ? "" : extra);
  cond ? passed++ : failed++;
}
let ipSeq = 0;
async function call(path, method = "GET", body, opts = {}) {
  const headers = { "Content-Type": "application/json", "CF-Connecting-IP": opts.ip || ("10.1.0." + (++ipSeq)) };
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.headers) Object.assign(headers, opts.headers);
  const res = await onRequest({
    request: new Request("https://x" + path, {
      method, body: opts.rawBody ?? (body ? JSON.stringify(body) : undefined), headers,
    }),
    env: opts.env || env,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, cookie: (res.headers.get("set-cookie") || "").split(";")[0] };
}
const linkToken = (email, kind) => {
  const m = String(email?.text || "").match(new RegExp(kind + "=([a-f0-9]{64})"));
  return m ? m[1] : null;
};

// 1) signup -> verification email gaya, trial chatbot band jab tak verify nahi
let r = await call("/api/auth/signup", "POST",
  { name: "Asha", email: "asha@example.com", password: "password123", businessName: "Asha Chai" });
check("signup ok, emailVerified false", r.status === 200 && r.data.user.emailVerified === false, JSON.stringify(r.data));
check("verification email bheja", r.data.verificationEmailSent === true && sentEmails.length === 1);
const cookieA = r.cookie, keyA = r.data.business.publicKey;
check("trial abhi bhi 50", r.data.business.questionsLimit === 50);
await call("/api/business/documents", "PUT",
  { docs: [{ id: "d1", name: "Menu", chunks: [{ text: "Masala chai costs 20 rupees." }] }] }, { cookie: cookieA });
r = await call("/api/widget/ask", "POST", { key: keyA, question: "Masala chai price?" });
check("bina verify trial jawab band, packet nahi kata",
  r.data.emailVerificationRequired === true && r.data.questionsLeft === 50, JSON.stringify(r.data));

// galat token fail, sahi token pass, dobara use fail
const verifyToken = linkToken(sentEmails[0], "verify");
check("email mein verify link hai", !!verifyToken);
r = await call("/api/auth/verify-email", "POST", { token: "a".repeat(64) });
check("galat verify token 400", r.status === 400);
r = await call("/api/auth/verify-email", "POST", { token: verifyToken });
check("verify ho gaya", r.status === 200 && r.data.emailVerified === true, JSON.stringify(r.data));
r = await call("/api/auth/verify-email", "POST", { token: verifyToken });
check("verify link dobara nahi chala", r.status === 400);
r = await call("/api/widget/ask", "POST", { key: keyA, question: "Masala chai price?" });
check("verify ke baad jawab mila, packet kata",
  String(r.data.answer).includes("20 rupees") && r.data.questionsLeft === 49, JSON.stringify(r.data));

// token database mein hash hai, seedha nahi
const tokRows = sqlite.prepare("SELECT token_hash FROM auth_tokens").all();
check("token hash store, seedha nahi", tokRows.every((t) => /^[a-f0-9]{64}$/.test(t.token_hash)));

// 2) resend-verification: verified ko ok, bina login 401
r = await call("/api/auth/resend-verification", "POST", {}, { cookie: cookieA });
check("verified par resend ok", r.status === 200 && r.data.emailVerified === true);
r = await call("/api/auth/resend-verification", "POST", {});
check("bina login resend 401", r.status === 401);

// 3) forgot-password: jawab ek jaisa, email sirf asal account ko
const before = sentEmails.length;
r = await call("/api/auth/forgot-password", "POST", { email: "nahi-hai@example.com" });
check("unknown email par bhi wahi jawab", r.status === 200 && /If this email/.test(r.data.message));
check("unknown email ko email nahi gaya", sentEmails.length === before);
r = await call("/api/auth/forgot-password", "POST", { email: "asha@example.com" });
check("asal email ko reset link gaya", sentEmails.length === before + 1);
const resetToken = linkToken(sentEmails[sentEmails.length - 1], "reset");
check("reset link hai", !!resetToken);

// chhota password reject, token bacha rahe? (password check pehle hai)
r = await call("/api/auth/reset-password", "POST", { token: resetToken, password: "short" });
check("chhota password 400", r.status === 400);
r = await call("/api/auth/reset-password", "POST", { token: resetToken, password: "naya-password-456" });
check("password reset ho gaya", r.status === 200, JSON.stringify(r.data));
r = await call("/api/auth/reset-password", "POST", { token: resetToken, password: "doosra-password-789" });
check("reset link dobara nahi chala", r.status === 400);
r = await call("/api/auth/me", "GET", null, { cookie: cookieA });
check("reset ke baad purana session bekaar", r.data.user === null);
r = await call("/api/auth/login", "POST", { email: "asha@example.com", password: "password123" });
check("purana password nahi chala", r.status === 401);
r = await call("/api/auth/login", "POST", { email: "asha@example.com", password: "naya-password-456" });
check("naya password chala, verified bhi", r.status === 200 && r.data.user.emailVerified === true);
const cookieA2 = r.cookie;

// expire token nahi chalta
await call("/api/auth/forgot-password", "POST", { email: "asha@example.com" });
const expToken = linkToken(sentEmails[sentEmails.length - 1], "reset");
sqlite.exec("UPDATE auth_tokens SET expires_at = 1 WHERE purpose = 'reset'");
r = await call("/api/auth/reset-password", "POST", { token: expToken, password: "expire-password-1" });
check("expire reset link 400", r.status === 400);

// 4) Razorpay webhook: bina secret 503, galat signature 403, sahi par credit
r = await call("/api/billing/order", "POST", { plan: "starter" }, { cookie: cookieA2 });
const orderId = r.data.orderId, amount = r.data.amount;
check("order bana", !!orderId && amount === 149900, JSON.stringify(r.data));
const whBody = JSON.stringify({
  event: "payment.captured",
  payload: { payment: { entity: { id: "pay_wh_1", order_id: orderId, amount, status: "captured" } } },
});
const whSig = createHmac("sha256", WEBHOOK_SECRET).update(whBody).digest("hex");
r = await call("/api/webhooks/razorpay", "POST", null,
  { rawBody: whBody, headers: { "X-Razorpay-Signature": whSig }, env: { ...env, RAZORPAY_WEBHOOK_SECRET: "" } });
check("webhook secret na ho to 503", r.status === 503);
r = await call("/api/webhooks/razorpay", "POST", null,
  { rawBody: whBody, headers: { "X-Razorpay-Signature": "galat" } });
check("galat webhook signature 403", r.status === 403);
r = await call("/api/auth/me", "GET", null, { cookie: cookieA2 });
check("nakli webhook se plan nahi badla", r.data.business.plan === "trial");
r = await call("/api/webhooks/razorpay", "POST", null,
  { rawBody: whBody, headers: { "X-Razorpay-Signature": whSig } });
check("sahi webhook credit", r.status === 200 && r.data.credited === true, JSON.stringify(r.data));
r = await call("/api/auth/me", "GET", null, { cookie: cookieA2 });
check("webhook se plan starter 1000", r.data.business.plan === "starter" && r.data.business.questionsLimit === 1000,
  JSON.stringify(r.data.business));
// duplicate webhook: dobara credit nahi
r = await call("/api/webhooks/razorpay", "POST", null,
  { rawBody: whBody, headers: { "X-Razorpay-Signature": whSig } });
check("duplicate webhook already", r.status === 200 && r.data.already === true, JSON.stringify(r.data));
// amount mismatch par credit nahi
r = await call("/api/billing/order", "POST", { plan: "topup500" }, { cookie: cookieA2 });
const order2 = r.data.orderId;
const badAmt = JSON.stringify({
  event: "payment.captured",
  payload: { payment: { entity: { id: "pay_wh_2", order_id: order2, amount: 100, status: "captured" } } },
});
r = await call("/api/webhooks/razorpay", "POST", null, {
  rawBody: badAmt,
  headers: { "X-Razorpay-Signature": createHmac("sha256", WEBHOOK_SECRET).update(badAmt).digest("hex") },
});
check("amount mismatch credit nahi", r.status === 200 && !!r.data.ignored, JSON.stringify(r.data));
r = await call("/api/auth/me", "GET", null, { cookie: cookieA2 });
check("packet waisa hi 1000", r.data.business.questionsLimit === 1000);
// payment.failed mark, credit nahi
const failBody = JSON.stringify({
  event: "payment.failed",
  payload: { payment: { entity: { id: "pay_wh_3", order_id: order2, amount: 74900, status: "failed" } } },
});
r = await call("/api/webhooks/razorpay", "POST", null, {
  rawBody: failBody,
  headers: { "X-Razorpay-Signature": createHmac("sha256", WEBHOOK_SECRET).update(failBody).digest("hex") },
});
const payRow = sqlite.prepare("SELECT status FROM payments WHERE razorpay_order_id = ?").get(order2);
check("payment.failed mark hua", r.status === 200 && payRow.status === "failed", JSON.stringify(payRow));

// 5) config flags, secret leak nahi
r = await call("/api/config");
check("config flags sahi, secret nahi",
  r.data.emailVerification === true && r.data.passwordReset === true && r.data.razorpayWebhook === true
  && !JSON.stringify(r.data).includes(WEBHOOK_SECRET) && !JSON.stringify(r.data).includes("re_test"),
  JSON.stringify(r.data));
// test sender par enforcement band (customer band na ho)
r = await call("/api/config", "GET", null,
  { env: { ...env, EMAIL_FROM: "DocuChat AI <onboarding@resend.dev>" } });
check("test sender par enforcement band", r.data.emailVerification === false && r.data.passwordReset === true);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
