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
