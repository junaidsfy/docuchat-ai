// Phase 3 Instagram + Phase 4 WhatsApp test: fake Meta Graph + fake Gemini.
// Run: node test/channels.test.mjs
import { DatabaseSync } from "node:sqlite";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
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

const sent = [];
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes(":generateContent")) {
    const prompt = JSON.parse(opts.body).contents[0].parts[0].text;
    const answer = prompt.includes("Masala chai costs 20")
      ? "Masala chai costs 20 rupees."
      : "This information is not available in your data.";
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: answer }] } }] }) };
  }
  if (u.includes("graph.facebook.com") || u.includes("graph.instagram.com")) {
    if (!opts.body) { // token verify GET
      if (String(opts.headers.Authorization).includes("bad-token")) {
        return { ok: false, status: 401, json: async () => ({ error: { code: 190 } }) };
      }
      const id = u.split("/v21.0/")[1].split("?")[0];
      return { ok: true, json: async () => ({ id }) };
    }
    const body = JSON.parse(opts.body);
    if (body.status === "read") return { ok: true, json: async () => ({ success: true }) };
    // asal Meta: Page token se Instagram ID node par jawab = 190 invalid
    if (u.includes("/999888777666555/messages")) {
      return { ok: false, status: 400, json: async () => ({ error: { code: 190 } }) };
    }
    sent.push({ url: u, auth: opts.headers.Authorization, body });
    return { ok: true, json: async () => ({ messages: [{ id: "out1" }] }) };
  }
  return { ok: true, json: async () => ({}) };
};
const env = {
  DB, GEMINI_API_KEY: "test-gemini",
  META_APP_SECRET: "test-meta-secret",
  META_WEBHOOK_VERIFY_TOKEN: "test-verify-token",
  CHANNEL_ENCRYPTION_KEY: "test-encryption-key-1234567890",
};

let passed = 0, failed = 0;
function check(name, cond, extra = "") {
  console.log((cond ? "PASS" : "FAIL"), name, cond ? "" : extra);
  cond ? passed++ : failed++;
}
async function call(path, method = "GET", body, cookie, headers = {}) {
  const raw = typeof body === "string" ? body : body ? JSON.stringify(body) : undefined;
  const res = await onRequest({
    request: new Request("https://x" + path, {
      method, body: raw,
      headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...headers },
    }),
    env,
  });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch {}
  const setCookie = res.headers.get("set-cookie") || "";
  return { status: res.status, data, text, cookie: setCookie.split(";")[0] };
}
const sign = (raw) => "sha256=" + createHmac("sha256", env.META_APP_SECRET).update(raw).digest("hex");
async function webhook(payload, signature) {
  const raw = JSON.stringify(payload);
  return call("/api/webhooks/meta", "POST", raw, null,
    { "X-Hub-Signature-256": signature === undefined ? sign(raw) : signature });
}
const waPayload = (id, from, text) => ({ object: "whatsapp_business_account", entry: [{ changes: [{ value: {
  metadata: { phone_number_id: "111222333444555" },
  messages: [{ id, from, type: "text", text: { body: text } }],
} }] }] });
const igPayload = (mid, sender, text, echo = false) => ({ object: "instagram", entry: [{ messaging: [{
  sender: { id: sender }, recipient: { id: "999888777666555" },
  message: { mid, text, ...(echo ? { is_echo: true } : {}) },
}] }] });

// business A signup + data
let r = await call("/api/auth/signup", "POST",
  { email: "a@test.in", password: "password123", name: "A", businessName: "Chai Point" });
const cookieA = r.cookie;
check("signup A", r.status === 200, JSON.stringify(r.data));
r = await call("/api/business/documents", "PUT", { docs: [{ id: "d1", name: "Menu", chunks: [
  { text: "Masala chai costs 20 rupees. Shop opens at 7 AM." }] }] }, cookieA);
check("data added", r.status === 200, JSON.stringify(r.data));
await call("/api/business", "PATCH", { contactPhone: "+91 98765 43210" }, cookieA);

// connect WhatsApp + Instagram; token kabhi wapas nahi dikhna chahiye
r = await call("/api/business/channels/connect", "POST",
  { channel: "whatsapp", externalId: "111222333444555", accessToken: "EAAG-whatsapp-token-1234567890" }, cookieA);
check("connect whatsapp", r.status === 200 && !JSON.stringify(r.data).includes("EAAG"), JSON.stringify(r.data));
r = await call("/api/business/channels/connect", "POST",
  { channel: "instagram", externalId: "999888777666555", accessToken: "IGQV-instagram-token-1234567890" }, cookieA);
