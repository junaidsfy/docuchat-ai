/* DocuChat AI website widget.
   Client adds one line before </body>:
   <script src="https://docuchat-ai-junaid.pages.dev/widget.js" data-key="dc_..." async></script>
*/
(function () {
  var script = document.currentScript;
  if (!script) return;
  var key = script.getAttribute("data-key") || "";
  if (!key) return;
  var origin = new URL(script.src).origin;
  if (window.__docuchatWidget) return;
  window.__docuchatWidget = true;

  var css =
    "#dcw-btn{position:fixed;right:20px;bottom:20px;z-index:2147483000;width:60px;height:60px;border-radius:20px;border:0;cursor:pointer;background:linear-gradient(155deg,#2a2190,#100c42);color:#fff;font-size:26px;box-shadow:0 14px 36px rgba(16,12,66,.4);display:flex;align-items:center;justify-content:center}" +
    "#dcw-panel{position:fixed;right:20px;bottom:92px;z-index:2147483000;width:min(370px,calc(100vw - 32px));height:min(540px,calc(100dvh - 124px));background:#fff;color:#17143d;border:1px solid rgba(23,20,61,.13);border-radius:24px;box-shadow:0 26px 64px rgba(16,12,66,.3);display:none;flex-direction:column;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif}" +
    "#dcw-panel.open{display:flex}" +
    "#dcw-head{background:linear-gradient(160deg,#2a2190,#100c42 80%);color:#fff;padding:18px 20px}" +
    "#dcw-head b{font-size:17px;display:block;letter-spacing:-.01em}" +
    "#dcw-head span{font-size:13px;color:#c9ccff}" +
    "#dcw-log{flex:1;overflow-y:auto;padding:18px;display:flex;flex-direction:column;gap:10px;background:linear-gradient(180deg,#fff,#eef0ff)}" +
    ".dcw-msg{max-width:85%;padding:11px 15px;border-radius:20px;font-size:14.5px;line-height:1.5;white-space:pre-wrap;word-break:break-word}" +
    ".dcw-me{align-self:flex-end;background:#2a2190;color:#fff;border-bottom-right-radius:6px}" +
    ".dcw-ai{align-self:flex-start;background:#fff;border:1px solid rgba(23,20,61,.13);border-bottom-left-radius:6px}" +
    "#dcw-form{display:flex;gap:8px;padding:12px;border-top:1px solid rgba(23,20,61,.13);background:#fff}" +
    "#dcw-input{flex:1;border:1px solid rgba(23,20,61,.16);border-radius:14px;background:#faf7f0;padding:12px 15px;font-size:16px;outline:none;min-width:0;min-height:48px;font-family:inherit;color:#17143d}" +
    "#dcw-input:focus{border-color:#3d31c9;background:#fff}" +
    "#dcw-send{border:2px solid #2a2190;border-radius:12px;background:#2a2190;color:#fff;padding:12px 20px;font-size:15px;font-weight:700;cursor:pointer;min-height:48px;font-family:inherit}" +
    "#dcw-send:hover{background:#3d31c9}" +
    "#dcw-send:disabled{opacity:.5}";
  var style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  var btn = document.createElement("button");
  btn.id = "dcw-btn";
  btn.type = "button";
  btn.setAttribute("aria-label", "Chat with us");
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-controls", "dcw-panel");
  btn.textContent = "💬";

  var panel = document.createElement("div");
  panel.id = "dcw-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Chat");
  panel.innerHTML =
    '<div id="dcw-head"><b id="dcw-name">Chat with us</b><span>Ask anything — we reply instantly</span></div>' +
    '<div id="dcw-log" aria-live="polite"></div>' +
    '<form id="dcw-form"><input id="dcw-input" type="text" placeholder="Type your question…" autocomplete="off" aria-label="Type your question" />' +
    '<button id="dcw-send" type="submit">Send</button></form>';

  function mount() {
    document.body.appendChild(btn);
    document.body.appendChild(panel);
    fetch(origin + "/api/widget/info?key=" + encodeURIComponent(key))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (info) {
        if (info && info.name) document.getElementById("dcw-name").textContent = info.name;
        if (info && info.websiteEnabled === false) { btn.style.display = "none"; }
      })
      .catch(function () {});
  }
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount);

  var greeted = false;
  btn.addEventListener("click", function () {
    panel.classList.toggle("open");
    btn.setAttribute("aria-expanded", panel.classList.contains("open") ? "true" : "false");
    if (panel.classList.contains("open")) {
      if (!greeted) { greeted = true; addMsg("Hello! Ask me anything about our prices, timings, or services.", "ai"); }
      document.getElementById("dcw-input").focus();
    }
  });

  function addMsg(text, who) {
    var log = document.getElementById("dcw-log");
    var div = document.createElement("div");
    div.className = "dcw-msg " + (who === "me" ? "dcw-me" : "dcw-ai");
    div.textContent = text;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
    return div;
  }

  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && panel.classList.contains("open")) {
      panel.classList.remove("open");
      btn.setAttribute("aria-expanded", "false");
      btn.focus();
    }
  });

  panel.querySelector("#dcw-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var input = document.getElementById("dcw-input");
    var send = document.getElementById("dcw-send");
    var question = input.value.trim();
    if (!question) return;
    input.value = "";
    addMsg(question, "me");
    var waiting = addMsg("…", "ai");
    send.disabled = true;
    fetch(origin + "/api/widget/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: key, question: question }),
    })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (data) {
        waiting.textContent = data.answer || data.error || "Sorry, something went wrong. Please try again.";
        if (data.contactPhone) {
          var link = document.createElement("a");
          link.href = "tel:" + data.contactPhone.replace(/[^\d+]/g, "");
          link.textContent = "📞 Call " + data.contactPhone;
          link.style.cssText = "display:block;margin-top:8px;color:#2a2190;font-weight:700";
          waiting.appendChild(link);
          var log = document.getElementById("dcw-log");
          log.scrollTop = log.scrollHeight;
        }
      })
      .catch(function () { waiting.textContent = "Sorry, something went wrong. Please try again."; })
      .finally(function () { send.disabled = false; input.focus(); });
  });
})();
