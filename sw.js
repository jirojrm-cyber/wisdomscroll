/* Bump the shell version whenever a shipped page, script, style or asset changes.
   A release is precached together and stays unchanged until the user updates. */
const PREFIX = "wisdomscroll:" + encodeURIComponent(self.registration.scope) + ":";
const SHELL = PREFIX + "shell-v19";
const FONTS = PREFIX + "fonts-v1";
const FILES = [
  "./", "index.html", "settings.html", "reading.html", "body-growth.html", "home.html",
  "manifest.webmanifest", "ws-ui.css", "ws-ui.js",
  "assets/photo-reading.webp", "assets/photo-body.webp", "assets/photo-ai.webp",
  "assets/photo-daily-life.webp", "assets/photo-goals-habits.webp", "assets/photo-my-growth.webp",
  "icon-180.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png"
];
const shellURLs = new Set(FILES.map((file) => new URL(file, self.registration.scope).href));
const hubURL = new URL("index.html", self.registration.scope).href;

self.addEventListener("install", (event) => {
  // Bypass the HTTP cache so the whole shell comes from this deployment.
  // Do not skip waiting: an existing reader chooses when to update.
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(
    FILES.map((file) => new Request(new URL(file, self.registration.scope), { cache: "reload" }))
  )));
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  // CacheStorage is shared by every app on an origin. Only remove our own caches.
  const legacyScope = self.registration.scope === "https://jirojrm-cyber.github.io/wisdomscroll/";
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) =>
    (key.startsWith(PREFIX) && key !== SHELL && key !== FONTS) ||
    (legacyScope && /^wisdomscroll-(shell|fonts)-v\d+$/.test(key))
  ).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

async function pageOrAsset(request, canonicalURL) {
  const cache = await caches.open(SHELL);
  const hit = shellURLs.has(canonicalURL) && await cache.match(canonicalURL);
  if (hit) return hit;
  // Unknown navigations (or an evicted entry) can still use the saved hub on
  // network failure AND HTTP failure. Never overwrite a release with newer HTML.
  let response;
  try {
    response = await fetch(request);
    if (response.ok) return response;
  } catch (e) {}
  if (request.mode === "navigate") {
    return await cache.match(hubURL) || response || new Response(
      "WisdomScroll is unavailable offline. Reconnect and reopen the app.",
      { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }
    );
  }
  return response || Response.error();
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin && url.href.startsWith(self.registration.scope)) {
    const canonical = new URL(url);
    canonical.search = "";
    canonical.hash = "";
    if (req.mode === "navigate" || shellURLs.has(canonical.href)) {
      event.respondWith(pageOrAsset(req, canonical.href));
    }
    return;
  }

  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    const saved = caches.open(FONTS).then(async (cache) => ({ cache, hit: await cache.match(req) }));
    const fresh = saved.then(async ({ cache, hit }) => {
      try {
        const res = await fetch(req);
        if (res.ok) {
          // A quota failure must not hide a usable network response.
          try { await cache.put(req, res.clone()); } catch (e) {}
          return res;
        }
        return hit || res;
      } catch (e) { return hit || Response.error(); }
    });
    event.respondWith(saved.then(({ hit }) => hit || fresh));
    // Keep the worker alive even when a cached font was returned immediately.
    event.waitUntil(fresh.then(() => {}));
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const client of list) {
      if (client.url.startsWith(self.registration.scope) && "focus" in client) return client.focus();
    }
    return self.clients.openWindow(self.registration.scope);
  }));
});
