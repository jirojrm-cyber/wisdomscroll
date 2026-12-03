// Requires Playwright and Chrome (or PWA_BROWSER_CHANNEL=msedge).
// Runs against a temporary local server/profile; never touches the deployed app.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
let release = 'A';
const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (!url.pathname.startsWith('/wisdomscroll/')) { res.writeHead(404); res.end(); return; }
    const relative = url.pathname.slice('/wisdomscroll/'.length) || 'index.html';
    const file = path.resolve(root, relative);
    if (!file.startsWith(root + path.sep)) throw new Error('outside root');
    let body = await fs.readFile(file);
    if (relative === 'sw.js') body = Buffer.from(body.toString().replace(/shell-v\d+/, 'shell-test-' + release));
    // Mark the three shell parts independently to detect a mixed-version load.
    if (relative.endsWith('.html')) body = Buffer.from(body.toString().replace('<html', '<html data-test-release="' + release + '"'));
    if (relative === 'ws-ui.js') body = Buffer.from(body.toString() + '\nwindow.__testRelease = "' + release + '";');
    if (relative === 'ws-ui.css') body = Buffer.from(body.toString() + '\n:root { --test-release: ' + release + '; }');
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch (e) { res.writeHead(503); res.end('Simulated server failure'); }
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://localhost:' + server.address().port + '/wisdomscroll/';
  const context = await chromium.launchPersistentContext('', { channel: process.env.PWA_BROWSER_CHANNEL || 'chrome', headless: true, viewport: { width: 390, height: 844 },
    args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] });
  try {
    // No account, AI or third-party requests during the test.
    await context.route('**/*', route => new URL(route.request().url()).hostname === 'localhost' ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(15000);
    await page.goto(base);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const session = await context.newCDPSession(page);
    const manifest = await session.send('Page.getAppManifest');
    assert.equal(manifest.errors.length, 0);
    assert.equal(JSON.parse(manifest.data).display, 'standalone');
    const installability = await session.send('Page.getInstallabilityErrors');
    assert.deepEqual(installability.installabilityErrors, []);
    console.log('PASS: Chrome manifest and installability diagnostics');

    await context.setOffline(true);
    for (const route of ['', 'reading.html?open=account', 'body-growth.html', 'settings.html', 'home.html']) {
      await page.goto(base + route);
      await page.waitForFunction(() => window.__testRelease === 'A');
      assert.equal(await page.locator('html').getAttribute('data-test-release'), 'A');
    }
    await page.goto(base + 'body-growth.html');
    await page.locator('[data-tab="weight"]').click();
    await page.locator('#weight-input').fill('72.5');
    await page.locator('#weight-note').fill('Offline regression check');
    await page.locator('#weight-form button[type=submit]').click();
    await page.reload();
    assert.ok((await page.locator('#weight-records').textContent()).includes('72.5'));
    const records = await page.evaluate(() => JSON.parse(localStorage.getItem('wisdomscroll.bodyGrowth.v1')).weights);
    assert.equal(records[0].value, 72.5);
    console.log('PASS: offline navigation, query URLs, redirect and persisted Body Growth record');

    await context.setOffline(false);
    await page.goto(base + 'missing.html');
    assert.equal(await page.locator('html').getAttribute('data-ws'), 'home');
    console.log('PASS: HTTP 503 navigation falls back to cached Home');

    await page.goto(base + 'body-growth.html');
    await page.locator('[data-tab="weight"]').click();
    await page.locator('#weight-note').fill('Unfinished edit');
    const other = await context.newPage();
    await other.goto(base + 'settings.html');
    await page.evaluate(async () => {
      await caches.open('unrelated-app-cache');
      await caches.open('wisdomscroll:other-scope:shell-v1');
    });
    const shellA = await page.evaluate(async () => (await caches.keys()).find(k => k.endsWith('shell-test-A')));
    release = 'B';
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration()).waiting);
    await page.locator('.ws-update button').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.ws-update button').textContent(), 'Update');
    assert.equal(await page.locator('#weight-note').inputValue(), 'Unfinished edit');
    assert.equal(await page.evaluate(() => window.__testRelease), 'A');
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--test-release').trim()), 'A');
    // Reloading without approval must still load the old complete release and rediscover the waiting worker.
    await other.reload();
    await other.locator('.ws-update button').waitFor({ state: 'visible' });
    assert.equal(await other.evaluate(() => window.__testRelease), 'A');
    assert.equal(await other.locator('html').getAttribute('data-test-release'), 'A');
    assert.equal(await other.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--test-release').trim()), 'A');
    await page.bringToFront();
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.ws-update')).opacity === '1');
    const banner = await page.locator('.ws-update').boundingBox();
    assert.ok(banner.x >= 0 && banner.x + banner.width <= 390);
    assert.ok(banner.y >= 0 && banner.y + banner.height <= 844);
    if (process.env.PWA_SCREENSHOT) await page.screenshot({ path: process.env.PWA_SCREENSHOT, fullPage: true });
    console.log('PASS: update waits, preserves edits and keeps HTML/JS/CSS on release A');

    let reloads = 0;
    page.on('framenavigated', frame => { if (frame === page.mainFrame()) reloads++; });
    await page.locator('.ws-update button').click();
    await page.waitForFunction(() => window.__testRelease === 'B');
    assert.equal(reloads, 1);
    assert.equal(await page.locator('html').getAttribute('data-test-release'), 'B');
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--test-release').trim()), 'B');
    assert.ok((await page.locator('#weight-records').textContent()).includes('72.5'));
    await other.waitForFunction(() => document.querySelector('.ws-update button')?.textContent === 'Reload');
    assert.equal(await other.evaluate(() => window.__testRelease), 'A', 'other tab must not reload automatically');
    const keys = await page.evaluate(() => caches.keys());
    assert.ok(keys.includes('unrelated-app-cache'));
    assert.ok(keys.includes('wisdomscroll:other-scope:shell-v1'));
    assert.ok(!keys.includes(shellA));
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => window.__testRelease === 'B');
    console.log('PASS: approved update reloads once, preserves records and unrelated caches, and works offline');
    assert.deepEqual(errors, []);
    console.log('PASS: no page JavaScript errors');
  } finally { await context.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => server.close());
