// NODE_PATH may point to an existing Playwright installation. Uses an isolated profile.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer(async (req, res) => {
  try {
    const file = path.resolve(root, '.' + new URL(req.url, 'http://localhost').pathname);
    if (!file.startsWith(root + path.sep)) throw Error('outside root');
    const body = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ channel: process.env.PWA_BROWSER_CHANNEL || 'chrome', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + server.address().port + '/body-growth.html');
    await page.waitForFunction(() => !!window.BGDash);
    assert.match(await page.locator('[data-ql="steps"]').first().textContent(), /Tap to log/);
    await page.locator('[data-ql="steps"]').first().click();
    await page.locator('#ql-save-steps').click();
    assert.equal(await page.evaluate(() => BG.data.activities.length), 0, 'blank step input must not save zero');
    await page.locator('#ql-steps').fill('0');
    await page.locator('#ql-save-steps').click();
    await page.waitForFunction(() => document.getElementById('ql').hidden);
    await page.reload();
    assert.equal(await page.evaluate(() => BGMetrics.activity(BG.data.activities, BG.today()).steps), 0);
    assert.match(await page.locator('#bd-dash').textContent(), /1\/7 days logged · average 0/);
    console.log('PASS: empty versus zero steps; saved zero survives reload');

    await page.evaluate(() => {
      const today = BG.today(), d = new Date(); d.setDate(d.getDate() - 1); const yesterday = BG.localDate(d);
      Object.assign(BG.data.profile, { age: 29, sex: 'male', height: 175, start: 80, target: 75 });
      BG.data.weights.push({ id: 'weight', date: today, value: 76.4 });
      BG.data.activities = [{ id: 'watch', date: today, source: 'Watch', steps: 8000 }, { id: 'phone', date: today, source: 'Phone', steps: 7000 }, { id: 'yesterday', date: yesterday, source: 'Watch', steps: 4000 }];
      BG.persist(); BG.render();
    });
    await page.locator('[data-ql="steps"]').first().click();
    assert.equal(await page.locator('#ql-steps').inputValue(), '8000');
    await page.locator('[data-chips="sday"] [data-v="1"]').click();
    assert.equal(await page.locator('#ql-steps').inputValue(), '4000');
    await page.locator('[data-chips="sday"] [data-v="0"]').click();
    await page.locator('#ql-steps').fill('6000');
    await page.locator('#ql-save-steps').click();
    await page.waitForFunction(() => document.getElementById('ql').hidden);
    assert.equal(await page.evaluate(() => BGMetrics.activity(BG.data.activities, BG.today()).steps), 6000);
    assert.equal(await page.evaluate(() => BG.data.activities.length), 4);
    console.log('PASS: source overlap, downward manual correction and date switching');

    await page.locator('[data-tab="nutrition"]').click();
    await page.locator('#food-name').fill('Test lunch');
    await page.locator('#food-calories').fill('500');
    await page.locator('#food-form button[type="submit"]').click();
    assert.equal(await page.evaluate(() => BG.data.nutrition[0].protein), null);
    assert.match(await page.locator('#food-records').textContent(), /P — g/);
    assert.match(await page.locator('#food-complete-note').textContent(), /Partial log/);
    await page.locator('#food-complete').check();
    assert.equal(await page.evaluate(() => BGMetrics.week(BG.data, [BG.today()]).calorieAverage), 500);
    assert.equal(await page.evaluate(() => BGMetrics.week(BG.data, [BG.today()]).proteinAverage), null);
    await page.reload();
    await page.locator('[data-tab="nutrition"]').click();
    assert.equal(await page.locator('#food-complete').isChecked(), true);
    await page.locator('[data-tab="overview"]').click();
    await page.locator('[data-ql="food"]').first().click();
    await page.locator('[data-food="Rice"]').click();
    await page.locator('#ql-save-food').click();
    await page.waitForFunction(() => document.getElementById('ql').hidden);
    assert.equal(await page.evaluate(() => BGMetrics.week(BG.data, [BG.today()]).calorieAverage), null);
    console.log('PASS: partial meals excluded, unknown protein retained, completion persists and resets after adding food');

    await page.locator('[data-tab="nutrition"]').click();
    await page.locator('#food-complete').check();
    await page.locator('[data-del-food]').first().click();
    await page.locator('.ws-ok').click();
    await page.waitForFunction(() => !BG.data.foodComplete[BG.today()]);
    assert.equal(await page.locator('#food-complete').isChecked(), false);
    console.log('PASS: confirmed deletion resets food-day completion');

    await page.locator('[data-tab="activity"]').click();
    const date = await page.evaluate(() => BG.today());
    const xml = '<HealthData>' + [
      ['Watch', '3000', '09', '10'], ['Watch', '3000', '09', '10'], ['Watch', '2000', '10', '11'], ['Phone', '4500', '09', '11']
    ].map(([source, value, from, to]) => `<Record type="HKQuantityTypeIdentifierStepCount" sourceName="${source}" value="${value}" unit="count" startDate="${date} ${from}:00:00 +0800" endDate="${date} ${to}:00:00 +0800"/>`).join('') + '</HealthData>';
    for (let i = 0; i < 2; i++) {
      await page.locator('#wearable-file').setInputFiles({ name: 'health.xml', mimeType: 'application/xml', buffer: Buffer.from(xml) });
      await page.locator('#import-btn').click();
      await page.waitForFunction(() => document.getElementById('import-status').textContent.includes('1 day(s)'));
    }
    const imported = await page.evaluate(() => BG.data.activities.filter(x => x.source === 'health'));
    assert.equal(imported.length, 1); assert.equal(imported[0].steps, 5000);
    assert.equal(await page.evaluate(() => BGMetrics.activity(BG.data.activities, BG.today()).steps), 6000, 'imports must respect a manual correction');
    await page.locator('#wearable-file').setInputFiles({ name: 'distance.csv', mimeType: 'text/csv', buffer: Buffer.from('date,distance_km\n' + date + ',5') });
    await page.locator('#import-btn').click();
    await page.waitForFunction(() => BG.data.activities.some(x => x.source === 'distance'));
    assert.equal(await page.evaluate(() => BG.data.activities.find(x => x.source === 'distance').steps), null);
    console.log('PASS: Apple device/sample overlap and repeated imports; distance-only import keeps steps unknown');

    await page.locator('[data-tab="overview"]').click();
    assert.equal(await page.locator('#bd-ranges').evaluate(el => el.open), false);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const tab of ['overview', 'nutrition', 'activity']) {
        await page.locator('[data-tab="' + tab + '"]').click();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), tab + ' must fit at ' + width);
      }
      await page.locator('[data-tab="overview"]').click();
      await page.locator('#bd-ranges summary').click();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'expanded ranges must fit');
      await page.locator('#bd-ranges summary').click();
    }
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForFunction(() => getComputedStyle(document.getElementById('toast')).opacity === '0');
    assert.ok(await page.locator('header').evaluate(el => el.getBoundingClientRect().top < 2));
    if (process.env.BODY_SCREENSHOT) await page.screenshot({ path: process.env.BODY_SCREENSHOT });
    assert.deepEqual(errors, []);
    console.log('PASS: mobile layouts at 320/390 px, reference disclosure, no JavaScript errors');
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
