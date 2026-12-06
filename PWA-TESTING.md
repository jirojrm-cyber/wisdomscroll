# PWA release checks

## Automated checks

Run the dependency-free static and worker regression checks with Node.js 22 or later:

```sh
node --test tests/pwa.test.cjs
```

The browser regression script requires Playwright and Chrome. Install Playwright in a separate tools directory (or use an existing installation), make it available through `NODE_PATH`, then run:

```sh
node tests/pwa-browser.cjs
```

Set `PWA_BROWSER_CHANNEL=msedge` to use installed Edge instead of Chrome. The script uses a temporary normal browser profile and a local HTTP server, not the live website. It checks Chrome's installability diagnostics, offline navigation, offline record persistence, HTTP-error fallback, cache isolation, and a two-tab A-to-B release upgrade. The release markers and simulated server failures exist only in test responses. No account sign-in is required. Optional `PWA_SCREENSHOT` saves the update banner for visual inspection.

## Deployment rules

- Deploy the entire repository together over HTTPS, preserving the relative file layout. Localhost is supported for development.
- Increment the `shell-v…` revision in `sw.js` whenever a shipped HTML, JS, CSS or precached asset changes. Shell responses are intentionally immutable: an old worker must not combine newer HTML with older scripts/styles.
- A failed precache must leave the old worker active. A successful update waits until the user chooses Update, or until all old app windows are closed and the browser activates it naturally.
- Update reloads only the page that requested activation. Other open pages keep their unfinished edits and offer Reload. Save unfinished forms before accepting either action.
- When upgrading from v18, its old interface does not understand waiting-worker notices. After visiting online to download the update, close all WisdomScroll tabs/windows and reopen once. Subsequent releases use the new Update notice.
- Caches are scoped to this app's registration URL. Only the original production scope also cleans up the exact legacy WisdomScroll cache names. Other apps' caches and localStorage records are preserved.

## Real-device acceptance

Automated desktop Chrome checks do not prove iOS or Android installation behavior. On iPhone Safari and Android Chrome:

1. Install from the browser and launch from the home-screen icon. Confirm standalone display and an unclipped icon.
2. Visit online and allow the initial offline download to finish. Enable airplane mode, close/reopen the app, and visit Home, Reading, Body Growth and Settings.
3. Save a Body Growth measurement offline, reopen the app, and verify that it remains. Read an already saved idea. AI generation, cloud sync, remote covers and Spotify require internet.
4. Reconnect. With an optional test account, verify that Reading changes synchronize. Never put real account credentials in automated tests.
5. Deploy a release with an incremented shell version while two pages are open. Confirm the notice appears without reloading either page. Save edits, choose Update, and verify one reload. The other page should offer Reload and retain its edits until accepted.
6. Relaunch the updated app offline. Confirm navigation and saved records still work. Keep device backups; browser storage may be cleared or evicted.

Lifecycle references: [waiting workers and explicit activation](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/skipWaiting), [keeping asynchronous cache work alive](https://developer.mozilla.org/en-US/docs/Web/API/ExtendableEvent/waitUntil).