check("connect instagram", r.status === 200, JSON.stringify(r.data));
const stored = sqlite.prepare("SELECT token_enc FROM channel_accounts WHERE channel='whatsapp'").get();
check("token encrypted at rest", !!stored && !stored.token_enc.includes("EAAG"), stored?.token_enc);
r = await call("/api/business/channels", "GET", null, cookieA);
check("channels list has no token", r.data.connected?.length === 2 && !JSON.stringify(r.data).includes("token-1234"),
  JSON.stringify(r.data));

// business B dusre ka account hijack nahi kar sakta
r = await call("/api/auth/signup", "POST",
  { email: "b@test.in", password: "password123", name: "B", businessName: "Other" });
const cookieB = r.cookie;
r = await call("/api/business/channels/connect", "POST",
  { channel: "whatsapp", externalId: "111222333444555", accessToken: "EAAG-stolen-token-1234567890" }, cookieB);
check("hijack blocked 409", r.status === 409, JSON.stringify(r.data));
r = await call("/api/business/channels/connect", "POST",
  { channel: "instagram", externalId: "555444333222111", accessToken: "bad-token-squat-1234567890" }, cookieB);
check("bina verify token squat block 400", r.status === 400, JSON.stringify(r.data));

// webhook verify handshake
r = await call("/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=CH42");
check("webhook verify ok", r.status === 200 && r.text === "CH42", r.text);
r = await call("/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=CH42");
check("webhook verify bad token 403", r.status === 403);

// Meta one-button callback: bina sahi state code kabhi reflect/connect nahi
r = await call("/api/auth/meta/callback?code=SECRETCODE123");
check("meta callback no state, no code reflected",
  r.status === 302 && !r.text.includes("SECRETCODE123"), r.text);
r = await call("/api/auth/meta/callback?error=access_denied");
check("meta callback cancel redirects", r.status === 302, String(r.status));

// galat signature: koi jawab nahi
sent.length = 0;
r = await webhook(waPayload("wamid.bad", "919999999999", "masala chai price?"), "sha256=deadbeef");
check("bad signature 403, no reply", r.status === 403 && sent.length === 0);

// WhatsApp sawal -> jawab + packet -1
r = await call("/api/auth/me", "GET", null, cookieA);
const leftBefore = r.data.business.questionsLeft;
r = await webhook(waPayload("wamid.1", "919999999999", "masala chai price kya hai?"));
check("whatsapp webhook 200", r.status === 200 && r.text === "EVENT_RECEIVED", r.text);
check("whatsapp reply sent", sent.length === 1 && sent[0].body.text.body.includes("20 rupees")
  && sent[0].body.to === "919999999999", JSON.stringify(sent));
check("whatsapp token used server-side", sent[0].auth === "Bearer EAAG-whatsapp-token-1234567890");
r = await call("/api/auth/me", "GET", null, cookieA);
check("packet cut by 1", r.data.business.questionsLeft === leftBefore - 1,
  `${leftBefore} -> ${r.data.business.questionsLeft}`);

// duplicate retry: doosra jawab nahi, packet doosri baar nahi
sent.length = 0;
await webhook(waPayload("wamid.1", "919999999999", "masala chai price kya hai?"));
r = await call("/api/auth/me", "GET", null, cookieA);
check("duplicate ignored", sent.length === 0 && r.data.business.questionsLeft === leftBefore - 1);

// Instagram DM -> jawab
sent.length = 0;
await webhook(igPayload("mid.1", "555444333", "chai ka price?"));
check("instagram reply sent via /me/messages (190 wala raasta nahi)",
  sent.length === 1 && sent[0].url.includes("graph.facebook.com/v21.0/me/messages")
  && sent[0].body.recipient.id === "555444333"
  && sent[0].body.message.text.includes("20 rupees"), JSON.stringify(sent));

// echo (apna bheja) ignore
sent.length = 0;
await webhook(igPayload("mid.echo", "999888777666555", "masala chai costs 20 rupees.", true));
check("echo ignored", sent.length === 0);

// ready sawal: dashboard se set, har Instagram jawab ke neeche options
r = await call("/api/business", "PATCH", { quickQuestions: [
  "Price kitna hai?", "Free trial kitne din ka hai?",
  "Website kitni der mein banti hai?", "Kaise shuru karun?", "Paanchva sawal nahi aayega",
] }, cookieA);
check("quick questions saved, max 4", r.status === 200
  && r.data.business.quickQuestions.length === 4
  && r.data.business.quickQuestions[0] === "Price kitna hai?", JSON.stringify(r.data));
