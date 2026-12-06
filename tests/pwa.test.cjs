// Dependency-free regression checks: node --test tests/pwa.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const scope = 'https://jirojrm-cyber.github.io/wisdomscroll/';
const prefix = 'wisdomscroll:' + encodeURIComponent(scope) + ':';

function harness() {
  const stores = new Map(), handlers = {};
  const h = { stores, network: 'online', skipped: 0, requests: [], writes: 0 };
  const key = r => new URL(typeof r === 'string' ? r : r.url, scope).href;
  const fetch = async r => {
    h.requests.push(key(r));
    if (h.network === 'offline') throw new TypeError('offline');
    return new Response('network:' + key(r), { status: h.network === 'error' ? 503 : 200 });
  };
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const entries = stores.get(name);
      return {
        async addAll(requests) {
          assert.ok(requests.every(r => r.cache === 'reload'));
          const values = await Promise.all(requests.map(async r => {
            const response = await fetch(r);
            if (!response.ok) throw new Error('precache failed');
            return [key(r), response];
          }));
          for (const [url, response] of values) entries.set(url, response);
        },
        async match(r) { return entries.get(key(r))?.clone(); },
        async put(r, response) {
          if (h.writeGate) await h.writeGate;
          h.writes++;
          if (h.quotaFailure) throw new Error('quota');
          entries.set(key(r), response);
        }
      };
    },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); }
  };
  vm.runInNewContext(source, {
    URL, Request, Response, Set, caches, fetch,
    self: { registration: { scope }, location: new URL(scope + 'sw.js'),
      addEventListener: (type, handler) => { handlers[type] = handler; },
      skipWaiting: async () => { h.skipped++; }, clients: { claim: async () => {} } }
  });
  h.dispatch = async (type, extra = {}) => {
    const waits = [];
    handlers[type]({ ...extra, waitUntil: p => waits.push(p) });
    await Promise.all(waits);
  };
  h.request = (url, mode = 'navigate', method = 'GET') => {
    const waits = []; let response;
    handlers.fetch({ request: { url: key(url), mode, method },
      respondWith: p => { response = p; }, waitUntil: p => waits.push(p) });
    return { response, done: Promise.all(waits), lifetimeCount: waits.length };
  };
  return h;
}

test('all scripts parse and manifest assets exist', () => {
  let scripts = 0;
  for (const file of fs.readdirSync(root)) {
    if (!/\.(js|html)$/.test(file)) continue;
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    const blocks = file.endsWith('.js') ? [text] : [...text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(m => !/\bsrc\s*=/.test(m[1])).map(m => m[2]);
    for (const block of blocks) { new vm.Script(block, { filename: file }); scripts++; }
  }
  assert.ok(scripts >= 7, 'all shipped inline and external scripts are parsed');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest')));
  for (const asset of [...manifest.icons, ...manifest.screenshots]) assert.ok(fs.existsSync(path.join(root, asset.src)));
});

test('install waits for complete precache and only a message skips waiting', async () => {
  const h = harness(); await h.dispatch('install');
  const required = ['body-growth.html', 'body-dash.js', 'body-dash.css', 'body-metrics.js', 'ws-ui.js', 'settings.html'];
  for (const asset of required) assert.ok(h.requests.includes(new URL(asset, scope).href), asset + ' must be precached');
  for (const url of h.requests) assert.ok(fs.existsSync(path.join(root, new URL(url).pathname.slice('/wisdomscroll/'.length) || 'index.html')), url + ' must exist');
  assert.equal(h.skipped, 0);
  await h.dispatch('message', { data: { type: 'SKIP_WAITING' } });
  assert.equal(h.skipped, 1);
  const failed = harness(); failed.network = 'error';
  await assert.rejects(failed.dispatch('install'), /precache failed/);
  assert.equal(failed.skipped, 0);
});

test('activation keeps other apps and other scopes, removes only obsolete owned caches', async () => {
  const h = harness(); await h.dispatch('install');
  const names = ['another-app-cache', prefix + 'shell-v18', prefix + 'fonts-v1', 'wisdomscroll-shell-v18', 'wisdomscroll-fonts-v1', 'wisdomscroll:another-scope:shell-v1'];
  names.forEach(n => h.stores.set(n, new Map()));
  await h.dispatch('activate');
  assert.ok(h.stores.has('another-app-cache'));
  assert.ok(h.stores.has('wisdomscroll:another-scope:shell-v1'));
  assert.ok(h.stores.has(prefix + 'fonts-v1'));
  for (const n of [prefix + 'shell-v18', 'wisdomscroll-shell-v18', 'wisdomscroll-fonts-v1']) assert.ok(!h.stores.has(n));
});

test('offline pages, query strings and shared assets come from the same immutable release', async () => {
  const h = harness(); await h.dispatch('install'); h.requests = []; h.network = 'offline';
  for (const url of ['./', 'index.html', 'reading.html?open=account', 'body-growth.html', 'body-metrics.js', 'body-dash.js', 'body-dash.css', 'settings.html', 'home.html', 'ws-ui.js', 'ws-ui.css', 'icon-192.png']) {
    const result = await h.request(url).response;
    assert.equal(result.status, 200);
    assert.equal(await result.text(), 'network:' + new URL(url.split('?')[0], scope).href);
  }
  assert.equal(h.requests.length, 0);
  h.network = 'online'; await h.request('reading.html').response;
  assert.equal(h.requests.length, 0, 'online navigation must not replace the release with newer HTML');
});

test('unknown navigation falls back to the hub for both network and HTTP failures', async () => {
  const h = harness(); await h.dispatch('install');
  for (const network of ['offline', 'error']) {
    h.network = network;
    assert.equal(await (await h.request('missing.html').response).text(), 'network:' + scope + 'index.html');
  }
});

test('font refresh keeps the event alive until cache writes finish and survives quota failure', async () => {
  const h = harness(); await h.dispatch('install');
  const url = 'https://fonts.googleapis.com/css2?family=Manrope';
  h.stores.set(prefix + 'fonts-v1', new Map([[url, new Response('saved font')]]));
  let release;
  h.writeGate = new Promise(resolve => { release = resolve; });
  const request = h.request(url, 'cors');
  assert.equal(request.lifetimeCount, 1);
  assert.equal(await (await request.response).text(), 'saved font');
  assert.equal(h.writes, 0);
  release(); await request.done; assert.equal(h.writes, 1);
  h.quotaFailure = true;
  const fresh = h.request(url + '&weight=700', 'cors');
  assert.equal((await fresh.response).status, 200); await fresh.done;
});

test('API calls, mutations and other apps are not intercepted', () => {
  const h = harness();
  for (const [url, mode, method] of [['https://covers.openlibrary.org/a.jpg', 'cors', 'GET'], ['https://jirojrm-cyber.github.io/another-app/', 'navigate', 'GET'], ['reading.html', 'cors', 'POST']]) {
    assert.equal(h.request(url, mode, method).response, undefined);
  }
});
