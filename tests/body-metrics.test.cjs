const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../body-metrics.js');
const date = '2026-12-06', yesterday = '2026-12-05';

test('zero steps count in logged-day averages; missing and distance-only days do not', () => {
  const data = { activities: [{ date, steps: 0 }, { date: yesterday, steps: 8000 }, { date: '2026-12-04', steps: null, distance: 5 }], nutrition: [] };
  const result = M.week(data, ['2026-12-03', '2026-12-04', yesterday, date]);
  assert.deepEqual(result.steps, [null, null, 8000, 0]);
  assert.equal(result.stepDays, 2);
  assert.equal(result.stepAverage, 4000);
  assert.equal(M.activity([], date).steps, null);
});

test('overlapping phone, watch and legacy manual totals are not added', () => {
  const records = [{ date, source: 'Phone', steps: 7000 }, { date, source: 'Watch', steps: 8500 }, { date, source: 'Manual', steps: 8500 }];
  assert.equal(M.activity(records, date).steps, 8500);
  records.push({ date, source: 'Phone', steps: 7100 });
  assert.equal(M.activity(records, date).steps, 8500);
});

test('explicit manual daily total can correct imports downward, including to zero', () => {
  const data = { activities: [{ id: 'a', date, source: 'Watch', steps: 9000 }, { id: 'b', date, source: 'Manual', steps: 8000, distance: 6 }] };
  M.upsertActivity(data, { date, source: 'Manual', steps: 0, stepTotal: true }, () => 'new');
  assert.equal(M.activity(data.activities, date).steps, 0);
  assert.equal(data.activities[1].distance, 6, 'quick step correction preserves other metrics');
  assert.equal(data.activities.length, 2);
  data.activities.pop();
  assert.equal(M.activity(data.activities, date).steps, 9000);
});

test('legacy duplicate same-source records use the most recent saved total', () => {
  const data = { activities: [{ date, source: 'manual', steps: 12000 }, { date, source: 'Manual', steps: 10000 }] };
  M.upsertActivity(data, { date, source: 'Manual', steps: 6000, stepTotal: true }, () => 'new');
  assert.equal(M.activity(data.activities, date).steps, 6000);
  assert.equal(data.activities.length, 2, 'existing records are retained');
});

test('nutrition comparisons require an explicitly completed day and known nutrient values', () => {
  const data = { activities: [], nutrition: [
    { date, calories: 500, protein: 20 },
    { date: yesterday, calories: 2000, protein: null },
    { date: '2026-12-04', calories: 1800, protein: 100 }
  ], foodComplete: { [yesterday]: true, '2026-12-04': true, '2026-12-03': true } };
  const result = M.week(data, ['2026-12-03', '2026-12-04', yesterday, date]);
  assert.equal(result.calorieAverage, 1900);
  assert.equal(result.calorieDays, 2);
  assert.equal(result.proteinAverage, 100);
  assert.equal(result.proteinDays, 1);
  delete data.foodComplete;
  assert.equal(M.week(data, [date, yesterday]).calorieAverage, null, 'legacy food logs are not assumed complete');
});

test('blank or invalid nutrients stay unknown while explicit zero is valid', () => {
  for (const value of [null, undefined, '', ' ', -1, Infinity, 'bad', false]) assert.equal(M.number(value), null);
  assert.equal(M.number('0'), 0);
  const foods = [{ date, calories: 0, protein: 0 }, { date, calories: 500, protein: '' }];
  assert.equal(M.food(foods, date).calories, 500);
  assert.equal(M.food(foods, date).known.protein, false);
});

test('Apple samples sum within sources, ignore exact duplicates, and avoid phone/watch overlap', () => {
  const sample = { type: 'HKQuantityTypeIdentifierStepCount', start: date + ' 09:00:00 +0800', end: date + ' 10:00:00 +0800', source: 'Watch', value: '3000', unit: 'count' };
  const records = [sample, { ...sample }, { ...sample, start: date + ' 10:00:00 +0800', end: date + ' 11:00:00 +0800', value: '2000' }, { ...sample, source: 'Phone', value: '4500' }, { ...sample, type: 'HKQuantityTypeIdentifierHeartRate', value: '80' }];
  assert.deepEqual(M.appleDaily(records), [{ date, steps: 5000, distance: null, calories: null }]);
});

test('Apple unrelated measurements do not invent zero-step days; distance units convert', () => {
  const sample = { start: date + ' 09:00:00 +0800', end: date + ' 10:00:00 +0800', source: 'Watch', value: '1000', unit: 'm' };
  assert.deepEqual(M.appleDaily([{ ...sample, type: 'HKQuantityTypeIdentifierHeartRate' }]), []);
  assert.deepEqual(M.appleDaily([{ ...sample, type: 'HKQuantityTypeIdentifierDistanceWalkingRunning' }]), [{ date, steps: null, distance: 1, calories: null }]);
});
