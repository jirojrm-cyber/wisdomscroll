/* WisdomScroll shared app behaviour: one service worker registration with a calm update notice,
   the header's scrolled state, and an offline badge. Loaded on every page. */
(function () {
  "use strict";
  var root = document.documentElement;
  if (window.matchMedia && matchMedia("(display-mode: standalone)").matches || navigator.standalone) root.classList.add("ws-standalone");

  function onScroll() { root.classList.toggle("ws-scrolled", (window.scrollY || document.documentElement.scrollTop) > 6); }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  function net() { root.classList.toggle("ws-offline", navigator.onLine === false); }
  window.addEventListener("online", net); window.addEventListener("offline", net); net();

  var checkButton = document.getElementById("check-app-update");
  function updateStatus(message) {
    var status = document.getElementById("app-update-status");
    if (status) status.textContent = message;
  }
  if (!("serviceWorker" in navigator) || !window.isSecureContext) {
    if (checkButton) checkButton.disabled = true;
    updateStatus("Update checks require a supported browser and a secure connection.");
    return;
  }
  var hadController = !!navigator.serviceWorker.controller;
  var registrationPromise;
  var waiting = null, requested = false, reloading = false, retryTimer = null;
  function reloadOnce() {
    if (reloading) return;
    reloading = true;
    clearTimeout(retryTimer);
    location.reload();
  }
  function notice(worker) {
    waiting = worker || null;
    updateStatus(waiting ? "New version ready. Save edits, then choose Update." : "New version active. Save edits, then choose Reload.");
    var box = document.querySelector(".ws-update");
    if (!box) {
      box = document.createElement("div");
      box.className = "ws-update"; box.setAttribute("role", "status");
      box.innerHTML = '<span><b></b><small>Save unfinished edits before updating.</small></span><button type="button">Update</button>';
      box.querySelector("button").addEventListener("click", function () {
        if (requested) return;
        if (!waiting || waiting.state === "activated") { reloadOnce(); return; }
        if (waiting.state !== "installed") return;
        requested = true;
        box.querySelector("button").disabled = true;
        box.querySelector("button").textContent = "Updating…";
        // Only this explicit action lets the downloaded worker take control.
        waiting.postMessage({ type: "SKIP_WAITING" });
        retryTimer = setTimeout(function () {
          requested = false;
          box.querySelector("button").disabled = false;
          box.querySelector("button").textContent = "Retry";
        }, 15000);
      });
      document.body.appendChild(box);
      requestAnimationFrame(function () { box.classList.add("show"); });
    }
    box.querySelector("b").textContent = waiting ? "New version ready" : "New version active";
    box.querySelector("button").textContent = waiting ? "Update" : "Reload";
  }
  navigator.serviceWorker.addEventListener("controllerchange", function () {
    if (!hadController) { hadController = true; return; }
    if (requested) { reloadOnce(); return; }
    // Another tab may have approved the update. Preserve this tab's unfinished work.
    notice(null);
  });
  function register() {
    if (registrationPromise) return registrationPromise;
    registrationPromise = navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then(function (reg) {
      function showWaiting() {
        if (reg.waiting && navigator.serviceWorker.controller) notice(reg.waiting);
      }
      function watch(worker) {
        if (!worker) return;
        worker.addEventListener("statechange", function () {
          if (worker.state === "installed") showWaiting();
        });
      }
      showWaiting();
      watch(reg.installing);
      reg.addEventListener("updatefound", function () { watch(reg.installing); });
      function check() { reg.update().then(showWaiting).catch(function () {}); }
      check();
      document.addEventListener("visibilitychange", function () { if (!document.hidden) check(); });
      window.addEventListener("online", check);
      return reg;
    }).catch(function () { registrationPromise = null; return null; });
    return registrationPromise;
  }
  function settledWorker(worker) {
    return new Promise(function (resolve) {
      if (!worker || worker.state === "installed" || worker.state === "activated" || worker.state === "redundant") { resolve(); return; }
      var timer = setTimeout(done, 15000);
      function done() { clearTimeout(timer); worker.removeEventListener("statechange", changed); resolve(); }
      function changed() { if (["installed", "activated", "redundant"].includes(worker.state)) done(); }
      worker.addEventListener("statechange", changed);
    });
  }
  if (checkButton) checkButton.addEventListener("click", async function () {
    if (navigator.onLine === false) { updateStatus("You’re offline. Connect to the internet to check for updates."); return; }
    checkButton.disabled = true;
    updateStatus("Checking for updates…");
    try {
      var reg = await register();
      if (!reg) throw new Error("Registration unavailable");
      await reg.update();
      var installing = reg.installing;
      await settledWorker(installing);
      if (reg.waiting && navigator.serviceWorker.controller) notice(reg.waiting);
      else if (reg.installing) updateStatus("Update is still downloading. You can keep using the app.");
      else if (installing && installing.state === "redundant") updateStatus("The update could not finish. Please try again.");
      else if (document.querySelector(".ws-update")) notice(waiting);
      else updateStatus("You’re up to date. No newer version was found.");
    } catch (error) { updateStatus("Could not check for updates. Check your connection and try again."); }
    finally { checkButton.disabled = false; }
  });
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register);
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
  if (safari) window.addEventListener("load", function () { card("Tap " + SHARE + " Share, then <b>Add to Home Screen</b>. Saved content works offline; AI and sync need internet."); });
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault(); deferred = e;
    card('Saved content works offline; AI and sync need internet. <button type="button" class="ws-install-go">Install</button>');
  });
  window.addEventListener("appinstalled", function () { close(true); });
})();
