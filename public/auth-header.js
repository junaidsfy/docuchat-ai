/* Header auth state: logged out / free trial / paid plan.
   Session sach /api/auth/me se aata hai; localStorage sirf pehle paint
   ke liye hint hai taaki galat button flash na ho. */
(function () {
  "use strict";
  var HINT = "dc-auth-hint";

  var style = document.createElement("style");
  style.textContent =
    "[data-auth-header]{display:flex;gap:.7rem;align-items:center;margin-left:auto}" +
    "[data-auth-header] .btn{display:inline-flex;align-items:center;padding:.62rem 1.35rem;border-radius:999px;" +
    "background:var(--ink,#17143d);color:#fff;text-decoration:none;font-weight:700;font-size:.94rem;white-space:nowrap}" +
    "[data-auth-header] .btn-outline{background:transparent;color:var(--ink,#17143d);border:1px solid var(--line,rgba(23,20,61,.2))}" +
    "[data-auth-header] .auth-avatar{position:relative;display:inline-flex;align-items:center;justify-content:center;" +
    "width:40px;height:40px;border-radius:50%;flex:none;text-decoration:none;color:#fff;font-weight:800;font-size:1rem;" +
    "background:linear-gradient(135deg,var(--ink,#17143d),var(--accent,#2b2bd6));" +
    "box-shadow:0 4px 14px rgba(23,20,61,.25),inset 0 0 0 2px rgba(255,255,255,.85);transition:transform .15s ease,box-shadow .15s ease}" +
    "[data-auth-header] .auth-avatar:hover{transform:translateY(-1px);box-shadow:0 7px 18px rgba(23,20,61,.3),inset 0 0 0 2px #fff}" +
    "[data-auth-header] .auth-avatar:focus-visible{outline:2px solid var(--accent,#2b2bd6);outline-offset:2px}" +
    ".auth-dot{position:absolute;right:-1px;bottom:-1px;width:11px;height:11px;border-radius:50%;" +
    "background:#1db954;border:2px solid #fff;box-sizing:border-box}" +
    ".nav-auth .auth-avatar{position:relative;display:inline-flex;align-items:center;justify-content:center;" +
    "width:34px;height:34px;border-radius:50%;flex:none;color:#fff;font-weight:800;font-size:.9rem;" +
    "background:linear-gradient(135deg,var(--ink,#17143d),var(--accent,#2b2bd6))}" +
    ".nav-auth .auth-dash{display:flex;align-items:center;gap:.65rem}" +
    "[data-auth-header] .auth-logout{background:none;border:0;cursor:pointer;font:inherit;" +
    "font-weight:600;font-size:.92rem;color:var(--muted,#5b5878);padding:.4rem .2rem}" +
    "[data-auth-header] .auth-logout:hover{color:var(--ink,#17143d);text-decoration:underline}" +
    ".nav-auth{display:none}" +
    "@media (max-width:980px){.nav-auth{display:flex;flex-direction:column}" +
    ".nav-auth a,.nav-auth button{padding:.85rem 0;border:0;border-bottom:1px solid var(--line,rgba(23,20,61,.13));" +
    "background:none;text-align:left;font:inherit;font-weight:600;color:var(--ink,#17143d);cursor:pointer;text-decoration:none}}" +
    "@media (max-width:640px){[data-auth-header]{display:none}}";
  document.head.appendChild(style);

  function el(tag, cls, text, href) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    if (href) n.href = href;
    return n;
  }

  /* Logged-in mark: business naam text ki jagah circular avatar
     (pehla letter) + green dot. Naam sirf tooltip/aria me. */
  function avatar(state, asSpan) {
    var name = (state && state.name) || "";
    var m = name.match(/[A-Za-z0-9]/);
    var a = asSpan
      ? el("span", "auth-avatar", m ? m[0].toUpperCase() : "D")
      : el("a", "auth-avatar", m ? m[0].toUpperCase() : "D", "/app.html");
    if (!asSpan) {
      a.title = (name ? name + " — " : "") + "Open dashboard";
      a.setAttribute("aria-label", (name ? name + ". " : "") + "Logged in. Open dashboard");
    }
    a.appendChild(el("span", "auth-dot"));
    return a;
  }

  function logout() {
    try { localStorage.removeItem(HINT); } catch (e) {}
    fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .catch(function () {})
      .then(function () { render(null); });
  }

  /* state: null = logged out; {name, plan} = logged in */
  function render(state) {
    var paid = state && state.plan && state.plan !== "trial";
    var primaryText = !state ? "Start for FREE →" : paid ? "Buy more questions →" : "Upgrade →";
    var primaryHref = !state ? "/app.html" : "/app.html#plans";

    document.querySelectorAll("[data-auth-header]").forEach(function (box) {
      box.textContent = "";
      if (!state) {
        box.appendChild(el("a", "btn btn-outline", "Login", "/app.html"));
      } else {
        box.appendChild(avatar(state));
      }
      box.appendChild(el("a", "btn", primaryText, primaryHref));
      if (state) {
        var out = el("button", "auth-logout", "Log out");
        out.type = "button";
        out.addEventListener("click", logout);
        box.appendChild(out);
      }
    });

    document.querySelectorAll("[data-auth-nav]").forEach(function (box) {
      box.textContent = "";
      if (!state) {
        box.appendChild(el("a", "", "Login", "/app.html"));
        box.appendChild(el("a", "", "Start for FREE →", "/app.html"));
      } else {
        var dash = el("a", "auth-dash", "", "/app.html");
        dash.title = (state.name ? state.name + " — " : "") + "Open dashboard";
        dash.appendChild(avatar(state, true));
        dash.appendChild(el("span", "", "Dashboard"));
        box.appendChild(dash);
        box.appendChild(el("a", "", primaryText, primaryHref));
        var out = el("button", "", "Log out");
        out.type = "button";
        out.addEventListener("click", logout);
        box.appendChild(out);
      }
    });

    document.querySelectorAll("[data-auth-sticky]").forEach(function (box) {
      box.textContent = "";
      box.appendChild(el("a", "btn", primaryText, primaryHref));
    });
  }

  function hint() {
    try {
      var raw = localStorage.getItem(HINT);
      if (!raw) return null;
      var h = JSON.parse(raw);
      return h && h.name ? { name: String(h.name), plan: String(h.plan || "trial") } : null;
    } catch (e) { return null; }
  }

  function check() {
    fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (data && data.user) {
          var state = {
            name: (data.business && data.business.name) || data.user.name || data.user.email || "",
            plan: (data.business && data.business.plan) || "trial",
          };
          try { localStorage.setItem(HINT, JSON.stringify(state)); } catch (e) {}
          render(state);
        } else {
          try { localStorage.removeItem(HINT); } catch (e) {}
          render(null);
        }
      })
      .catch(function () { /* network fail: hint wala state rehne do */ });
  }

  render(hint());
  check();
  /* Back button (bfcache) par bhi sahi state — Junaid ki report yahi thi */
  window.addEventListener("pageshow", function (e) { if (e.persisted) check(); });
})();
