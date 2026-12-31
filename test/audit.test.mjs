// Senior audit 2026-12-31: sach wording, SEO, terms, widget accessibility.
import { readFileSync, existsSync } from "node:fs";
let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? "PASS " : "FAIL ") + name); cond ? pass++ : fail++; };
const index = readFileSync("public/index.html", "utf8");
const app = readFileSync("public/app.html", "utf8");
const widget = readFileSync("public/widget.js", "utf8");

ok("landing trial 200 sach", index.includes("7-day free trial with 200 questions"));
ok("landing whatsapp coming soon, instagram live", index.includes("WhatsApp coming soon") && index.includes("Instagram chatbot"));
ok("landing whatsapp choice wala jhooth nahi", !index.includes("Website, WhatsApp or Instagram — your choice"));
ok("landing email alert ka jhootha daava nahi", !index.includes("Dashboard + email warning"));
ok("landing never invents absolute daava nahi", !index.includes("never invents"));
ok("pricing teeno plan channel sach", index.includes("Website + Instagram chatbot") && !index.includes("All three channels together"));
ok("SEO og + canonical + json-ld", index.includes('property="og:title"') && index.includes('rel="canonical"') && index.includes("application/ld+json"));
ok("terms page hai aur footer link hai", existsSync("public/terms.html") && index.includes('href="/terms.html"'));
ok("robots + sitemap hai", existsSync("public/robots.txt") && existsSync("public/sitemap.xml"));
ok("dashboard noindex", app.includes('name="robots" content="noindex"'));
ok("widget aria-expanded + escape + live region", widget.includes("aria-expanded") && widget.includes("Escape") && widget.includes("aria-live"));
ok("widget input 16px (iOS zoom nahi)", widget.includes("font-size:16px"));
ok("mobile menu poori screen + dhundhla peeche", index.includes("nav.main{position:fixed;inset:0") && index.includes("backdrop-filter:blur(22px)"));
ok("mobile menu band button + escape + scroll lock", index.includes('id="nav-close"') && index.includes('"Escape"') && index.includes("body.menu-open{overflow:hidden}"));
ok("mobile menu purana sikuda dabba nahi", !index.includes("nav.main{display:none;position:absolute"));
ok("mobile flat: suite phone frame aur mock border gayab", index.includes(".phone-mini{width:100%;border:none;box-shadow:none") && index.includes(".suite-mock{background:var(--pale2);border-bottom:none"));
ok("mobile flat: mock row sirf hairline, faq dabba gayab", index.includes(".mock-row{background:transparent;border:none;border-bottom:1px solid var(--line)") && index.includes(".faq{border:none;background:transparent;padding:0"));
ok("mobile flat dashboard: channel/plan andar wala dabba gayab", app.includes(".channel{border:none;box-shadow:none;background:var(--pale2)") && app.includes(".plan{border:none;box-shadow:none;background:var(--pale2)"));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
