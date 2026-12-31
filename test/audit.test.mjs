// Senior audit 2026-12-31: sach wording, SEO, terms, widget accessibility.
import { readFileSync, existsSync } from "node:fs";
let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? "PASS " : "FAIL ") + name); cond ? pass++ : fail++; };
const index = readFileSync("public/index.html", "utf8");
const app = readFileSync("public/app.html", "utf8");
const widget = readFileSync("public/widget.js", "utf8");

ok("landing par personal baatein nahi (trial shartein/pehle client)", !/7-day|seven-day|free trial|first 5|first five|setup free/i.test(index) && index.includes("Start free"));
ok("landing par AI-status green dot nahi", !index.includes("ai-dot") && !index.includes("ai-status") && !index.includes("AI is live") && !index.includes("team is online") && !index.includes("/api/status") && !index.includes("live-tag"));
ok("website likhai proper English, Hinglish nahi", !/Data daalo|Chatbot taiyaar|Price kitna|Timing kya|faltu|Bhaiya|Namaste|ka price|hai kya|shuru karun/i.test(index + app));
ok("purana design wapas (eyebrow, box card, marquee, sticky CTA)", index.includes('class="eyebrow"') && index.includes('class="suite-card"') && index.includes('class="marquee"') && index.includes("mobile-sticky-cta"));
ok("desktop hero folder/page float", index.includes("@media (min-width:641px)") && index.includes("animation-name:folder-float-desktop") && index.includes("@keyframes folder-float-desktop") && index.includes("@media (min-width:641px) and (prefers-reduced-motion:reduce)"));
ok("landing whatsapp coming soon, instagram chatbot", index.includes("WhatsApp coming soon") && index.includes("Instagram chatbot"));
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
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
