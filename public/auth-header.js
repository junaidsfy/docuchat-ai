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
    "[data-auth-header] .auth-name{max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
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
        var name = el("a", "btn btn-outline auth-name", state.name || "Open dashboard", "/app.html");
        name.title = (state.name || "") + " — open dashboard";
        box.appendChild(name);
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
        box.appendChild(el("a", "", (state.name || "Dashboard") + " — open dashboard", "/app.html"));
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
