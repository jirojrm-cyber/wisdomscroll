/* WisdomScroll shared app behaviour: one service worker registration with a calm update notice,
   the header's scrolled state, and an offline badge. Loaded on every page. */
(function () {
  "use strict";
  var root = document.documentElement;
  var started = Date.now();
  if (window.matchMedia && matchMedia("(display-mode: standalone)").matches || navigator.standalone) root.classList.add("ws-standalone");

  // header: frosted once content scrolls under it
  function onScroll() { root.classList.toggle("ws-scrolled", (window.scrollY || document.documentElement.scrollTop) > 6); }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // offline badge
  function net() { root.classList.toggle("ws-offline", navigator.onLine === false); }
  window.addEventListener("online", net); window.addEventListener("offline", net); net();

  // updates: a fresh launch takes the new version at once; an open page is never reloaded under the reader
  if (!("serviceWorker" in navigator) || !(location.protocol === "https:" || location.hostname === "localhost")) return;
  var hadController = !!navigator.serviceWorker.controller, reloading = false;
  function notice() {
    if (document.querySelector(".ws-update")) return;
    var box = document.createElement("div");
    box.className = "ws-update"; box.setAttribute("role", "status");
    box.innerHTML = '<span>New version ready</span><button type="button">Update</button>';
    box.querySelector("button").addEventListener("click", function () { reloading = true; location.reload(); });
    document.body.appendChild(box);
    requestAnimationFrame(function () { box.classList.add("show"); });
  }
  navigator.serviceWorker.addEventListener("controllerchange", function () {
    if (!hadController || reloading) { hadController = true; return; } // first install: nothing to refresh
    if (Date.now() - started < 4000 && !document.hidden) { reloading = true; location.reload(); return; }
    notice();
  });
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then(function (reg) {
      reg.update();
      // look again when the app comes back to the front
      document.addEventListener("visibilitychange", function () { if (!document.hidden) reg.update().catch(function () {}); });
    }).catch(function () {});
  });
})();

/* WisdomScroll's own confirm box, used instead of the browser's plain pop-up.
   wsConfirm(title, message, okLabel, danger) -> Promise<boolean> */
(function () {
  "use strict";
  window.wsConfirm = function (title, message, okLabel, danger) {
    return new Promise(function (resolve) {
      var wrap = document.createElement("div");
      wrap.className = "ws-dialog";
      wrap.setAttribute("role", "alertdialog"); wrap.setAttribute("aria-modal", "true");
      wrap.innerHTML = '<div class="ws-dialog-box"><h2></h2><p></p><div class="ws-dialog-actions"><button type="button" class="ws-cancel">Cancel</button><button type="button" class="ws-ok"></button></div></div>';
      wrap.querySelector("h2").textContent = title;
      wrap.querySelector("p").textContent = message || "";
      var ok = wrap.querySelector(".ws-ok"), cancel = wrap.querySelector(".ws-cancel");
      ok.textContent = okLabel || "OK";
      if (danger) ok.classList.add("danger");
      var last = document.activeElement;
      function done(v) {
        wrap.classList.remove("show");
        document.removeEventListener("keydown", key);
        setTimeout(function () { wrap.remove(); try { last && last.focus(); } catch (e) {} }, 200);
        resolve(v);
      }
      function key(e) { if (e.key === "Escape") done(false); if (e.key === "Tab") { e.preventDefault(); (document.activeElement === ok ? cancel : ok).focus(); } }
      ok.addEventListener("click", function () { done(true); });
      cancel.addEventListener("click", function () { done(false); });
      wrap.addEventListener("click", function (e) { if (e.target === wrap) done(false); });
      document.addEventListener("keydown", key);
      document.body.appendChild(wrap);
      requestAnimationFrame(function () { wrap.classList.add("show"); cancel.focus(); });
    });
  };
  /* Save a file. In the installed iPhone app a plain download opens a dead-end viewer,
     so the share sheet is used where it can take files ("Save to Files", AirDrop, Mail). */
  window.wsSaveFile = function (name, text, type) {
    type = type || "application/json";
    var standalone = document.documentElement.classList.contains("ws-standalone");
    try {
      var file = new File([text], name, { type: type });
      if (standalone && navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file], title: name }).then(function () { return true; }, function (e) { return e && e.name === "AbortError" ? false : download(); });
      }
    } catch (e) {}
    return Promise.resolve(download());
    function download() {
      var url = URL.createObjectURL(new Blob([text], { type: type })), a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return true;
    }
  };
})();

/* Install hint on Home: iPhone has no install button, so it says how; Android/desktop Chrome get a real Install button.
   Shown from the second visit, never inside the installed app, and gone for good once dismissed. */
(function () {
  "use strict";
  var root = document.documentElement;
  if (root.getAttribute("data-ws") !== "home" || root.classList.contains("ws-standalone")) return;
  var KEY = "wisdomscroll.installHint", st = {};
  try { st = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
  if (st.done) return;
  st.visits = (st.visits || 0) + 1;
  try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {}
  var ua = navigator.userAgent || "", ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var safari = ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  var deferred = null;
  function close(forGood) {
    var c = document.querySelector(".ws-install"); if (c) { c.classList.remove("show"); setTimeout(function () { c.remove(); }, 300); }
    if (forGood) { st.done = 1; try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
  }
  function card(html) {
    if (document.querySelector(".ws-install") || st.visits < 2) return;
    var c = document.createElement("div");
    c.className = "ws-install"; c.setAttribute("role", "dialog"); c.setAttribute("aria-label", "Install WisdomScroll");
    c.innerHTML = '<img src="icon-192.png" alt="" width="44" height="44"><div class="ws-install-text"><b>Install WisdomScroll</b><span>' + html + '</span></div><button type="button" class="ws-install-x" aria-label="Dismiss">&times;</button>';
    c.querySelector(".ws-install-x").addEventListener("click", function () { close(true); });
    var go = c.querySelector(".ws-install-go");
    if (go) go.addEventListener("click", function () {
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.then(function (r) { close(r && r.outcome === "accepted"); deferred = null; });
    });
    document.body.appendChild(c);
    setTimeout(function () { c.classList.add("show"); }, 1200);
  }
  var SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
  if (safari) window.addEventListener("load", function () { card("Tap " + SHARE + " Share, then <b>Add to Home Screen</b> for full screen and offline use."); });
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault(); deferred = e;
    card('Full screen, offline and one tap away. <button type="button" class="ws-install-go">Install</button>');
  });
  window.addEventListener("appinstalled", function () { close(true); });
})();
