(function () {
  'use strict';
  var form = document.getElementById('cma-form');
  if (!form) return;
  function el(id) { return document.getElementById(id); }
  function val(id) { var e = el(id); var n = e ? parseFloat(e.value) : NaN; return isNaN(n) ? 0 : n; }
  function set(id, text) { var e = el(id); if (e) e.textContent = text; }
  function usd(v) { return (v < 0 ? '-$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US'); }
  function usdSigned(v) { return (v < 0 ? '-$' : '+$') + Math.abs(Math.round(v)).toLocaleString('en-US'); }
  function seg(id, frac) { var e = el(id); if (e && e.style) e.style.width = (Math.max(0, Math.min(1, frac)) * 100).toFixed(2) + '%'; }
  function setField(id, v) { var e = el(id); if (e) e.value = String(v); }
  function press(ids, activeId) {
    ids.forEach(function (id) {
      var b = el(id);
      if (b && b.setAttribute) b.setAttribute('aria-pressed', id === activeId ? 'true' : 'false');
    });
  }
  function banner(text) {
    var b = el('warning-banner');
    if (!b) return;
    if (text) { b.textContent = text; b.hidden = false; } else { b.textContent = ''; b.hidden = true; }
  }
  var lastCopy = '';
  function emptyState(headlineId, verdict, sub, note) {
    set(headlineId, '\u2014');
    set('sticky-value', '\u2014');
    set('result-verdict', verdict);
    set('result-sub', sub);
    set('validation-note', note || '');
    var empty = el('result-empty');
    var body = el('result-body');
    if (empty) empty.hidden = false;
    if (body) body.hidden = true;
    banner('');
    lastCopy = '';
  }
  function showBody() {
    var empty = el('result-empty');
    var body = el('result-body');
    if (empty) empty.hidden = true;
    if (body) body.hidden = false;
    set('validation-note', '');
  }

  var MAX_COMPS = 6;
  function compVisible(i) {
    var row = el('comp-row-' + i);
    return !row || !row.hidden;
  }
  function refreshAddButton() {
    var btn = el('add-comp');
    if (!btn) return;
    var anyHidden = false;
    for (var i = 1; i <= MAX_COMPS; i++) { if (!compVisible(i)) anyHidden = true; }
    btn.disabled = !anyHidden;
  }
  var addBtn = el('add-comp');
  if (addBtn) addBtn.addEventListener('click', function () {
    for (var i = 1; i <= MAX_COMPS; i++) {
      if (!compVisible(i)) {
        var row = el('comp-row-' + i);
        if (row) row.hidden = false;
        break;
      }
    }
    refreshAddButton();
    run();
  });
  function removeChip(i) {
    var b = el('comp' + i + '-remove');
    if (b) b.addEventListener('click', function () {
      var row = el('comp-row-' + i);
      if (row) row.hidden = true;
      refreshAddButton();
      run();
    });
  }
  for (var ri = 1; ri <= MAX_COMPS; ri++) removeChip(ri);
  function run() {
    var subject = Math.max(val('subject-sqft'), 0);
    var comps = [];
    var i;
    for (i = 1; i <= MAX_COMPS; i++) {
      var price = Math.max(val('comp' + i + '-price'), 0);
      var sqft = Math.max(val('comp' + i + '-sqft'), 0);
      var adjustment = val('comp' + i + '-adjustment');
      var adjusted = price + adjustment;
      var valid = compVisible(i) && price > 0 && sqft > 0 && adjusted > 0;
      comps.push({ price: price, sqft: sqft, adjusted: adjusted, valid: valid });
      set('comp' + i + '-adjusted', valid ? usd(adjusted) : '\u2014');
      var resultRow = el('result-row-comp' + i);
      if (resultRow) resultRow.hidden = !valid;
      if (valid) set('row-comp' + i, usd(adjusted));
    }
    var validComps = comps.filter(function (c) { return c.valid; });
    if (subject <= 0 || validComps.length === 0) {
      emptyState('headline-value', 'Add your living area and at least one comparable sale',
        'The estimate appears as soon as one comp has a sold price and living area.',
        'Enter the subject living area and at least one comp above zero.');
      refreshAddButton();
      return;
    }
    showBody();
    if (validComps.length < 3) {
      set('validation-note', 'Add at least three comps for a reliable estimate.');
    }
    var adjustedValues = validComps.map(function (c) { return c.adjusted; });
    var sum = adjustedValues.reduce(function (s, v) { return s + v; }, 0);
    var average = sum / validComps.length;
    var sorted = adjustedValues.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(sorted.length / 2);
    var median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    var low = sorted[0];
    var high = sorted[sorted.length - 1];
    var ppsfSum = validComps.reduce(function (s, c) { return s + c.price / c.sqft; }, 0);
    var crossCheck = ppsfSum / validComps.length * subject;
    var divergence = average > 0 ? Math.abs(crossCheck - average) / average * 100 : 0;
    set('headline-value', usd(average));
    set('sticky-value', usd(average));
    set('result-verdict', 'Adjusted comp range ' + usd(low) + ' \u2013 ' + usd(high));
    set('result-sub', 'Average of ' + validComps.length + (validComps.length === 1 ? ' adjusted comp' : ' adjusted comps') +
      ' on ' + subject.toLocaleString('en-US') + ' sq ft');
    set('row-average', usd(average));
    var barTotal = Math.max(average + crossCheck, 1);
    seg('seg-1', average / barTotal);
    seg('seg-2', crossCheck / barTotal);
    seg('seg-3', 0);
    if (divergence > 10) {
      banner('The $/sq ft cross-check (' + usd(crossCheck) + ') differs from the adjusted average by ' +
        divergence.toFixed(1) + '% \u2014 check your adjustments and comp choices.');
    } else {
      banner('');
    }
    set('tile-median', usd(median));
    set('tile-implied', '$' + (average / subject).toFixed(2) + '/sq ft');
    set('tile-crosscheck', usd(crossCheck));
    set('tile-comps', String(validComps.length));
    lastCopy = 'CMA Calculator\nEstimated market value: ' + usd(average) +
      '\nAdjusted comp range ' + usd(low) + ' \u2013 ' + usd(high) + ' (' + validComps.length + ' comps)' +
      '\nMedian: ' + usd(median) + ' | Implied: $' + (average / subject).toFixed(2) +
      '/sq ft | $/sq ft cross-check: ' + usd(crossCheck);
    refreshAddButton();
  }

  form.addEventListener('input', run);
  form.addEventListener('submit', function (e) {
    if (e && e.preventDefault) e.preventDefault();
    run();
  });
  var copyBtn = el('copy-results');
  if (copyBtn) copyBtn.addEventListener('click', function () {
    if (!lastCopy) { set('copy-note', 'Nothing to copy yet \u2014 enter your details first.'); return; }
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      var p = navigator.clipboard.writeText(lastCopy);
      if (p && p.then) {
        p.then(function () { set('copy-note', 'Results copied.'); },
               function () { set('copy-note', 'Copy failed \u2014 your browser blocked it.'); });
      } else {
        set('copy-note', 'Results copied.');
      }
    } else {
      set('copy-note', 'Copy is not available in this browser.');
    }
  });
  var printBtn = el('print-results');
  if (printBtn) printBtn.addEventListener('click', function () {
    if (typeof window !== 'undefined' && window.print) window.print();
  });
  run();
})();
