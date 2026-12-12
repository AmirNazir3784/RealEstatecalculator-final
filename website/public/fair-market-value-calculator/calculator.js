(function () {
  'use strict';
  var form = document.getElementById('fair-market-value-form');
  if (!form) return;
  function el(id) { return document.getElementById(id); }
  function raw(id) { var e = el(id); if (!e || e.value === '' || e.value === null || typeof e.value === 'undefined') return NaN; var n = parseFloat(e.value); return isNaN(n) ? NaN : n; }
  function val(id) { var n = raw(id); return isNaN(n) ? 0 : n; }
  function set(id, text) { var e = el(id); if (e) e.textContent = text; }
  function usd(v) { return (v < 0 ? '-$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US'); }
  function signedPct(v) { var s = (Math.round(v * 10) / 10).toString(); return (v > 0 ? '+' : v < 0 ? '−' : '') + s.replace('-', '') + '%'; }
  function compute() {
    var sqft = raw('living-area');
    var ppsf = raw('comp-price-per-sqft');
    var cond = raw('condition-adjustment');
    var loc = raw('location-adjustment');
    var noi = Math.max(val('annual-noi'), 0);
    var cap = val('cap-rate');
    var valid = !isNaN(sqft) && !isNaN(ppsf) && !isNaN(cond) && !isNaN(loc) && sqft > 0 && ppsf > 0;
    var base = valid ? sqft * ppsf : 0;
    var afterCond = base * (1 + cond / 100);
    var fmv = afterCond * (1 + loc / 100);
    return {
      valid: valid && fmv > 0, sqft: sqft, ppsf: ppsf, cond: cond, loc: loc,
      base: base, afterCond: afterCond, fmv: fmv,
      low: fmv * 0.95, high: fmv * 1.05,
      implied: sqft > 0 ? fmv / sqft : 0,
      income: noi > 0 && cap > 0 ? noi / (cap / 100) : 0
    };
  }
  function seg(id, share) { var e = el(id); if (e && e.style) e.style.width = Math.max(0, Math.min(100, share)) + '%'; }
  function run() {
    var r = compute();
    var incomeRow = el('row-income-wrap');
    if (!r.valid) {
      set('fmv-value', '—');
      set('sticky-value', '—');
      set('fmv-verdict', 'Enter the living area and comparable price');
      set('fmv-sub', 'The estimate appears once both are above zero.');
      ['row-base', 'row-condition', 'row-location', 'tile-base', 'tile-implied', 'tile-range-low', 'tile-range-high'].forEach(function (id) { set(id, '—'); });
      if (incomeRow) incomeRow.hidden = true;
      seg('seg-1', 0); seg('seg-2', 0); seg('seg-3', 0);
      set('validation-note', 'Living area and average comp price must be above zero.');
      return;
    }
    set('validation-note', '');
    set('fmv-value', usd(r.fmv));
    set('sticky-value', usd(r.fmv));
    set('fmv-verdict', 'Estimate range ' + usd(r.low) + ' – ' + usd(r.high));
    set('fmv-sub', Math.round(r.sqft).toLocaleString('en-US') + ' sq ft × $' + (Math.round(r.ppsf * 100) / 100).toLocaleString('en-US') + '/sq ft, adjusted ' + signedPct(r.cond) + ' for condition and ' + signedPct(r.loc) + ' for location.');
    set('row-base', usd(r.base));
    set('row-condition', usd(r.afterCond));
    set('row-location', usd(r.fmv));
    if (incomeRow) incomeRow.hidden = !(r.income > 0);
    if (r.income > 0) set('row-income', usd(r.income));
    var condAmt = Math.abs(r.afterCond - r.base);
    var locAmt = Math.abs(r.fmv - r.afterCond);
    var total = r.base + condAmt + locAmt;
    seg('seg-1', total > 0 ? r.base / total * 100 : 0);
    seg('seg-2', total > 0 ? condAmt / total * 100 : 0);
    seg('seg-3', total > 0 ? locAmt / total * 100 : 0);
    set('tile-base', usd(r.base));
    set('tile-implied', '$' + r.implied.toFixed(2) + '/sq ft');
    set('tile-range-low', usd(r.low));
    set('tile-range-high', usd(r.high));
  }
  if (form.addEventListener) {
    form.addEventListener('input', run);
    form.addEventListener('submit', function (e) { if (e && e.preventDefault) e.preventDefault(); });
  }
  run();
  var copyBtn = el('copy-results');
  if (copyBtn && copyBtn.addEventListener) {
    copyBtn.addEventListener('click', function () {
      var r = compute();
      if (!r.valid) { set('copy-note', 'Enter your details first, then copy the results.'); return; }
      var text = 'Fair Market Value Calculator — estimated fair market value ' + usd(r.fmv) + ' (range ' + usd(r.low) + ' – ' + usd(r.high) + '), from ' + Math.round(r.sqft).toLocaleString('en-US') + ' sq ft at $' + r.ppsf + '/sq ft, adjusted ' + signedPct(r.cond) + ' for condition and ' + signedPct(r.loc) + ' for location. Implied $' + r.implied.toFixed(2) + '/sq ft.';
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        var p = navigator.clipboard.writeText(text);
        if (p && p.then) p.then(function () { set('copy-note', 'Results copied.'); });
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
