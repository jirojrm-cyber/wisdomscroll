# Body Growth v3.1.2

Run dependency-free regression tests with:

```sh
node --test tests/body-metrics.test.cjs tests/pwa.test.cjs
```

With Playwright available through `NODE_PATH` and Chrome installed:

```sh
node tests/body-browser.cjs
node tests/pwa-browser.cjs
```

`PWA_BROWSER_CHANNEL=msedge` selects Edge. `BODY_SCREENSHOT` optionally saves a 390-pixel preview. Tests use isolated profiles, sample records and local servers. They do not contact AI services or use personal records. The PWA suite additionally verifies offline storage, installability and a two-tab update.

## Calculation rules

- Missing steps are `null`; an explicitly recorded zero counts in the logged-day average. Coverage is displayed as days logged out of seven.
- Activity records are daily totals. The latest saved record for a normalized source name wins; sources are not summed. A total explicitly saved through quick Steps or the Manual activity form takes precedence, including a correction to zero. Otherwise, the largest source total is used. Raw legacy records remain intact.
- Apple Health interval samples are summed within each source, exact duplicates are skipped, then the largest source total is selected per day and metric. Unrelated measurements do not create artificial zero-step days. This is an approximation, not Apple's proprietary source-priority merge: complementary sources, partially overlapping same-source intervals and samples spanning midnight can differ from Apple's daily result. Entering the daily total from the watch/phone provides an explicit correction.
- Old Apple import totals already merged by an earlier version cannot be reconstructed. Reimport the original file with the same filename to recalculate it, or save a Manual total.
- CSV/JSON activity rows continue to represent daily totals, not interval samples. A repeated source/date updates that total. GPS records without steps do not imply zero steps.
- Food days enter calorie/protein comparisons only when the user marks all food logged for the selected date. Empty days never qualify. Each nutrient also needs known values for every entry that day. Adding or deleting food resets completion. Legacy food days begin unconfirmed.
- New blank macro fields are stored as unknown, while explicit zero remains valid. Previous versions stored blank fields as zero; those historical values are preserved because their original meaning cannot be recovered.
- Weekly food bars show recorded amounts in neutral blue, including partial days. They do not judge incomplete days as under target. Reference ranges remain available in a disclosure below the progress charts.

## Real-device review

After release, verify on iPhone and Android that entering zero steps, changing Today/Yesterday, completing a food day, and reopening offline preserve the expected data. Confirm the six navigation tabs, quick-log sheet, expanded reference ranges and date controls remain usable. Automated Chrome checks cover 320/390-pixel layouts but do not replace Safari testing. AI food-photo estimates are outside this change's tested scope.
