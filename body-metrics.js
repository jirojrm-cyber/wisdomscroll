/* Shared Body Growth calculations. Missing values stay distinct from a logged zero. */
(function (root) {
  "use strict";
  function number(value) {
    if (value == null || typeof value === "boolean" || String(value).trim() === "") return null;
    var result = Number(value);
    return Number.isFinite(result) && result >= 0 ? result : null;
  }
  function activity(records, date) {
    var sources = Object.create(null), override = null;
    records.forEach(function (record) {
      if (record.date !== date) return;
      // Each activity entry is a daily source total, not an additional walk.
      sources[String(record.source || "Manual").trim().toLowerCase()] = record;
    });
    var totals = Object.keys(sources).map(function (key) {
      var value = number(sources[key].steps);
      if (sources[key].stepTotal === true && value != null) override = value;
      return value;
    }).filter(function (value) { return value != null; });
    return {
      steps: override != null ? override : totals.length ? Math.max.apply(null, totals) : null,
      sources: totals.length,
      manualTotal: override != null
    };
  }
  function food(records, date) {
    var result = { count: 0, calories: 0, protein: 0, carbs: 0, fat: 0, known: {} };
    var fields = ["calories", "protein", "carbs", "fat"];
    fields.forEach(function (key) { result.known[key] = true; });
    records.forEach(function (record) {
      if (record.date !== date) return;
      result.count++;
      fields.forEach(function (key) {
        var value = number(record[key]);
        if (value == null) result.known[key] = false;
        else result[key] += value;
      });
    });
    return result;
  }
  function average(values) {
    var known = values.filter(function (value) { return value != null; });
    return known.length ? known.reduce(function (sum, value) { return sum + value; }, 0) / known.length : null;
  }
  function week(data, dates) {
    var steps = dates.map(function (date) { return activity(data.activities, date).steps; });
    var foods = dates.map(function (date) { return food(data.nutrition, date); });
    function completed(key) {
      return foods.filter(function (entry, index) {
        return entry.count > 0 && entry.known[key] && (data.foodComplete || {})[dates[index]] === true;
      }).map(function (entry) { return entry[key]; });
    }
    var calories = completed("calories"), protein = completed("protein");
    return { steps: steps, stepDays: steps.filter(function (x) { return x != null; }).length,
      stepAverage: average(steps), foods: foods, calorieDays: calories.length,
      calorieAverage: average(calories), proteinDays: protein.length, proteinAverage: average(protein) };
  }
  function upsertActivity(data, record, uid) {
    var key = String(record.source || "Manual").trim().toLowerCase();
    var matches = data.activities.filter(function (item) {
      return item.date === record.date && String(item.source || "Manual").trim().toLowerCase() === key;
    });
    var old = matches[matches.length - 1];
    if (old) Object.assign(old, record);
    else data.activities.push(Object.assign({ id: uid(), steps: null, distance: 0, calories: 0 }, record));
  }
  // Apple exports contain interval samples from several devices. Sum a device's
  // samples once, then take the largest daily source total to avoid watch/phone overlap.
  function appleDaily(records) {
    var days = Object.create(null), seen = new Set();
    records.forEach(function (record) {
      var field = { HKQuantityTypeIdentifierStepCount: "steps", HKQuantityTypeIdentifierDistanceWalkingRunning: "distance", HKQuantityTypeIdentifierActiveEnergyBurned: "calories" }[record.type];
      var value = number(record.value), date = String(record.start || "").slice(0, 10);
      if (!field || value == null || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      var source = record.source || "Apple Health";
      var key = JSON.stringify([source, record.type, record.start, record.end, value, record.unit]);
      if (seen.has(key)) return;
      seen.add(key);
      var day = days[date] || (days[date] = Object.create(null));
      var totals = day[source] || (day[source] = { steps: null, distance: null, calories: null });
      var unit = String(record.unit || "").toLowerCase();
      if (field === "distance") value *= unit === "mi" ? 1.60934 : unit === "m" ? 0.001 : 1;
      if (field === "calories" && unit === "kj") value *= 0.239006;
      totals[field] = (totals[field] || 0) + value;
    });
    return Object.keys(days).map(function (date) {
      var result = { date: date };
      ["steps", "distance", "calories"].forEach(function (field) {
        var values = Object.keys(days[date]).map(function (source) { return days[date][source][field]; }).filter(function (value) { return value != null; });
        result[field] = values.length ? Math.max.apply(null, values) : null;
      });
      return result;
    });
  }
  var api = { number: number, activity: activity, food: food, average: average, week: week, upsertActivity: upsertActivity, appleDaily: appleDaily };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BGMetrics = api;
})(typeof window === "undefined" ? globalThis : window);