r = await call("/api/business", "PATCH", { quickQuestions: "Price kitna hai?" }, cookieA);
check("quick questions non-list rejected", r.status === 400);
sent.length = 0;
await webhook(igPayload("mid.qq1", "555444333", "chai ka price?"));
const qr = sent[0]?.body.message.quick_replies || [];
check("instagram answer has 4 quick replies", sent.length === 1 && qr.length === 4
  && qr[0].content_type === "text" && qr[0].title === "Price kitna hai?"
  && qr[1].title.length <= 20 && qr[1].payload === "Free trial kitne din ka hai?",
  JSON.stringify(sent));
// option tap: payload wala poora sawal chatbot tak jaye, jawab ke neeche phir options
sent.length = 0;
await webhook({ object: "instagram", entry: [{ messaging: [{
  sender: { id: "555444333" }, recipient: { id: "999888777666555" },
  message: { mid: "mid.qq2", text: "Price kitna hai?",
    quick_reply: { payload: "masala chai price kya hai?" } },
}] }] });
check("quick reply tap answered with options again", sent.length === 1
  && sent[0].body.message.text.includes("20 rupees")
  && (sent[0].body.message.quick_replies || []).length === 4, JSON.stringify(sent));
// dusre business ke options alag: B ke paas khaali
r = await call("/api/auth/me", "GET", null, cookieB);
check("quick questions isolated per business",
  (r.data.business.quickQuestions || []).length === 0, JSON.stringify(r.data.business));

// faltu sawal: packet nahi, 3rd par owner number
r = await call("/api/auth/me", "GET", null, cookieA);
const left2 = r.data.business.questionsLeft;
sent.length = 0;
await webhook(waPayload("wamid.off1", "918888888888", "cricket match kaun jeeta?"));
await webhook(waPayload("wamid.off2", "918888888888", "movie ticket book karo"));
await webhook(waPayload("wamid.off3", "918888888888", "football score batao"));
r = await call("/api/auth/me", "GET", null, cookieA);
check("off-topic packet not cut", r.data.business.questionsLeft === left2,
  `${left2} -> ${r.data.business.questionsLeft}`);
check("off-topic owner number on 3rd", sent.length === 3 && sent[2].body.text.body.includes("98765 43210"),
  JSON.stringify(sent.map((s) => s.body.text.body)));

// channel band -> jawab nahi
await call("/api/business", "PATCH", { channels: { whatsapp: false } }, cookieA);
sent.length = 0;
await webhook(waPayload("wamid.off4", "917777777777", "masala chai price?"));
check("channel off = no reply", sent.length === 0);
await call("/api/business", "PATCH", { channels: { whatsapp: true } }, cookieA);

// disconnect -> token gaya, jawab band
r = await call("/api/business/channels/disconnect", "POST", { channel: "instagram" }, cookieA);
check("disconnect instagram", r.status === 200);
sent.length = 0;
await webhook(igPayload("mid.2", "555444333", "chai price?"));
check("disconnected = no reply", sent.length === 0);
const igRow = sqlite.prepare("SELECT * FROM channel_accounts WHERE channel='instagram'").get();
check("token deleted on disconnect", !igRow);

// delivery failed status: Meta error code + exact wajah log mein
await webhook({ object: "whatsapp_business_account", entry: [{ changes: [{ value: {
  metadata: { phone_number_id: "111222333444555" },
  statuses: [{ status: "failed", recipient_id: "919999999999",
    errors: [{ code: 131031, title: "Business account locked",
      error_data: { details: "Verify your business to send messages." } }] }],
} }] }] });
const waFail = sqlite.prepare(
  "SELECT kind FROM ask_log WHERE kind LIKE 'wa_failed%' ORDER BY ts DESC").get();
check("wa failed detail logged",
  waFail?.kind === "wa_failed_131031:verify_your_business_to_send_messages", waFail?.kind);

// privacy + data deletion pages maujood
const privacy = readFileSync(new URL("../public/privacy.html", import.meta.url), "utf8");
const deletion = readFileSync(new URL("../public/data-deletion.html", import.meta.url), "utf8");
check("privacy page", privacy.includes("Privacy Policy") && privacy.includes("Gemini"));
check("data deletion page", deletion.includes("Delete my DocuChat AI data"));

console.log(`\n${passed}/${passed + failed} PASS`);
process.exit(failed ? 1 : 0);
