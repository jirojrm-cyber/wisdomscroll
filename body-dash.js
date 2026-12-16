/* WisdomScroll Body Growth: daily dashboard and quick logging.
   Reads and writes the same data as the rest of Body Growth through window.BG (set by body-growth.html).
   Standards used for the ranges:
   - BMI: China adult standard WS/T 428-2013 (under <18.5, healthy 18.5-23.9, overweight 24-27.9, obese >=28)
   - Steps per day: Tudor-Locke & Bassett (<5,000 sedentary, 5,000-7,499 low, 7,500-9,999 active, >=10,000 very active)
   - Weight change per week: 0.5-1% of body weight for fat loss, 0.25-0.5% for muscle gain (ACSM / ISSN position stands)
   - Protein: 1.6 g/kg is the evidence-based optimum for training adults (ISSN; Morton et al. 2018), 0.8 g/kg the RDA floor
   - Training: WHO guidance of muscle-strengthening on 2+ days a week; 4+ days counted as excellent */
(function () {
  "use strict";
  var BG = window.BG;
  if (!BG) return;
  var $ = function (id) { return document.getElementById(id); };
  var n = BG.n, fmt = BG.fmt, esc = BG.esc;

  /* ---------- zones ---------- */
  var ZONE = [
    { k: "poor", label: "Poor", color: "#E57373" },
    { k: "fair", label: "Fair", color: "#FFB74D" },
    { k: "good", label: "Good", color: "#81C784" },
    { k: "best", label: "Excellent", color: "#64B5F6" }
  ];
  function level(v, cuts, levels) { for (var i = 0; i < cuts.length; i++) if (v < cuts[i]) return levels[i]; return levels[cuts.length]; }
  function nameAt(v, cuts, names) { for (var i = 0; i < cuts.length; i++) if (v < cuts[i]) return names[i]; return names[cuts.length]; }
  function badge(lv, text) { var z = ZONE[lv]; return '<span class="bd-badge" style="--z:' + z.color + '">' + esc(text || z.label) + "</span>"; }

  /* a bar split into coloured ranges, with a marker for you and one for your goal */
  function rangeBar(o) {
    var lo = o.domain[0], hi = o.domain[1], pct = function (v) { return Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100)); };
    var edges = [lo].concat(o.cuts).concat([hi]), segs = "";
    for (var i = 0; i < edges.length - 1; i++) {
      var a = pct(edges[i]), b = pct(edges[i + 1]);
      if (b > a) segs += '<i style="left:' + a + "%;width:" + (b - a) + "%;background:" + ZONE[o.levels[i]].color + '"></i>';
    }
    var you = o.you == null ? "" : '<b class="bd-you" style="left:' + pct(o.you) + '%"></b>';
    var goal = o.goal == null ? "" : '<b class="bd-goal" style="left:' + pct(o.goal) + '%"></b>';
    return '<div class="bd-bar' + (o.you == null ? " empty" : "") + '">' + segs + goal + you + "</div>";
  }
  function row(o) {
    var lv = o.you == null ? null : level(o.you, o.cuts, o.levels);
    return '<div class="bd-row"><div class="bd-row-top"><span class="bd-row-label">' + esc(o.label) + '</span><span class="bd-row-val">' + o.value +
      (lv == null ? "" : badge(lv, o.names ? nameAt(o.you, o.cuts, o.names) : null)) + "</span></div>" + rangeBar(o) +
      (o.foot ? '<div class="bd-row-foot">' + o.foot + "</div>" : "") + "</div>";
  }

  /* ---------- numbers ---------- */
  function dayKey(offset) { var d = new Date(); d.setDate(d.getDate() - offset); return BG.localDate(d); }
  function last7() { var a = []; for (var i = 6; i >= 0; i--) a.push(dayKey(i)); return a; }
  function stepsOn(d) { return BG.data.activities.filter(function (x) { return x.date === d; }).reduce(function (s, x) { return s + n(x.steps); }, 0); }
  function foodOn(d) {
    return BG.data.nutrition.filter(function (x) { return x.date === d; }).reduce(function (s, x) {
      s.kcal += n(x.calories); s.p += n(x.protein); s.count++; return s;
    }, { kcal: 0, p: 0, count: 0 });
  }
  function trainedOn(d) { return BG.data.workouts.some(function (x) { return x.date === d; }); }
  function weekDays() { // Monday to Sunday of this week
    var d = new Date(), wd = (d.getDay() + 6) % 7, out = [];
    for (var i = 0; i < 7; i++) { var x = new Date(d); x.setDate(d.getDate() - wd + i); out.push(BG.localDate(x)); }
    return out;
  }
  // weekly change as % of body weight (positive = losing), from a straight-line fit over the last 3 weeks
  function pace() {
    var since = dayKey(21), pts = BG.data.weights.filter(function (x) { return x.date >= since; }).map(function (x) {
      var p = x.date.split("-"); return [new Date(+p[0], +p[1] - 1, +p[2]).getTime() / 864e5, n(x.value)];
    });
    if (pts.length < 2) return null;
    var span = pts[pts.length - 1][0] - pts[0][0];
    pts.sort(function (a, b) { return a[0] - b[0]; });
    span = pts[pts.length - 1][0] - pts[0][0];
    if (span < 4) return null;
    var mx = 0, my = 0; pts.forEach(function (p) { mx += p[0]; my += p[1]; }); mx /= pts.length; my /= pts.length;
    var sxy = 0, sxx = 0; pts.forEach(function (p) { sxy += (p[0] - mx) * (p[1] - my); sxx += (p[0] - mx) * (p[0] - mx); });
    var kgPerWeek = sxx ? sxy / sxx * 7 : 0;
    return { kg: kgPerWeek, pct: -kgPerWeek / (my || 1) * 100 };
  }
  function goalType() { return BG.data.profile.goalType || "fat-loss"; }
  function trainGoal() { return Math.max(1, Math.min(7, n(BG.data.profile.trainGoal) || 3)); }
  function stepGoal() { return n(BG.data.profile.stepGoal) || 8000; }

  /* ---------- small drawings ---------- */
  function ring(value, goal, color, center, sub) {
    var r = 30, c = 2 * Math.PI * r, f = goal ? Math.max(0, Math.min(1, value / goal)) : 0;
    return '<div class="bd-ring"><svg viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="' + r + '" class="bd-ring-bg"/>' +
      '<circle cx="36" cy="36" r="' + r + '" class="bd-ring-fg" style="stroke:' + color + ";stroke-dasharray:" + (c * f).toFixed(1) + " " + c.toFixed(1) + '"/></svg>' +
      '<div class="bd-ring-c"><b>' + center + "</b><small>" + sub + "</small></div></div>";
  }
  function bars(values, goal, colorOf, labels, unit) {
    var W = 300, H = 110, top = 8, base = 88, max = Math.max(goal || 0, Math.max.apply(null, values)) * 1.12 || 1, bw = 26, gap = (W - 7 * bw) / 8, out = "";
    values.forEach(function (v, i) {
      var h = v ? Math.max(3, (base - top) * v / max) : 0, x = gap + i * (bw + gap);
      out += '<rect x="' + x.toFixed(1) + '" y="' + (base - h).toFixed(1) + '" width="' + bw + '" height="' + h.toFixed(1) + '" rx="5" fill="' + (v ? colorOf(v) : "transparent") + '"/>';
      if (!v) out += '<rect x="' + x.toFixed(1) + '" y="' + (base - 3) + '" width="' + bw + '" height="3" rx="1.5" fill="rgba(234,234,234,.14)"/>';
      out += '<text x="' + (x + bw / 2).toFixed(1) + '" y="104" text-anchor="middle">' + labels[i] + "</text>";
    });
    if (goal) {
      var gy = base - (base - top) * goal / max;
      out += '<line x1="0" x2="' + W + '" y1="' + gy.toFixed(1) + '" y2="' + gy.toFixed(1) + '" class="bd-goal-line"/>';
    }
    return '<svg class="bd-bars" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Last 7 days of ' + unit + '">' + out + "</svg>";
  }

  /* ---------- dashboard ---------- */
  function render() {
    var root = $("bd-dash");
    if (!root) return;
    var d = BG.data, p = d.profile, today = BG.today(), e = BG.energyEstimate(), cw = BG.currentWeight(), b = BG.bmi();
    var ws = BG.sortedWeights(), loggedToday = ws.some(function (x) { return x.date === today; });
    var weekAgo = dayKey(7), past = ws.filter(function (x) { return x.date <= weekAgo; }).pop();
    var delta = past && cw ? cw - past.value : null;
    var steps = stepsOn(today), food = foodOn(today), wk = weekDays(), trainedWeek = wk.filter(trainedOn).length;
    var down = goalType() === "fat-loss" || goalType() === "recomposition";
    var good = function (x) { return goalType() === "maintenance" ? Math.abs(x) < 0.3 : down ? x < 0 : x > 0; };
    var stepLv = level(steps, [5000, 7500, 10000], [0, 1, 2, 3]);
    var kcalPct = e && food.kcal ? food.kcal / e.target * 100 : 0;
    var kcalLv = level(kcalPct, [70, 85, 95, 105, 115, 130], [0, 1, 2, 3, 2, 1, 0]);
    var setup = !(n(p.height) && n(p.target) && n(p.age));

    var html = "";
    if (setup) {
      html += '<button class="bd-setup" type="button" data-go="profile"><b>Set your body goal</b><span>Height, age and target weight turn on the ranges below</span><em aria-hidden="true">›</em></button>';
    }
    // today: four tiles
    html += '<div class="bd-today">' +
      '<button type="button" class="bd-tile" data-ql="weight"><span class="bd-tile-h">Weight' + (loggedToday ? '<i class="bd-ok" aria-label="logged today">✓</i>' : "") + '</span>' +
        '<span class="bd-big">' + (cw ? cw.toFixed(1) : "—") + '<small> kg</small></span>' +
        '<span class="bd-sub" style="color:' + (delta == null ? "var(--muted)" : good(delta) ? ZONE[2].color : ZONE[1].color) + '">' +
        (delta == null ? (loggedToday ? "Logged today" : "Tap to weigh in") : (delta > 0 ? "+" : "") + delta.toFixed(1) + " kg vs last week") + "</span></button>" +
      '<button type="button" class="bd-tile" data-ql="steps"><span class="bd-tile-h">Steps</span>' +
        ring(steps, stepGoal(), steps >= stepGoal() ? ZONE[2].color : "#64B5F6", steps >= 1000 ? (steps / 1000).toFixed(1) + "k" : fmt(steps), "of " + fmt(stepGoal() / 1000, 1) + "k") + "</button>" +
      '<button type="button" class="bd-tile" data-ql="gym"><span class="bd-tile-h">Gym</span>' +
        '<span class="bd-big">' + trainedWeek + '<small> / ' + trainGoal() + " days</small></span>" +
        '<span class="bd-week">' + wk.map(function (x, i) {
          return '<i class="' + (trainedOn(x) ? "on" : "") + (x === today ? " today" : "") + '" title="' + x + '">' + "MTWTFSS"[i] + "</i>";
        }).join("") + "</span></button>" +
      '<button type="button" class="bd-tile" data-ql="food"><span class="bd-tile-h">Food</span>' +
        ring(food.kcal, e ? e.target : 0, e && food.kcal > e.target * 1.1 ? ZONE[1].color : "#64B5F6", fmt(food.kcal), e ? "of " + fmt(e.target) : "kcal") +
        '<span class="bd-mini"><span>Protein ' + fmt(food.p) + (e ? " / " + fmt(e.protein) : "") + ' g</span><i><b style="width:' + (e ? Math.min(100, food.p / e.protein * 100) : 0) + '%"></b></i></span></button>' +
      "</div>";

    // goal journey
    var start = n(p.start), target = n(p.target), pc = pace();
    if (start && target && cw && start !== target) {
      var prog = Math.max(0, Math.min(100, (cw - start) / (target - start) * 100)), left = Math.abs(cw - target);
      var eta = "";
      if (pc && pc.kg && ((target < cw && pc.kg < 0) || (target > cw && pc.kg > 0))) {
        var weeks = left / Math.abs(pc.kg), dt = new Date(Date.now() + weeks * 7 * 864e5);
        eta = "At this pace: " + dt.toLocaleDateString(undefined, { month: "short", year: "numeric" });
      } else if (pc) eta = "Not moving toward the goal yet";
      html += '<div class="bd-card bd-journey"><div class="bd-card-h"><h3>Goal</h3><span>' + prog.toFixed(0) + "% · " + left.toFixed(1) + " kg to go</span></div>" +
        '<div class="bd-track"><i style="width:' + prog + '%"></i></div>' +
        '<div class="bd-ends"><span>' + start.toFixed(1) + '<small> start</small></span><span class="now">' + cw.toFixed(1) + '<small> now</small></span><span>' + target.toFixed(1) + '<small> goal</small></span></div>' +
        (eta ? '<div class="bd-eta">' + esc(eta) + "</div>" : "") + "</div>";
    }

    // you vs the standard
    var days = last7(), stepVals = days.map(stepsOn), stepAvgDays = stepVals.filter(Boolean), stepAvg = stepAvgDays.length ? stepAvgDays.reduce(function (s, x) { return s + x; }, 0) / stepAvgDays.length : null;
    var foodDays = days.map(foodOn).filter(function (x) { return x.count; });
    var kcalAvg = foodDays.length ? foodDays.reduce(function (s, x) { return s + x.kcal; }, 0) / foodDays.length : null;
    var protAvg = foodDays.length ? foodDays.reduce(function (s, x) { return s + x.p; }, 0) / foodDays.length : null;
    var trained7 = days.filter(trainedOn).length;
    var rows = "";
    rows += row({ label: "BMI", value: b ? b.toFixed(1) : "—", you: b || null, goal: n(p.height) && target ? target / Math.pow(n(p.height) / 100, 2) : null,
      domain: [15, 35], cuts: [18.5, 24, 28], levels: [1, 3, 1, 0], names: ["Underweight", "Healthy", "Overweight", "Obese"] });
    if (goalType() === "muscle") {
      rows += row({ label: "Weekly change", value: pc ? (pc.kg > 0 ? "+" : "") + pc.kg.toFixed(2) + " kg/wk" : "Need 2 weigh-ins", you: pc ? -pc.pct : null,
        domain: [-0.5, 1], cuts: [0, 0.25, 0.5], levels: [0, 2, 3, 1], names: ["Losing", "Slow gain", "Ideal gain", "Too fast"] });
    } else if (goalType() === "maintenance") {
      rows += row({ label: "Weekly change", value: pc ? (pc.kg > 0 ? "+" : "") + pc.kg.toFixed(2) + " kg/wk" : "Need 2 weigh-ins", you: pc ? -pc.pct : null,
        domain: [-1, 1], cuts: [-0.5, -0.25, 0.25, 0.5], levels: [1, 2, 3, 2, 1], names: ["Dropping", "Slight drop", "Steady", "Slight gain", "Gaining"] });
    } else {
      rows += row({ label: "Weekly loss", value: pc ? (pc.kg <= 0 ? Math.abs(pc.kg).toFixed(2) + " kg/wk" : "+" + pc.kg.toFixed(2) + " kg/wk gain") : "Need 2 weigh-ins", you: pc ? pc.pct : null,
        domain: [-0.5, 1.5], cuts: [0, 0.25, 0.5, 1], levels: [0, 1, 2, 3, 1], names: ["Gaining", "Slow", "Steady", "Ideal", "Too fast"] });
    }
    rows += row({ label: "Steps · 7-day avg", value: stepAvg == null ? "No steps yet" : fmt(stepAvg), you: stepAvg, goal: stepGoal(),
      domain: [0, 14000], cuts: [5000, 7500, 10000], levels: [0, 1, 2, 3], names: ["Sedentary", "Low", "Active", "Very active"] });
    rows += row({ label: "Training · last 7 days", value: trained7 + (trained7 === 1 ? " day" : " days"), you: trained7, goal: trainGoal(),
      domain: [0, 7], cuts: [1, 2, 4], levels: [0, 1, 2, 3], names: ["None", "Low", "Good", "Excellent"] });
    if (e) {
      rows += row({ label: "Calories · daily avg", value: kcalAvg == null ? "No meals yet" : fmt(kcalAvg) + " / " + fmt(e.target), you: kcalAvg == null ? null : kcalAvg / e.target * 100, goal: 100,
        domain: [50, 150], cuts: [70, 85, 95, 105, 115, 130], levels: [0, 1, 2, 3, 2, 1, 0], names: ["Far under", "Under", "Slightly under", "On target", "Slightly over", "Over", "Far over"] });
    }
    if (cw) {
      rows += row({ label: "Protein · g per kg", value: protAvg == null ? "No meals yet" : (protAvg / cw).toFixed(1) + " g/kg", you: protAvg == null ? null : protAvg / cw, goal: e ? e.protein / cw : 1.6,
        domain: [0, 2.4], cuts: [0.8, 1.2, 1.6], levels: [0, 1, 2, 3], names: ["Low", "Fair", "Good", "Optimal"] });
    }
    html += '<details class="fitness-details bd-advanced"><summary>Health ranges <span>View comparison</span></summary><div class="bd-card"><div class="bd-card-h"><h3>You vs the standard</h3><span class="bd-legend">' +
      '<i style="--z:' + ZONE[0].color + '"></i>Poor<i style="--z:' + ZONE[1].color + '"></i>Fair<i style="--z:' + ZONE[2].color + '"></i>Good<i style="--z:' + ZONE[3].color + '"></i>Best</span></div>' +
      rows + '<div class="bd-key"><b class="bd-you"></b> You <b class="bd-goal"></b> Goal</div></div></details>';

    // last 7 days
    var labels = days.map(function (x) { var q = x.split("-"); return "SMTWTFS"[new Date(+q[0], +q[1] - 1, +q[2]).getDay()]; });
    var kcals = days.map(function (x) { return foodOn(x).kcal; });
    html += '<div class="bd-card fitness-progress"><div class="bd-card-h"><h3>Progress</h3><button type="button" class="fitness-progress-link" data-go="fitness-trends" aria-label="Open trends">View trends ›</button></div>' +
      '<div class="bd-chart-h">Steps <span>goal ' + fmt(stepGoal()) + "</span></div>" +
      bars(stepVals, stepGoal(), function (v) { return ZONE[level(v, [5000, 7500, 10000], [0, 1, 2, 3])].color; }, labels, "steps") +
      '<div class="bd-chart-h">Calories <span>' + (e ? "target " + fmt(e.target) : "set your goal for a target") + "</span></div>" +
      bars(kcals, e ? e.target : 0, function (v) { return e ? ZONE[level(v / e.target * 100, [70, 85, 95, 105, 115, 130], [0, 1, 2, 3, 2, 1, 0])].color : "#64B5F6"; }, labels, "calories") +
      "</div>";
    root.innerHTML = html;
    var trends = $("fitness-trends-panels");
    if (trends) {
      trends.replaceChildren();
      var advanced = root.querySelectorAll(".bd-advanced");
      advanced.forEach(function(node){ trends.appendChild(node); });
    }
  }

  /* ---------- quick log ---------- */
  var FOODS = [
    // name, portion, kcal, protein, carbs, fat, group
    ["Rice", "1 bowl · 150 g", 174, 3.5, 38, 0.4, "Staples"],
    ["Brown rice", "1 bowl · 150 g", 165, 3.8, 34, 1.3, "Staples"],
    ["Noodles", "1 bowl · 200 g cooked", 280, 9, 55, 2, "Staples"],
    ["Steamed bun (mantou)", "1 bun · 100 g", 223, 7, 47, 1, "Staples"],
    ["Bread", "1 slice", 80, 3, 14, 1, "Staples"],
    ["Congee", "1 bowl · 300 g", 140, 3, 30, 0.5, "Staples"],
    ["Oatmeal", "40 g dry", 150, 5, 27, 3, "Staples"],
    ["Sweet potato", "1 medium · 150 g", 130, 2.4, 30, 0.2, "Staples"],
    ["Potato", "1 medium · 170 g", 130, 3.4, 30, 0.2, "Staples"],
    ["Egg", "1 large", 72, 6.3, 0.4, 4.8, "Protein"],
    ["Chicken breast", "100 g cooked", 165, 31, 0, 3.6, "Protein"],
    ["Chicken leg, fried", "1 piece", 280, 22, 8, 18, "Protein"],
    ["Lean beef", "100 g cooked", 190, 26, 0, 9, "Protein"],
    ["Pork, lean", "100 g cooked", 200, 27, 0, 10, "Protein"],
    ["Fish fillet, steamed", "100 g", 120, 22, 0, 3, "Protein"],
    ["Shrimp", "100 g", 99, 24, 0.2, 0.3, "Protein"],
    ["Tofu", "100 g", 80, 8, 2, 4.8, "Protein"],
    ["Canned tuna", "100 g", 116, 26, 0, 1, "Protein"],
    ["Protein shake", "1 scoop · 30 g", 120, 24, 3, 1.5, "Protein"],
    ["Milk", "1 glass · 250 ml", 150, 8, 12, 8, "Protein"],
    ["Soy milk, unsweetened", "1 glass · 250 ml", 80, 7, 4, 4, "Protein"],
    ["Greek yogurt", "1 cup · 150 g", 140, 15, 6, 6, "Protein"],
    ["Beef noodle soup", "1 bowl", 550, 28, 70, 15, "Dishes"],
    ["Fried rice", "1 plate · 300 g", 520, 14, 70, 20, "Dishes"],
    ["Dumplings", "10 pieces", 480, 22, 55, 18, "Dishes"],
    ["Tomato & egg stir-fry", "1 plate · 200 g", 220, 12, 8, 15, "Dishes"],
    ["Kung pao chicken", "1 plate · 200 g", 400, 25, 15, 26, "Dishes"],
    ["Mapo tofu", "1 plate · 200 g", 260, 14, 10, 18, "Dishes"],
    ["Stir-fried vegetables", "1 plate · 200 g", 150, 4, 10, 10, "Dishes"],
    ["Braised pork belly", "100 g", 450, 10, 6, 42, "Dishes"],
    ["Hot pot", "1 meal", 900, 45, 60, 50, "Dishes"],
    ["Burger", "1 burger", 500, 25, 40, 25, "Dishes"],
    ["Pizza", "1 slice", 285, 12, 36, 10, "Dishes"],
    ["Salad, no dressing", "1 bowl", 50, 2, 8, 0.5, "Fruit & veg"],
    ["Banana", "1 medium", 105, 1.3, 27, 0.4, "Fruit & veg"],
    ["Apple", "1 medium", 95, 0.5, 25, 0.3, "Fruit & veg"],
    ["Orange", "1 medium", 62, 1.2, 15, 0.2, "Fruit & veg"],
    ["Bubble tea", "1 cup · 500 ml", 350, 2, 60, 10, "Drinks & snacks"],
    ["Latte", "1 cup · 350 ml", 190, 10, 15, 10, "Drinks & snacks"],
    ["Black coffee / tea", "1 cup", 5, 0.3, 1, 0, "Drinks & snacks"],
    ["Cola", "1 can · 330 ml", 140, 0, 35, 0, "Drinks & snacks"],
    ["Beer", "1 can · 330 ml", 145, 1.5, 11, 0, "Drinks & snacks"],
    ["Peanuts", "1 handful · 30 g", 170, 7, 5, 14, "Drinks & snacks"],
    ["Chocolate", "1 bar · 45 g", 240, 3, 26, 13, "Drinks & snacks"],
    ["Potato chips", "1 small bag · 30 g", 160, 2, 15, 10, "Drinks & snacks"]
  ];
  var GROUPS = ["Recent", "Staples", "Protein", "Dishes", "Fruit & veg", "Drinks & snacks"];
  var RECENT_KEY = "wisdomscroll.bodyGrowth.recentFoods";
  var ql = { tray: [], group: "Staples", q: "", meal: null, mode: "list" };

  function sheet() { return $("ql"); }
  function open(kind) {
    var s = sheet();
    s.hidden = false;
    document.documentElement.classList.add("ql-open");
    requestAnimationFrame(function () { s.classList.add("show"); });
    panel(kind || "menu");
  }
  function close() {
    var s = sheet();
    s.classList.remove("show");
    document.documentElement.classList.remove("ql-open");
    setTimeout(function () { s.hidden = true; }, 250);
  }
  function title(t, back) { $("ql-title").textContent = t; $("ql-back").hidden = !back; }
  function chips(name, items, value) {
    return '<div class="ql-chips" data-chips="' + name + '">' + items.map(function (x) {
      var v = Array.isArray(x) ? x[0] : x, l = Array.isArray(x) ? x[1] : x;
      return '<button type="button" class="ql-chip' + (String(v) === String(value) ? " on" : "") + '" data-v="' + esc(v) + '">' + esc(l) + "</button>";
    }).join("") + "</div>";
  }
  function picked(name) { var b = document.querySelector('[data-chips="' + name + '"] .on'); return b ? b.getAttribute("data-v") : ""; }
  function mealNow() { var h = new Date().getHours(); return h < 10 ? "Breakfast" : h < 15 ? "Lunch" : h < 21 ? "Dinner" : "Snack"; }
  function saved(msg) { BG.persist(); BG.render(); BG.toast(msg); close(); }

  function panel(kind) {
    var body = $("ql-body"), today = BG.today();
    if (kind === "menu") {
      title("Log today", false);
      body.innerHTML = '<div class="ql-menu">' +
        [["weight", "Weight", "Weigh in"], ["gym", "Gym", "Log a session"], ["steps", "Steps", "From your watch"], ["food", "Food", "List or photo"]].map(function (x) {
          return '<button type="button" class="ql-menu-btn" data-ql="' + x[0] + '"><span class="ql-ico ' + x[0] + '"></span><b>' + x[1] + "</b><small>" + x[2] + "</small></button>";
        }).join("") + "</div>";
      return;
    }
    if (kind === "weight") {
      title("Weight", true);
      var last = BG.sortedWeights(), w = last.length ? n(last[last.length - 1].value) : (n(BG.data.profile.start) || 70);
      body.innerHTML = '<div class="ql-stepper"><button type="button" class="ql-step" data-step="-0.1" aria-label="Minus 0.1 kg">−</button>' +
        '<label class="ql-num"><input id="ql-weight" type="number" inputmode="decimal" step="0.1" min="25" max="400" value="' + w.toFixed(1) + '" aria-label="Weight in kg"><span>kg</span></label>' +
        '<button type="button" class="ql-step" data-step="0.1" aria-label="Plus 0.1 kg">+</button></div>' +
        chips("wday", [["0", "Today"], ["1", "Yesterday"]], "0") +
        '<button type="button" class="ql-save" id="ql-save-weight">Save weight</button>';
      return;
    }
    if (kind === "gym") {
      title("Gym", true);
      body.innerHTML = '<div class="ql-label">What did you train?</div>' +
        chips("gwhat", ["Full body", "Push", "Pull", "Legs", "Upper", "Run", "Cardio", "Sport"], "Full body") +
        '<div class="ql-label">How long?</div>' + chips("gmin", [["20", "20 min"], ["30", "30 min"], ["45", "45 min"], ["60", "1 h"], ["90", "1.5 h"]], "45") +
        '<div class="ql-label">When?</div>' + chips("gday", [["0", "Today"], ["1", "Yesterday"]], "0") +
        '<button type="button" class="ql-save" id="ql-save-gym">Save session</button>';
      return;
    }
    if (kind === "steps") {
      title("Steps", true);
      var cur = BG.data.activities.filter(function (x) { return x.date === today && x.source === "Manual"; }).reduce(function (s, x) { return s + n(x.steps); }, 0);
      body.innerHTML = '<p class="ql-hint">Type today\'s total from your watch or phone.</p>' +
        '<label class="ql-num wide"><input id="ql-steps" type="number" inputmode="numeric" min="0" max="100000" step="1" placeholder="0" value="' + (cur || "") + '" aria-label="Steps today"><span>steps</span></label>' +
        chips("sday", [["0", "Today"], ["1", "Yesterday"]], "0") +
        '<button type="button" class="ql-save" id="ql-save-steps">Save steps</button>';
      setTimeout(function () { var i = $("ql-steps"); if (i) i.focus(); }, 300);
      return;
    }
    if (kind === "food") {
      title("Food", true);
      ql.tray = []; ql.meal = mealNow(); ql.q = "";
      body.innerHTML = chips("fmode", [["list", "Food list"], ["photo", "Photo · AI"]], ql.mode) +
        '<div id="ql-food-area"></div><div class="ql-tray" id="ql-tray"></div>';
      foodArea(); tray();
    }
  }

  function recentFoods() { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]") || []; } catch (e) { return []; } }
  function foodArea() {
    var area = $("ql-food-area");
    if (!area) return;
    if (ql.mode === "photo") { photoArea(area); return; }
    var rec = recentFoods();
    if (ql.group === "Recent" && !rec.length) ql.group = "Staples";
    var q = ql.q.trim().toLowerCase();
    var list = q ? FOODS.filter(function (f) { return f[0].toLowerCase().indexOf(q) >= 0; })
      : ql.group === "Recent" ? rec.map(function (r) { return FOODS.filter(function (f) { return f[0] === r; })[0] || null; }).filter(Boolean)
      : FOODS.filter(function (f) { return f[6] === ql.group; });
    area.innerHTML = '<input class="ql-search" id="ql-search" type="search" placeholder="Search foods" value="' + esc(ql.q) + '" aria-label="Search foods">' +
      (q ? "" : chips("fgroup", GROUPS.filter(function (g) { return g !== "Recent" || rec.length; }), ql.group)) +
      '<div class="ql-foods">' + (list.length ? list.map(function (f) {
        return '<button type="button" class="ql-food" data-food="' + esc(f[0]) + '"><span><b>' + esc(f[0]) + "</b><small>" + esc(f[1]) + "</small></span><em>" + f[2] + ' kcal</em><i aria-hidden="true">+</i></button>';
      }).join("") : '<div class="ql-empty">No match. Try the Photo · AI tab, or add it in the Nutrition tab.</div>') + "</div>";
  }
  function addFood(f, mult) {
    var same = ql.tray.filter(function (t) { return t.name === f.name && !t.ai; })[0];
    if (same && !f.ai) same.mult += 1; else ql.tray.push({ name: f.name, portion: f.portion, kcal: f.kcal, p: f.p, c: f.c, fat: f.fat, mult: mult || 1, ai: !!f.ai });
    tray();
  }
  function tray() {
    var el = $("ql-tray");
    if (!el) return;
    if (!ql.tray.length) { el.innerHTML = '<div class="ql-tray-empty">Tap foods to add them to this meal</div>'; return; }
    var tot = ql.tray.reduce(function (s, t) { s.k += t.kcal * t.mult; s.p += t.p * t.mult; return s; }, { k: 0, p: 0 });
    el.innerHTML = '<div class="ql-tray-items">' + ql.tray.map(function (t, i) {
      return '<div class="ql-item"><span><b>' + esc(t.name) + "</b><small>" + esc(t.portion) + " · " + fmt(t.kcal * t.mult) + " kcal</small></span>" +
        '<span class="ql-qty"><button type="button" data-q="' + i + '" data-d="-0.5" aria-label="Less">−</button><em>' + (t.mult % 1 ? t.mult.toFixed(1) : t.mult) + '×</em><button type="button" data-q="' + i + '" data-d="0.5" aria-label="More">+</button></span></div>';
    }).join("") + "</div>" +
      chips("fmeal", ["Breakfast", "Lunch", "Dinner", "Snack"], ql.meal) +
      '<button type="button" class="ql-save" id="ql-save-food">Save · ' + fmt(tot.k) + " kcal · " + fmt(tot.p) + " g protein</button>";
  }

  /* photo estimate with the listener's own Gemini key; the photo goes only to Google and is not kept */
  function geminiKey() { try { return localStorage.getItem("wisdomscroll.key.gemini") || ""; } catch (e) { return ""; } }
  function geminiModels() {
    var m = [];
    try { var s = JSON.parse(localStorage.getItem("wisdomscroll.v1") || "{}"); if (s.settings && s.settings.models && s.settings.models.gemini) m.push(s.settings.models.gemini); } catch (e) {}
    ["gemini-3.8-flash", "gemini-3.5-flash-lite"].forEach(function (x) { if (m.indexOf(x) < 0) m.push(x); });
    return m;
  }
  function photoArea(area) {
    if (!geminiKey()) {
      area.innerHTML = '<div class="ql-photo-empty"><b>Add a Gemini key to use photos</b><span>The same free key the Reading app uses.</span><a class="ql-link" href="./reading.html?open=ai">Add key</a></div>';
      return;
    }
    area.innerHTML = '<label class="ql-photo" for="ql-photo-in"><input id="ql-photo-in" type="file" accept="image/*" capture="environment"><span class="ql-cam" aria-hidden="true"></span><b>Take or choose a photo</b><small>Gemini estimates each food. Check the numbers before saving.</small></label><div id="ql-photo-status" class="ql-hint" aria-live="polite"></div>';
  }
  function shrink(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var max = 1024, sc = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement("canvas");
        c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc);
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c.toDataURL("image/jpeg", 0.82).split(",")[1]);
      };
      im.onerror = function () { URL.revokeObjectURL(url); rej(new Error("That image could not be read")); };
      im.src = url;
    });
  }
  function estimate(b64) {
    var prompt = "Identify every food and drink in this photo and estimate the portion actually shown. " +
      "Use typical Chinese and Asian portion sizes where they fit. Return only JSON: " +
      '{"items":[{"name":"short English name","portion":"e.g. 1 bowl, about 200 g","calories":0,"protein":0,"carbs":0,"fat":0}]} ' +
      "with calories in kcal and protein, carbs and fat in grams for that portion. If there is no food, return {\"items\":[]}.";
    var body = { contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: "image/jpeg", data: b64 } }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.2 } };
    var models = geminiModels();
    function tryAt(i) {
      return fetch("https://generativelanguage.googleapis.com/v1beta/models/" + models[i] + ":generateContent", {
        method: "POST", headers: { "x-goog-api-key": geminiKey(), "content-type": "application/json" }, body: JSON.stringify(body)
      }).then(function (r) {
        if (r.status === 404 && i + 1 < models.length) return tryAt(i + 1);
        return r.json().then(function (d) {
          if (!r.ok) throw new Error(r.status === 429 ? "Gemini's limit is reached for now. Try again later." : r.status === 400 || r.status === 403 ? "Gemini refused the request. Check your key." : "Gemini could not read the photo.");
          var t = (((d.candidates || [])[0] || {}).content || {}).parts || [];
          var text = t.map(function (x) { return x.text || ""; }).join("");
          var j = JSON.parse(text.replace(/^```(json)?|```$/g, "").trim());
          return (j.items || []).filter(function (x) { return x && x.name; });
        });
      });
    }
    return tryAt(0);
  }

  /* ---------- events ---------- */
  document.addEventListener("click", function (e) {
    var t = e.target;
    var go = t.closest("[data-ql]");
    if (go) { e.preventDefault(); if (sheet().hidden) open(go.getAttribute("data-ql")); else panel(go.getAttribute("data-ql")); return; }
    if (t.closest("#bd-fab")) { open("menu"); return; }
    var setupBtn = t.closest("#bd-dash [data-go]");
    if (setupBtn) { BG.show(setupBtn.getAttribute("data-go")); return; }
    if (t.closest("#ql-close") || t.classList.contains("ql-backdrop")) { close(); return; }
    if (t.closest("#ql-back")) { panel("menu"); return; }
    var chip = t.closest(".ql-chip");
    if (chip) {
      var box = chip.parentNode, name = box.getAttribute("data-chips");
      box.querySelectorAll(".ql-chip").forEach(function (c) { c.classList.toggle("on", c === chip); });
      var v = chip.getAttribute("data-v");
      if (name === "fmode") { ql.mode = v; foodArea(); }
      if (name === "fgroup") { ql.group = v; foodArea(); }
      if (name === "fmeal") ql.meal = v;
      return;
    }
    var step = t.closest("[data-step]");
    if (step) { var i = $("ql-weight"); i.value = Math.max(25, n(i.value) + n(step.getAttribute("data-step"))).toFixed(1); return; }
    var food = t.closest("[data-food]");
    if (food) {
      var f = FOODS.filter(function (x) { return x[0] === food.getAttribute("data-food"); })[0];
      if (f) { addFood({ name: f[0], portion: f[1], kcal: f[2], p: f[3], c: f[4], fat: f[5] }); food.classList.add("added"); setTimeout(function () { food.classList.remove("added"); }, 500); }
      return;
    }
    var q = t.closest("[data-q]");
    if (q) {
      var it = ql.tray[+q.getAttribute("data-q")];
      it.mult = Math.round((it.mult + n(q.getAttribute("data-d"))) * 2) / 2;
      if (it.mult <= 0) ql.tray.splice(+q.getAttribute("data-q"), 1);
      tray(); return;
    }
    var today = BG.today(), dayOf = function (name) { return dayKey(+picked(name) || 0); };
    if (t.closest("#ql-save-weight")) {
      var v = n($("ql-weight").value), date = dayOf("wday");
      if (v < 25 || v > 400) { BG.toast("Enter a weight between 25 and 400 kg."); return; }
      var ex = BG.data.weights.filter(function (x) { return x.date === date; })[0];
      if (ex) ex.value = v; else BG.data.weights.push({ id: BG.uid(), date: date, value: v, waist: "", note: "" });
      BG.data.weights.sort(function (a, b) { return a.date.localeCompare(b.date); });
      saved("Weight saved · " + v.toFixed(1) + " kg"); return;
    }
    if (t.closest("#ql-save-gym")) {
      var what = picked("gwhat") || "Workout", mins = n(picked("gmin")) || 45;
      var type = what === "Run" ? "walking" : what === "Cardio" ? "cardio" : what === "Sport" ? "sport" : "strength";
      BG.data.workouts.push({ id: BG.uid(), date: dayOf("gday"), exercise: what, type: type, muscle: what, sets: 0, reps: "", weight: 0, duration: mins, calories: 0, note: "Quick log" });
      saved("Session saved · " + what + ", " + mins + " min"); return;
    }
    if (t.closest("#ql-save-steps")) {
      var s = Math.round(n($("ql-steps").value)), sd = dayOf("sday");
      if (s < 0 || s > 100000) { BG.toast("Enter a step count up to 100,000."); return; }
      var old = BG.data.activities.filter(function (x) { return x.date === sd && x.source === "Manual"; })[0];
      if (old) old.steps = s; else BG.data.activities.push({ id: BG.uid(), date: sd, source: "Manual", steps: s, distance: 0, calories: 0 });
      saved("Steps saved · " + fmt(s)); return;
    }
    if (t.closest("#ql-save-food")) {
      var meal = ql.meal || mealNow(), now = Date.now(), rec = recentFoods();
      ql.tray.forEach(function (x, k) {
        var m = x.mult;
        BG.data.nutrition.push({ id: BG.uid(), date: today, meal: meal, food: x.name + (m !== 1 ? " ×" + m : ""), calories: Math.round(x.kcal * m), protein: Math.round(x.p * m * 10) / 10, carbs: Math.round(x.c * m * 10) / 10, fat: Math.round(x.fat * m * 10) / 10, created: now + k });
        if (!x.ai) { rec = rec.filter(function (r) { return r !== x.name; }); rec.unshift(x.name); }
      });
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(rec.slice(0, 12))); } catch (e2) {}
      var kc = ql.tray.reduce(function (z, x) { return z + x.kcal * x.mult; }, 0);
      saved(meal + " saved · " + fmt(kc) + " kcal"); return;
    }
  });
  document.addEventListener("input", function (e) {
    if (e.target.id === "ql-search") {
      ql.q = e.target.value;
      var pos = e.target.selectionStart;
      foodArea();
      var s = $("ql-search"); s.focus(); try { s.setSelectionRange(pos, pos); } catch (x) {}
    }
  });
  document.addEventListener("change", function (e) {
    if (e.target.id !== "ql-photo-in" || !e.target.files || !e.target.files[0]) return;
    var st = $("ql-photo-status"), file = e.target.files[0];
    st.innerHTML = '<span class="ql-spin"></span> Looking at your food…';
    shrink(file).then(estimate).then(function (items) {
      if (!items.length) { st.textContent = "No food found in that photo. Try another angle."; return; }
      items.forEach(function (x) { addFood({ name: String(x.name).slice(0, 60), portion: String(x.portion || "as shown").slice(0, 40), kcal: Math.round(n(x.calories)), p: n(x.protein), c: n(x.carbs), fat: n(x.fat), ai: true }); });
      st.textContent = items.length + (items.length === 1 ? " food" : " foods") + " added below. Adjust the amounts if needed.";
    }).catch(function (err) {
      st.textContent = err && /fetch|network/i.test(err.message) ? "Could not reach Gemini. Check your connection." : (err && err.message) || "Gemini could not read the photo.";
    });
    e.target.value = "";
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !sheet().hidden) close(); });

  window.BGDash = { render: render, open: open };
  render();
})();
