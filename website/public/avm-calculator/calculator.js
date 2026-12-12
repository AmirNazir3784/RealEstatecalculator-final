(function () {
  'use strict';
  var form = document.getElementById('avm-form');
  if (!form) return;
  function el(id) { return document.getElementById(id); }
  function raw(id) { var e = el(id); return e ? parseFloat(e.value) : NaN; }
  function num(id) { var n = raw(id); return isNaN(n) ? 0 : n; }
  function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }
  function set(id, text) { var e = el(id); if (e) e.textContent = text; }
  function usd(v) { return (v < 0 ? '−$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US'); }
  function ppsfText(v) { return '$' + v.toFixed(2) + '/sq ft'; }
  function seg(id, part, total) {
    var e = el(id);
    if (e && e.style) e.style.width = (total > 0 ? clamp(part, 0, total) / total * 100 : 0) + '%';
  }
  var MAX_COMPS = 6;
  var BAND_PCT = 7.22; // illustrative range shown either side of the estimate
  function compVisible(i) {
    var row = el('comp-row-' + i);
    return !row || !row.hidden;
  }
  function compute() {
    var subject = raw('subject-sqft');
    var adjustmentPct = clamp(num('condition-adj-pct'), -100, 100);
    var comps = [];
    for (var i = 1; i <= MAX_COMPS; i++) {
      var price = Math.max(num('comp' + i + '-price'), 0);
      var sqft = Math.max(num('comp' + i + '-sqft'), 0);
      var ppsf = price > 0 && sqft > 0 ? price / sqft : 0;
      comps.push({ price: price, sqft: sqft, ppsf: ppsf, visible: compVisible(i) });
    }
    var validComps = comps.filter(function (c) { return c.visible && c.ppsf > 0; });
    var avg = validComps.length
      ? validComps.reduce(function (s, c) { return s + c.ppsf; }, 0) / validComps.length : 0;
    var valid = !isNaN(subject) && subject > 0 && avg > 0;
    subject = valid ? subject : 0;
    var estimate = avg * subject * (1 + adjustmentPct / 100);
    return {
      valid: valid, subject: subject, adjustmentPct: adjustmentPct, comps: comps,
      validCount: validComps.length, avg: avg, estimate: estimate,
      low: estimate * (1 - BAND_PCT / 100), high: estimate * (1 + BAND_PCT / 100)
    };
  }
  function run() {
    var r = compute();
    r.comps.forEach(function (c, idx) {
      var n = idx + 1;
      set('comp' + n + '-ppsf', c.ppsf > 0 ? '$' + c.ppsf.toFixed(2) + ' /sq ft' : '— /sq ft');
      var wrap = el('row-comp' + n + '-wrap');
      if (wrap) wrap.hidden = !(c.visible && c.ppsf > 0);
      set('row-comp' + n, c.ppsf > 0 ? ppsfText(c.ppsf) : '—');
    });
    var addBtn = el('add-comp');
    if (addBtn) {
      var visibleCount = r.comps.filter(function (c) { return c.visible; }).length;
      addBtn.disabled = visibleCount >= MAX_COMPS;
    }
    if (!r.valid) {
      set('avm-value', '—');
      set('sticky-value', '—');
      set('avm-verdict', 'Add your living area and at least one comparable sale');
      set('avm-sub', 'The estimate appears as soon as one comp has a sold price and living area.');
      ['row-average', 'row-estimate', 'tile-avg-ppsf', 'tile-low', 'tile-high', 'tile-comps']
        .forEach(function (id) { set(id, '—'); });
      seg('seg-1', 0, 0); seg('seg-2', 0, 0); seg('seg-3', 0, 0);
      set('validation-note', 'Enter your living area and at least one comparable sale to see your estimate.');
      return;
    }
    set('validation-note', '');
    set('avm-value', usd(r.estimate));
    set('sticky-value', usd(r.estimate));
    set('avm-verdict', 'Average ' + ppsfText(r.avg) + ' from ' + r.validCount +
      (r.validCount === 1 ? ' comparable sale' : ' comparable sales'));
    set('avm-sub', r.subject.toLocaleString('en-US') + ' sq ft × ' + ppsfText(r.avg) + ' average' +
      (r.adjustmentPct !== 0
        ? ', adjusted ' + (r.adjustmentPct > 0 ? '+' : '') + r.adjustmentPct + '% for condition'
        : '') +
      ', with an illustrative ±' + BAND_PCT + '% band.');
    set('row-average', ppsfText(r.avg));
    set('row-estimate', usd(r.estimate));
    // Bar: low end, then the band up to the estimate, then the band above it.
    seg('seg-1', r.low, r.high);
    seg('seg-2', r.estimate - r.low, r.high);
    seg('seg-3', r.high - r.estimate, r.high);
    set('tile-avg-ppsf', ppsfText(r.avg));
    set('tile-low', usd(r.low));
    set('tile-high', usd(r.high));
    set('tile-comps', String(r.validCount));
  }
  form.addEventListener('input', run);
  form.addEventListener('submit', function (e) { if (e && e.preventDefault) e.preventDefault(); });
  var addBtn = el('add-comp');
  if (addBtn && addBtn.addEventListener) {
    addBtn.addEventListener('click', function () {
      for (var i = 1; i <= MAX_COMPS; i++) {
        var row = el('comp-row-' + i);
        if (row && row.hidden) { row.hidden = false; break; }
      }
      run();
    });
  }
  for (var i = 1; i <= MAX_COMPS; i++) {
    (function (n) {
      var btn = el('comp' + n + '-remove');
      if (btn && btn.addEventListener) {
        btn.addEventListener('click', function () {
          var visible = 0;
          for (var j = 1; j <= MAX_COMPS; j++) if (compVisible(j)) visible++;
          if (visible <= 1) return;
          var row = el('comp-row-' + n);
          if (row) row.hidden = true;
          var price = el('comp' + n + '-price'), sqft = el('comp' + n + '-sqft');
          if (price) price.value = '';
          if (sqft) sqft.value = '';
          run();
        });
      }
    })(i);
  }
  run();
  var copyBtn = el('copy-results');
  if (copyBtn && copyBtn.addEventListener) {
    copyBtn.addEventListener('click', function () {
      var r = compute();
      if (!r.valid) { set('copy-note', 'Enter your living area and at least one comp first.'); return; }
      var text = 'AVM Calculator — comp-based estimated value ' + usd(r.estimate) + ' (average ' +
        ppsfText(r.avg) + ' from ' + r.validCount + ' comparable sales × ' +
        r.subject.toLocaleString('en-US') + ' sq ft; illustrative range ' + usd(r.low) + '–' +
        usd(r.high) + '). Not an automated valuation model or an appraisal.';
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        var done = function () {
          set('copy-note', 'Results copied.');
          if (typeof setTimeout !== 'undefined') setTimeout(function () { set('copy-note', ''); }, 2000);
        };
        var p = navigator.clipboard.writeText(text);
        if (p && p.then) p.then(done, function () { set('copy-note', 'Copy failed — select the figures manually.'); });
        else done();
      } else {
        set('copy-note', 'Copy is not available in this browser.');
      }
    });
  }
  var printBtn = el('print-results');
  if (printBtn && printBtn.addEventListener) {
    printBtn.addEventListener('click', function () {
      if (typeof window !== 'undefined' && window.print) window.print();
    });
  }
})();
