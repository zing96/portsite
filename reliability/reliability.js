/* Hotel reliability demo. All data is simulated: a seeded renewal process,
   so the page is reproducible. No employer or client data is used. */
(function () {
  'use strict';
  var YEAR = 365, TOTAL = 730, MONTH = TOTAL / 24;
  var RENO = { property: 'Cedar Court', start: 110, end: 155 };

  var CAUSES = [
    { id: 'labor',   name: 'Labor over budget',        share: 0.27, median: 3.5, gapPilot: 1.6,  fixPilot: 0.55 },
    { id: 'guest',   name: 'Guest score drop',         share: 0.22, median: 5.0, gapPilot: 1.3,  fixPilot: 0.60 },
    { id: 'maint',   name: 'Deferred maintenance',     share: 0.20, median: 6.5, gapPilot: 1.7,  fixPilot: 0.60 },
    { id: 'revenue', name: 'Revenue below comp set',   share: 0.18, median: 4.0, gapPilot: 1.15, fixPilot: 0.80 },
    { id: 'report',  name: 'Late or missing reports',  share: 0.13, median: 2.0, gapPilot: 1.5,  fixPilot: 0.40 },
    { id: 'reno',    name: 'Renovation disruption',    share: 0,    median: 5.0, gapPilot: 1,    fixPilot: 1 }
  ];
  var CAUSE_BY_ID = {}; CAUSES.forEach(function (c) { CAUSE_BY_ID[c.id] = c; });

  var PROPS = [
    { name: 'Lakeshore Suites',    group: 'pilot',   gap: 17, fix: 1.00 },
    { name: 'Harbor Row Inn',      group: 'pilot',   gap: 21, fix: 0.90 },
    { name: 'Foundry Hotel',       group: 'pilot',   gap: 15, fix: 1.15 },
    { name: 'Summit Pointe',       group: 'pilot',   gap: 19, fix: 1.05 },
    { name: 'Ridgeline Inn',       group: 'control', gap: 18, fix: 1.00 },
    { name: 'Cedar Court',         group: 'control', gap: 20, fix: 0.95 },
    { name: 'Mill Creek Lodge',    group: 'control', gap: 16, fix: 1.10 },
    { name: 'Orchard Park Suites', group: 'control', gap: 22, fix: 0.90 }
  ];

  var COL = { before: '#aab3a9', after: '#526b5d', pilot: '#526b5d', control: '#9a7b52', ink: '#20231f', muted: '#686d65', line: '#d8d9d1', warn: '#a5523a', band: '#e8eae3' };

  /* Seeded random numbers */
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  var rnd = mulberry32(221);
  function expo(mean) { return -mean * Math.log(1 - rnd()); }
  function normal() { var u = 1 - rnd(), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function roundHalf(x) { return Math.max(0.5, Math.round(x * 2) / 2); }

  /* Alternating renewal process per property: up, fail, repair, up... */
  var EVENTS = [];
  PROPS.forEach(function (p, pi) {
    var t = 0;
    while (t < TOTAL) {
      var pilotOn = p.group === 'pilot' && t >= YEAR;
      var inReno = p.name === RENO.property && t >= RENO.start && t < RENO.end;
      var rates = CAUSES.filter(function (c) { return c.id !== 'reno'; }).map(function (c) {
        return (c.share / p.gap) / (pilotOn ? c.gapPilot : 1);
      });
      var total = rates.reduce(function (a, b) { return a + b; }, 0);
      if (inReno) total *= 3;
      t += expo(1 / total);
      if (t >= TOTAL) break;
      var cause;
      if (p.name === RENO.property && t >= RENO.start && t < RENO.end && rnd() < 0.7) {
        cause = CAUSE_BY_ID.reno;
      } else {
        var r = rnd() * rates.reduce(function (a, b) { return a + b; }, 0), acc = 0, k = 0;
        for (k = 0; k < rates.length; k++) { acc += rates[k]; if (r <= acc) break; }
        cause = CAUSES[Math.min(k, 4)];
      }
      var mult = pilotOn ? cause.fixPilot : 1;
      var dur = roundHalf(cause.median * p.fix * mult * Math.exp(0.45 * normal()));
      var ev = { prop: pi, group: p.group, cause: cause.id, start: Math.round(t * 10) / 10, dur: dur,
                 period: t >= YEAR ? 1 : 0,
                 reno: p.name === RENO.property && t >= RENO.start && t < RENO.end };
      EVENTS.push(ev);
      t += dur;
    }
  });

  /* Statistics */
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : NaN; }
  function sd(a) { if (a.length < 2) return NaN; var m = mean(a); return Math.sqrt(a.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / (a.length - 1)); }

  /* Metrics for a set of properties in a period */
  function metrics(propIdx, period, exclude) {
    var days = 0, down = 0, n = 0, durs = [], gaps = [];
    propIdx.forEach(function (pi) {
      var window = YEAR;
      var evs = EVENTS.filter(function (e) { return e.prop === pi && e.period === period; });
      if (exclude && PROPS[pi].name === RENO.property && period === 0) {
        window -= (RENO.end - RENO.start);
        evs = evs.filter(function (e) { return !e.reno && !(e.start < RENO.end && e.start + e.dur > RENO.start); });
      }
      var d = evs.reduce(function (s, e) { return s + e.dur; }, 0);
      days += window; down += d; n += evs.length;
      evs.forEach(function (e) { durs.push(e.dur); });
      var prevEnd = period * YEAR;
      evs.forEach(function (e) { gaps.push(Math.max(0, e.start - prevEnd)); prevEnd = e.start + e.dur; });
    });
    var up = days - down;
    var mtbf = n ? up / n : NaN, mttr = n ? down / n : NaN;
    var z = 1.645;
    return {
      n: n, days: days, down: down, mtbf: mtbf, mttr: mttr, avail: days ? up / days : NaN,
      mtbfLo: mtbf - z * sd(gaps) / Math.sqrt(n), mtbfHi: mtbf + z * sd(gaps) / Math.sqrt(n),
      mttrLo: mttr - z * sd(durs) / Math.sqrt(n), mttrHi: mttr + z * sd(durs) / Math.sqrt(n)
    };
  }
  var IDX = { pilot: [0, 1, 2, 3], control: [4, 5, 6, 7], all: [0, 1, 2, 3, 4, 5, 6, 7] };

  /* State */
  var S = { metric: 'mtbf', series: 'count', period: 0, exclude: true };
  var $ = function (id) { return document.getElementById(id); };
  var fmt1 = function (x) { return isFinite(x) ? x.toFixed(1) : 'n/a'; };
  var pct = function (a, b) { return (b - a) / a * 100; };
  var pctText = function (v) { return (v >= 0 ? '+' : '\u2212') + Math.abs(v).toFixed(0) + '%'; };

  /* Headline numbers */
  function renderKpis() {
    var pb = metrics(IDX.pilot, 0, S.exclude), pa = metrics(IDX.pilot, 1, S.exclude);
    var cb = metrics(IDX.control, 0, S.exclude), ca = metrics(IDX.control, 1, S.exclude);
    function card(label, a, b, unit, good, note) {
      var ch = pct(a, b);
      var cls = (good > 0 ? ch > 0 : ch < 0) ? 'up' : 'flat';
      return '<article class="kpi"><span class="mono">' + label + '</span><div class="kpi-val"><b>' + fmt1(a) + '</b><i aria-hidden="true">\u2192</i><b>' + fmt1(b) + '</b><small>' + unit + '</small></div><div class="kpi-delta ' + cls + '">' + pctText(ch) + ' <span>' + note + '</span></div></article>';
    }
    $('kpis').innerHTML =
      card('PILOT MTBF', pb.mtbf, pa.mtbf, 'days', 1, 'before to after') +
      card('PILOT MTTR', pb.mttr, pa.mttr, 'days', -1, 'before to after') +
      card('CONTROL MTBF', cb.mtbf, ca.mtbf, 'days', 1, 'no change made') +
      card('CONTROL MTTR', cb.mttr, ca.mttr, 'days', -1, 'no change made');
    var netMtbf = pct(pb.mtbf, pa.mtbf) - pct(cb.mtbf, ca.mtbf);
    var netMttr = pct(pb.mttr, pa.mttr) - pct(cb.mttr, ca.mttr);
    $('kpi-foot').textContent = 'PILOT MINUS CONTROL: MTBF ' + (netMtbf >= 0 ? '+' : '\u2212') + Math.abs(netMtbf).toFixed(0) + ' POINTS  \u00b7  MTTR ' + (netMttr >= 0 ? '+' : '\u2212') + Math.abs(netMttr).toFixed(0) + ' POINTS  \u00b7  SIMULATED, EFFECT BUILT IN';
  }

  /* SVG helpers */
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  function niceScale(v) {
    var steps = [1, 2, 2.5, 5], k = Math.pow(10, Math.floor(Math.log10(v / 5)));
    for (var e = 0; e < 3; e++) { for (var i = 0; i < steps.length; i++) { var st = steps[i] * k; if (Math.ceil(v / st) <= 6) return { step: st, max: Math.ceil(v / st) * st, n: Math.ceil(v / st) }; } k *= 10; }
  }
  function tickText(v) { return (Math.round(v * 100) / 100).toString(); }
  function niceMax(v) { var p = Math.pow(10, Math.floor(Math.log10(v))); var m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }

  /* A: grouped horizontal bars */
  function renderA() {
    var el = $('chart-a'); var W = el.clientWidth || 640; var narrow = W < 520;
    var labelW = narrow ? 104 : 168, rowH = narrow ? 50 : 44, top = 22, right = narrow ? 38 : 54;
    var H = top + PROPS.length * rowH + 28;
    var key = S.metric;
    var vals = PROPS.map(function (p, i) { return [metrics([i], 0, S.exclude)[key], metrics([i], 1, S.exclude)[key]]; });
    var sc = niceScale(Math.max.apply(null, vals.map(function (v) { return Math.max(v[0], v[1]); })) * 1.08), mx = sc.max;
    var plotW = W - labelW - right;
    var x = function (v) { return labelW + v / mx * plotW; };
    var s = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">';
    for (var i = 0; i <= sc.n; i++) {
      var tv = sc.step * i, tx = x(tv);
      s += '<line x1="' + tx + '" x2="' + tx + '" y1="' + top + '" y2="' + (H - 24) + '" stroke="' + COL.line + '" stroke-dasharray="' + (i ? '2 3' : '0') + '"/>';
      s += '<text x="' + tx + '" y="' + (H - 8) + '" text-anchor="middle" class="ax">' + (tv % 1 ? tv.toFixed(1) : tv) + '</text>';
    }
    PROPS.forEach(function (p, i) {
      var y = top + i * rowH;
      var isPilot = p.group === 'pilot';
      if (i === 4) s += '<line x1="0" x2="' + W + '" y1="' + (y - 3) + '" y2="' + (y - 3) + '" stroke="' + COL.ink + '" stroke-opacity=".35"/>';
      var nm = narrow ? p.name.replace(' Suites', '').replace(' Hotel', '').replace(' Inn', '').replace(' Lodge', '') : p.name;
      s += '<text x="0" y="' + (y + rowH / 2 - 3) + '" class="rowlab">' + esc(nm) + '</text>';
      s += '<text x="0" y="' + (y + rowH / 2 + 11) + '" class="rowtag" fill="' + (isPilot ? COL.pilot : COL.control) + '">' + (isPilot ? 'PILOT' : 'CONTROL') + (p.name === RENO.property && !S.exclude ? ' \u00b7 RENOVATION' : '') + '</text>';
      var bh = narrow ? 14 : 13;
      [0, 1].forEach(function (k) {
        var v = vals[i][k], by = y + 5 + k * (bh + 3);
        s += '<rect class="bar" x="' + labelW + '" y="' + by + '" width="' + Math.max(1, x(v) - labelW) + '" height="' + bh + '" rx="2" fill="' + (k ? COL.after : COL.before) + '" data-tip="' + esc(p.name + ' \u00b7 ' + (k ? 'Months 13 to 24' : 'Months 1 to 12') + ' \u00b7 ' + key.toUpperCase() + ' ' + fmt1(v) + ' days') + '" tabindex="0"/>';
        s += '<text x="' + (x(v) + 6) + '" y="' + (by + bh - 3) + '" class="val">' + fmt1(v) + '</text>';
      });
    });
    s += '</svg>';
    el.innerHTML = s;
    $('a-title').textContent = key === 'mtbf' ? 'Days between failures, by property (higher is better)' : 'Days to repair, by property (lower is better)';
    $('legend-a').innerHTML = '<span><i style="background:' + COL.before + '"></i>Months 1 to 12</span><span><i style="background:' + COL.after + '"></i>Months 13 to 24</span><span class="mono">INTERVENTION BEGINS AT MONTH 13 FOR PILOT PROPERTIES ONLY</span>';
  }

  /* B: monthly lines for pilot and control */
  function monthly(group, series) {
    var idx = IDX[group], out = [];
    for (var m = 0; m < 24; m++) {
      var lo = m * MONTH, hi = (m + 1) * MONTH;
      var evs = EVENTS.filter(function (e) { return idx.indexOf(e.prop) > -1 && e.start >= lo && e.start < hi && !(S.exclude && e.reno); });
      var lo3 = Math.max(0, m - 2) * MONTH, span = m - Math.max(0, m - 2) + 1;
      var w = EVENTS.filter(function (e) { return idx.indexOf(e.prop) > -1 && e.start >= lo3 && e.start < hi && !(S.exclude && e.reno); });
      if (series === 'count') { out.push(w.length / idx.length / span); }
      else { out.push(w.length ? mean(w.map(function (e) { return e.dur; })) : NaN); }
    }
    return out;
  }
  function renderB() {
    var el = $('chart-b'); var W = el.clientWidth || 640; var narrow = W < 520;
    var H = narrow ? 280 : 320, L = 38, R = 14, T = 20, B = 36;
    var pilot = monthly('pilot', S.series), control = monthly('control', S.series);
    var scb = niceScale(Math.max.apply(null, pilot.concat(control).filter(isFinite)) * 1.1), mx = scb.max;
    var x = function (m) { return L + (m + 0.5) / 24 * (W - L - R); };
    var y = function (v) { return T + (1 - v / mx) * (H - T - B); };
    var s = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">';
    for (var i = 0; i <= scb.n; i++) {
      var v = scb.step * i;
      s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + COL.line + '" stroke-dasharray="' + (i ? '2 3' : '0') + '"/>';
      s += '<text x="' + (L - 7) + '" y="' + (y(v) + 3) + '" text-anchor="end" class="ax">' + tickText(v) + '</text>';
    }
    // renovation band: Cedar Court is a control property, shown on whole-chart axis
    var rx0 = x(RENO.start / MONTH - 0.5), rx1 = x(RENO.end / MONTH - 0.5);
    if (!S.exclude) {
      s += '<rect x="' + rx0 + '" y="' + T + '" width="' + (rx1 - rx0) + '" height="' + (H - T - B) + '" fill="' + COL.band + '" opacity=".9"/>';
      s += '<text x="' + ((rx0 + rx1) / 2) + '" y="' + (T + 11) + '" text-anchor="middle" class="ax">RENO</text>';
    }
    var ix = L + 12 / 24 * (W - L - R);
    s += '<line x1="' + ix + '" x2="' + ix + '" y1="' + T + '" y2="' + (H - B) + '" stroke="' + COL.ink + '" stroke-dasharray="5 4"/>';
    s += '<text x="' + (ix + 6) + '" y="' + (T + 11) + '" class="ax" fill="' + COL.ink + '">INTERVENTION</text>';
    [3, 6, 9, 12, 15, 18, 21, 24].forEach(function (m) {
      s += '<text x="' + x(m - 1) + '" y="' + (H - 14) + '" text-anchor="middle" class="ax">M' + m + '</text>';
    });
    function path(a) {
      var d = '', pen = false;
      a.forEach(function (v, m) { if (!isFinite(v)) { pen = false; return; } d += (pen ? 'L' : 'M') + x(m).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; });
      return d;
    }
    s += '<path d="' + path(control) + '" fill="none" stroke="' + COL.control + '" stroke-width="2" stroke-linejoin="round"/>';
    s += '<path d="' + path(pilot) + '" fill="none" stroke="' + COL.pilot + '" stroke-width="2.5" stroke-linejoin="round"/>';
    s += '<line id="b-cursor" x1="0" x2="0" y1="' + T + '" y2="' + (H - B) + '" stroke="' + COL.ink + '" stroke-opacity=".5" visibility="hidden"/>';
    s += '<rect id="b-hit" x="' + L + '" y="' + T + '" width="' + (W - L - R) + '" height="' + (H - T - B) + '" fill="transparent"/>';
    s += '</svg>';
    el.innerHTML = s;
    var unit = S.series === 'count' ? 'failures per property' : 'days to repair';
    $('b-title').textContent = S.series === 'count' ? 'Failures per property per month, 3 month rolling average' : 'Days to repair, 3 month rolling average';
    $('legend-b').innerHTML = '<span><i style="background:' + COL.pilot + '"></i>Pilot (4 properties)</span><span><i style="background:' + COL.control + '"></i>Control (4 properties)</span>';
    var hit = $('b-hit'), cur = $('b-cursor');
    function move(ev) {
      var r = hit.getBoundingClientRect(); var px = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
      var m = Math.max(0, Math.min(23, Math.round(px / r.width * 24 - 0.5)));
      cur.setAttribute('x1', x(m)); cur.setAttribute('x2', x(m)); cur.setAttribute('visibility', 'visible');
      showTip('Month ' + (m + 1) + ' \u00b7 Pilot ' + fmt1(pilot[m]) + ' \u00b7 Control ' + fmt1(control[m]) + ' ' + unit, ev);
    }
    hit.addEventListener('mousemove', move); hit.addEventListener('touchstart', move, { passive: true }); hit.addEventListener('touchmove', move, { passive: true });
    hit.addEventListener('mouseleave', function () { cur.setAttribute('visibility', 'hidden'); hideTip(); });
  }

  /* C: Pareto */
  function renderC() {
    var el = $('chart-c'); var W = el.clientWidth || 640; var narrow = W < 520;
    var H = narrow ? 340 : 330, L = 34, R = narrow ? 34 : 44, T = 16, B = narrow ? 64 : 74;
    var counts = {}; CAUSES.forEach(function (c) { counts[c.id] = 0; });
    EVENTS.forEach(function (e) { if (e.period === S.period && !(S.exclude && e.reno)) counts[e.cause]++; });
    var rows = CAUSES.filter(function (c) { return counts[c.id] > 0; }).sort(function (a, b) { return counts[b.id] - counts[a.id]; });
    var total = rows.reduce(function (s, c) { return s + counts[c.id]; }, 0);
    var mx = Math.ceil(Math.max.apply(null, rows.map(function (c) { return counts[c.id]; })) * 1.12 / 4) * 4;
    var pw = W - L - R, bw = pw / rows.length;
    var y = function (v) { return T + (1 - v / mx) * (H - T - B); };
    var yc = function (p) { return T + (1 - p) * (H - T - B); };
    var s = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">';
    for (var i = 0; i <= 4; i++) {
      var v = mx / 4 * i;
      s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + COL.line + '" stroke-dasharray="' + (i ? '2 3' : '0') + '"/>';
      s += '<text x="' + (L - 7) + '" y="' + (y(v) + 3) + '" text-anchor="end" class="ax">' + Math.round(v) + '</text>';
      s += '<text x="' + (W - R + 7) + '" y="' + (yc(i / 4) + 3) + '" class="ax">' + (i * 25) + '%</text>';
    }
    s += '<text x="' + (L + 6) + '" y="' + (yc(0.8) - 5) + '" class="ax" fill="' + COL.warn + '">80%</text>';
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yc(0.8) + '" y2="' + yc(0.8) + '" stroke="' + COL.warn + '" stroke-dasharray="4 4" stroke-opacity=".7"/>';
    var cum = 0, pts = [];
    rows.forEach(function (c, i) {
      var v = counts[c.id], bx = L + i * bw + bw * 0.14, w = bw * 0.72;
      var fill = c.id === 'reno' ? COL.warn : (S.period ? COL.after : COL.before);
      s += '<rect class="bar" x="' + bx + '" y="' + y(v) + '" width="' + w + '" height="' + (H - B - y(v)) + '" rx="2" fill="' + fill + '" data-tip="' + esc(c.name + ' \u00b7 ' + v + ' failures \u00b7 ' + (v / total * 100).toFixed(0) + '% of total') + '" tabindex="0"/>';
      s += '<text x="' + (bx + w / 2) + '" y="' + (y(v) - 5) + '" text-anchor="middle" class="val">' + v + '</text>';
      cum += v; pts.push([bx + w / 2, yc(cum / total)]);
      var SHORT = { 'Labor over budget': 'Labor cost', 'Deferred maintenance': 'Deferred maint.', 'Guest score drop': 'Guest score', 'Revenue below comp set': 'Revenue gap', 'Renovation disruption': 'Renovation', 'Late or missing reports': 'Late reports' }; var words = (narrow && SHORT[c.name] ? SHORT[c.name] : c.name).split(' '), lines = [], cur = '';
      words.forEach(function (wd) { if ((cur + ' ' + wd).trim().length > (narrow ? 8 : 14)) { lines.push(cur); cur = wd; } else cur = (cur + ' ' + wd).trim(); });
      lines.push(cur);
      lines.slice(0, 4).forEach(function (ln, li) { s += '<text x="' + (bx + w / 2) + '" y="' + (H - B + 16 + li * 12) + '" text-anchor="middle" class="ax">' + esc(ln) + '</text>'; });
    });
    s += '<path d="' + pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('') + '" fill="none" stroke="' + COL.ink + '" stroke-width="1.8"/>';
    pts.forEach(function (p) { s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.2" fill="' + COL.paper + '" stroke="' + COL.ink + '" stroke-width="1.6"/>'; });
    s += '</svg>';
    el.innerHTML = s;
    var top2 = rows.slice(0, 2).map(function (c) { return c.name.toLowerCase(); });
    var share = (counts[rows[0].id] + counts[rows[1].id]) / total * 100;
    $('pareto-foot').textContent = total + ' failures across all eight properties. ' + rows[0].name + ' and ' + rows[1].name.toLowerCase() + ' account for ' + share.toFixed(0) + '% of them. The dashed line marks 80% cumulative.' + (S.exclude ? '' : (counts.reno ? ' The red bar is the renovation outlier that the exclusion switch removes.' : ''));
  }

  /* Detail table */
  function renderTable() {
    var rows = PROPS.map(function (p, i) { return { label: p.name, tag: p.group, b: metrics([i], 0, S.exclude), a: metrics([i], 1, S.exclude) }; });
    rows.push({ label: 'Pilot group', tag: 'pilot', b: metrics(IDX.pilot, 0, S.exclude), a: metrics(IDX.pilot, 1, S.exclude), sum: true });
    rows.push({ label: 'Control group', tag: 'control', b: metrics(IDX.control, 0, S.exclude), a: metrics(IDX.control, 1, S.exclude), sum: true });
    function rng(lo, hi) { return isFinite(lo) ? '<small>' + Math.max(0, lo).toFixed(1) + ' to ' + hi.toFixed(1) + '</small>' : ''; }
    var h = '<thead><tr><th scope="col">Property</th><th scope="col">Failures</th><th scope="col">MTBF before</th><th scope="col">MTBF after</th><th scope="col">MTTR before</th><th scope="col">MTTR after</th><th scope="col">In tolerance, after</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      h += '<tr class="' + (r.sum ? 'sum' : '') + '"><th scope="row">' + esc(r.label) + '<small class="' + r.tag + '">' + r.tag.toUpperCase() + '</small></th>' +
        '<td>' + r.b.n + ' / ' + r.a.n + '</td>' +
        '<td>' + fmt1(r.b.mtbf) + (r.sum ? rng(r.b.mtbfLo, r.b.mtbfHi) : '') + '</td>' +
        '<td>' + fmt1(r.a.mtbf) + (r.sum ? rng(r.a.mtbfLo, r.a.mtbfHi) : '') + '</td>' +
        '<td>' + fmt1(r.b.mttr) + (r.sum ? rng(r.b.mttrLo, r.b.mttrHi) : '') + '</td>' +
        '<td>' + fmt1(r.a.mttr) + (r.sum ? rng(r.a.mttrLo, r.a.mttrHi) : '') + '</td>' +
        '<td>' + (r.a.avail * 100).toFixed(1) + '%</td></tr>';
    });
    h += '</tbody><caption>Days. Failures shown as months 1 to 12 / months 13 to 24. Ranges on group rows are 90% intervals on the mean.</caption>';
    $('table').innerHTML = h;
  }

  /* Tooltip */
  var tip = $('tip');
  function showTip(text, ev) {
    tip.textContent = text; tip.hidden = false;
    var x = (ev.touches ? ev.touches[0].clientX : ev.clientX), y = (ev.touches ? ev.touches[0].clientY : ev.clientY);
    var w = tip.offsetWidth; var left = Math.min(window.innerWidth - w - 8, Math.max(8, x + 14));
    tip.style.left = left + 'px'; tip.style.top = (y + 18) + 'px';
  }
  function hideTip() { tip.hidden = true; }
  document.addEventListener('mouseover', function (e) { var t = e.target.closest && e.target.closest('[data-tip]'); if (t) showTip(t.getAttribute('data-tip'), e); });
  document.addEventListener('mousemove', function (e) { var t = e.target.closest && e.target.closest('[data-tip]'); if (t) showTip(t.getAttribute('data-tip'), e); });
  document.addEventListener('mouseout', function (e) { if (e.target.closest && e.target.closest('[data-tip]')) hideTip(); });
  document.addEventListener('focusin', function (e) { var t = e.target.closest && e.target.closest('[data-tip]'); if (t) { var r = t.getBoundingClientRect(); showTip(t.getAttribute('data-tip'), { clientX: r.left + 10, clientY: r.top }); } });
  document.addEventListener('focusout', hideTip);

  /* Controls */
  function setSeg(attr, value) {
    document.querySelectorAll('[data-' + attr + ']').forEach(function (b) {
      var on = b.getAttribute('data-' + attr) === String(value);
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    });
  }
  document.querySelectorAll('[data-metric]').forEach(function (b) { b.addEventListener('click', function () { S.metric = b.getAttribute('data-metric'); setSeg('metric', S.metric); renderA(); }); });
  document.querySelectorAll('[data-series]').forEach(function (b) { b.addEventListener('click', function () { S.series = b.getAttribute('data-series'); setSeg('series', S.series); renderB(); }); });
  document.querySelectorAll('[data-period]').forEach(function (b) { b.addEventListener('click', function () { S.period = +b.getAttribute('data-period'); setSeg('period', S.period); renderC(); }); });
  $('excl').addEventListener('change', function (e) { S.exclude = e.target.checked; renderAll(); });

  $('csv').addEventListener('click', function () {
    var lines = ['property,group,cause,start_day,repair_days,period,renovation_window'];
    EVENTS.forEach(function (e) { lines.push([PROPS[e.prop].name, e.group, CAUSE_BY_ID[e.cause].name, e.start, e.dur, e.period ? 'months 13-24' : 'months 1-12', e.reno].join(',')); });
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })); a.download = 'simulated-hotel-reliability-events.csv'; document.body.appendChild(a); a.click(); a.remove();
  });

  $('cause-key').innerHTML = CAUSES.filter(function (c) { return c.id !== 'reno'; }).map(function (c) { return '<li><span class="mono">FAILURE TYPE</span>' + c.name + '</li>'; }).join('');

  COL.paper = '#f4f3ef';
  function renderAll() { renderKpis(); renderA(); renderB(); renderC(); renderTable(); }
  renderAll();
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { renderA(); renderB(); renderC(); }, 120); });
})();
