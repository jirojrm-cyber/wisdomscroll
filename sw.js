/* WisdomScroll app shell: cache every module separately for offline navigation. */
const SHELL = "wisdomscroll-shell-v18";
const FONTS = "wisdomscroll-fonts-v1";
const FILES = [
  "./", "index.html", "settings.html", "reading.html", "body-growth.html", "home.html",
  "manifest.webmanifest", "ws-ui.css", "ws-ui.js",
  "assets/photo-reading.webp", "assets/photo-body.webp", "assets/photo-ai.webp",
  "assets/photo-daily-life.webp", "assets/photo-goals-habits.webp", "assets/photo-my-growth.webp",
  "icon-180.png", "icon-192.png",
  "icon-512.png", "icon-maskable-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== SHELL && key !== FONTS).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (req.mode === "navigate") {
      // Network first, then the exact saved page; fall back to the module hub.
      event.respondWith(
        fetch(req, { cache: "no-store" }).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL).then((cache) => cache.put(req, copy));
          }
          return res;
        }).catch(() =>
          caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("index.html"))
        )
      );
      return;
    }
    // shared styles and scripts: answer from the cache at once, refresh it in the background
    if (/\.(css|js|webmanifest)$/.test(url.pathname)) {
      event.respondWith(
        caches.open(SHELL).then((cache) => cache.match(req).then((hit) => {
          const fresh = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
          return hit || fresh;
        }))
      );
      return;
    }
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(SHELL).then((cache) => cache.put(req, copy));
        }
        return res;
      }))
    );
    return;
  }

  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(
      caches.open(FONTS).then((cache) => cache.match(req).then((hit) => {
        const fresh = fetch(req).then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        }).catch(() => hit);
        return hit || fresh;
      }))
    );
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) return client.focus();
      }
      return self.clients.openWindow("./");
    })
  );
});
