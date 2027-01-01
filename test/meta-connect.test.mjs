// Meta one-button Instagram connect test: fake Graph OAuth.
// Run: node test/meta-connect.test.mjs
import { DatabaseSync } from "node:sqlite";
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

const subscribed = [];
const ACCOUNTS = {
  "long-one": [{ id: "page1", name: "Chai Point", access_token: "PAGE-TOKEN-ONE-1234567890",
    instagram_business_account: { id: "111000111000111", username: "chai.point" } }],
  "long-steal": [{ id: "page1", name: "Chai Point", access_token: "PAGE-TOKEN-ONE-1234567890",
    instagram_business_account: { id: "111000111000111", username: "chai.point" } }],
  "long-two": [
    { id: "page2", name: "Salon A", access_token: "PAGE-TOKEN-TWO-1234567890",
      instagram_business_account: { id: "222000222000222", username: "salon.a" } },
    { id: "page3", name: "Salon B", access_token: "PAGE-TOKEN-THREE-1234567890",
      instagram_business_account: { id: "333000333000333", username: "salon.b" } },
  ],
  "long-none": [{ id: "page9", name: "No IG Page", access_token: "PAGE-TOKEN-NONE-1234567890" }],
};
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("/oauth/access_token")) {
    const q = new URL(u).searchParams;
    if (q.get("fb_exchange_token")) {
      return { ok: true, json: async () => ({ access_token: q.get("fb_exchange_token").replace("short-", "long-") }) };
    }
    return { ok: true, json: async () => ({ access_token: "short-" + q.get("code") }) };
  }
  if (u.includes("/me/accounts")) {
    const token = (opts.headers.Authorization || "").replace("Bearer ", "");
    return { ok: true, json: async () => ({ data: ACCOUNTS[token] || [] }) };
  }
  if (u.includes("/debug_token")) {
    if (!u.includes("long-granular")) {
      return { ok: true, json: async () => ({ data: { granular_scopes: [] } }) };
    }
    return { ok: true, json: async () => ({ data: { granular_scopes: [
      { scope: "instagram_manage_messages", target_ids: ["444000444000444"] },
      { scope: "pages_show_list", target_ids: ["555000555000555"] },
    ] } }) };
  }
  if (u.includes("/v21.0/555000555000555?")) {
    return { ok: true, json: async () => ({ id: "555000555000555", name: "Granular Page",
      access_token: "PAGE-TOKEN-GRANULAR-1234567890",
      instagram_business_account: { id: "444000444000444", username: "granular.shop" } }) };
  }
  if (u.includes("/subscribed_apps")) {
    subscribed.push({ url: u, auth: opts.headers.Authorization });
    return { ok: true, json: async () => ({ success: true }) };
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
async function call(path, method = "GET", body, cookie) {
  const res = await onRequest({
    request: new Request("https://x" + path, {
      method, body: body ? JSON.stringify(body) : undefined,
      headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    }),
    env,
  });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch {}
  return { status: res.status, data, text,
    location: res.headers.get("location") || "",
    setCookie: res.headers.get("set-cookie") || "" };
}
const cookieOf = (r, name) => (r.setCookie.match(new RegExp(name + "=([a-f0-9]+)")) || [])[1] || "";
async function signup(email, businessName) {
  const r = await call("/api/auth/signup", "POST",
    { email, password: "password123", name: "X", businessName });
  return "dc_session=" + cookieOf(r, "dc_session");
}
// start karke state nikalo; callback cookie session + state dono
async function startFlow(session) {
  const r = await call("/api/auth/meta/start", "GET", null, session);
  const state = new URL(r.location).searchParams.get("state");
  return { r, state, cookie: session + "; dc_meta_state=" + cookieOf(r, "dc_meta_state") };
}

// bina login start nahi hoga
let r = await call("/api/auth/meta/start");
check("start without login goes to dashboard", r.status === 302 && r.location === "/app.html", r.location);

const cookieA = await signup("a@test.in", "Chai Point");
let flow = await startFlow(cookieA);
check("start redirects to Meta dialog with config",
  flow.r.status === 302 && flow.r.location.startsWith("https://www.facebook.com/v21.0/dialog/oauth?")
  && flow.r.location.includes("config_id=1905095313958544")
  && flow.r.location.includes("client_id=1508816667409853")
  && !!flow.state, flow.r.location);

// galat state: connect nahi hoga
r = await call("/api/auth/meta/callback?code=one&state=" + "0".repeat(64), "GET", null, flow.cookie);
check("wrong state rejected", r.location.includes("meta=failed"), r.location);
r = await call("/api/business/channels", "GET", null, cookieA);
check("nothing connected after wrong state", r.data.connected.length === 0);

// sahi flow: ek account seedha jud gaya
flow = await startFlow(cookieA);
r = await call(`/api/auth/meta/callback?code=one&state=${flow.state}`, "GET", null, flow.cookie);
check("one account connects directly", r.location.includes("meta=connected"), r.location);
check("no token in redirect", !r.location.includes("TOKEN") && !r.text.includes("TOKEN"));
r = await call("/api/business/channels", "GET", null, cookieA);
check("connected list shows username, no token",
  r.data.connected.length === 1 && r.data.connected[0].displayName === "@chai.point"
  && !JSON.stringify(r.data).includes("TOKEN"), JSON.stringify(r.data));
const stored = sqlite.prepare("SELECT token_enc FROM channel_accounts WHERE channel='instagram'").get();
check("page token encrypted at rest", !!stored && !stored.token_enc.includes("PAGE-TOKEN"), stored?.token_enc);
check("webhook subscribed with page token",
  subscribed.length === 1 && subscribed[0].url.includes("/page1/subscribed_apps")
  && subscribed[0].auth === "Bearer PAGE-TOKEN-ONE-1234567890", JSON.stringify(subscribed));
r = await call("/api/auth/me", "GET", null, cookieA);
check("instagram channel switched on", r.data.business.channels.instagram === true);

// wahi state dobara: fail
r = await call(`/api/auth/meta/callback?code=one&state=${flow.state}`, "GET", null, flow.cookie);
check("state cannot be reused", r.location.includes("meta=failed"), r.location);

// dusra business wahi account nahi le sakta
const cookieB = await signup("b@test.in", "Other Shop");
flow = await startFlow(cookieB);
r = await call(`/api/auth/meta/callback?code=steal&state=${flow.state}`, "GET", null, flow.cookie);
check("other business account blocked", r.location.includes("meta=already-connected"), r.location);
r = await call("/api/business/channels", "GET", null, cookieB);
check("hijack left B unconnected", r.data.connected.length === 0);

// zyada account: chunne ki screen
const cookieC = await signup("c@test.in", "Salon");
flow = await startFlow(cookieC);
r = await call(`/api/auth/meta/callback?code=two&state=${flow.state}`, "GET", null, flow.cookie);
const pending = new URL("https://x" + r.location).searchParams.get("pending") || "";
check("two accounts go to chooser", r.location.includes("meta=choose") && pending.length === 64, r.location);
r = await call("/api/business/meta/pending?pending=" + pending, "GET", null, cookieC);
check("chooser list has both, no token",
  r.data.accounts?.length === 2 && r.data.accounts[1].username === "salon.b"
  && !JSON.stringify(r.data).includes("TOKEN"), JSON.stringify(r.data));
r = await call("/api/business/meta/pending?pending=" + pending, "GET", null, cookieB);
check("pending of another business hidden", r.status === 404, String(r.status));
r = await call("/api/business/meta/choose", "POST", { pending, igId: "999000999000999" }, cookieC);
check("choose outside list rejected", r.status === 400, JSON.stringify(r.data));
r = await call("/api/business/meta/choose", "POST", { pending, igId: "333000333000333" }, cookieB);
check("choose by another business blocked", r.status === 404, String(r.status));
r = await call("/api/business/meta/choose", "POST", { pending, igId: "333000333000333" }, cookieC);
check("choose connects chosen account", r.status === 200 && r.data.ok === true
  && !JSON.stringify(r.data).includes("TOKEN"), JSON.stringify(r.data));
r = await call("/api/business/channels", "GET", null, cookieC);
check("chosen account is salon.b",
  r.data.connected.length === 1 && r.data.connected[0].displayName === "@salon.b",
  JSON.stringify(r.data));
r = await call("/api/business/meta/choose", "POST", { pending, igId: "222000222000222" }, cookieC);
check("pending cannot be reused", r.status === 404, String(r.status));

// Instagram account hi nahi mila
const cookieD = await signup("d@test.in", "No IG");
flow = await startFlow(cookieD);
r = await call(`/api/auth/meta/callback?code=none&state=${flow.state}`, "GET", null, flow.cookie);
check("no instagram account message", r.location.includes("meta=no-instagram"), r.location);

// /me/accounts khaali, granular scopes se Page token wala connect
const cookieE = await signup("e@test.in", "Granular Shop");
flow = await startFlow(cookieE);
r = await call(`/api/auth/meta/callback?code=granular&state=${flow.state}`, "GET", null, flow.cookie);
check("granular scopes connect via page token", r.location.includes("meta=connected"), r.location);
r = await call("/api/business/channels", "GET", null, cookieE);
check("granular account is granular.shop",
  r.data.connected.length === 1 && r.data.connected[0].displayName === "@granular.shop",
  JSON.stringify(r.data));
check("granular webhook subscribed on page node",
  subscribed.some((x) => x.url.includes("/555000555000555/subscribed_apps")
    && x.auth.includes("GRANULAR")), JSON.stringify(subscribed));

// Meta par cancel
flow = await startFlow(cookieD);
r = await call("/api/auth/meta/callback?error=access_denied", "GET", null, flow.cookie);
check("cancel on Meta handled", r.location.includes("meta=denied"), r.location);

// UI: manual ID/token form gaya, WhatsApp Coming soon, Instagram one-button
const app = readFileSync(new URL("../public/app.html", import.meta.url), "utf8");
const index = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
check("dashboard has no manual token form",
  !app.includes("conn-instagram-token") && !app.includes("conn-whatsapp-token")
  && !app.includes("conn-instagram-id") && !app.includes("conn-whatsapp-id"));
check("dashboard instagram one-button", app.includes('id="conn-instagram-btn"')
  && app.includes("/api/auth/meta/start"));
check("dashboard whatsapp coming soon", app.includes('id="badge-whatsapp">Coming soon'));
check("dashboard website copy button", app.includes('id="copy-code-card"'));
check("landing whatsapp coming soon, instagram chatbot (live tag nahi)",
  index.includes("WhatsApp chatbot <span class=\"soon\">Coming soon</span>")
  && index.includes("<h3>Instagram chatbot</h3>") && !index.includes("live-tag"));

console.log(`\n${passed}/${passed + failed} PASS`);
process.exit(failed ? 1 : 0);
