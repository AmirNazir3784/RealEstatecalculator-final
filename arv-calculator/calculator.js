(function () {
  'use strict';
  var form = document.getElementById('arv-form');
  if (!form) return;
  function el(id) { return document.getElementById(id); }
  function val(id) { var e = el(id); var n = e ? parseFloat(e.value) : NaN; return isNaN(n) ? 0 : n; }
  function set(id, text) { var e = el(id); if (e) e.textContent = text; }
  function usd(v) { return (v < 0 ? '-$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US'); }
  var MAX_COMPS = 6;
  function compVisible(i) {
    var row = el('comp-row-' + i);
    return !row || !row.hidden;
  }
  function compute() {
    var subject = Math.max(val('subject-sqft'), 0);
    var repairs = Math.max(val('repairs'), 0);
    var pct = Math.min(Math.max(val('discount-pct'), 0), 100);
    var comps = [];
    for (var i = 1; i <= MAX_COMPS; i++) {
      var price = Math.max(val('comp' + i + '-price'), 0);
      var sqft = Math.max(val('comp' + i + '-sqft'), 0);
      var ppsf = price > 0 && sqft > 0 ? price / sqft : 0;
      comps.push({ price: price, sqft: sqft, ppsf: ppsf, visible: compVisible(i) });
    }
    var valid = comps.filter(function (c) { return c.visible && c.ppsf > 0; });
    var avg = valid.length ? valid.reduce(function (s, c) { return s + c.ppsf; }, 0) / valid.length : 0;
    // Headline ARV rounds to the nearest $100; offer and margin are
    // derived from the displayed ARV so the card always adds up.
    var arv = avg > 0 && subject > 0 ? Math.round(avg * subject / 100) * 100 : 0;
    var offer = arv * pct / 100 - repairs;
    var margin = arv - offer - repairs;
    return { subject: subject, repairs: repairs, pct: pct, comps: comps, validCount: valid.length, avg: avg, arv: arv, offer: offer, margin: margin };
  }
  function run() {
    var r = compute();
    r.comps.forEach(function (c, idx) {
      set('comp' + (idx + 1) + '-ppsf', c.ppsf > 0 ? '$' + c.ppsf.toFixed(2) + ' /sq ft' : '— /sq ft');
    });
    var empty = el('result-empty');
    var body = el('result-body');
    if (r.arv <= 0) {
      set('arv-value', '—');
      set('sticky-value', '—');
      set('arv-verdict', 'Add your living area and at least one comparable sale');
      set('arv-sub', 'The estimate appears as soon as one comp has a sold price and living area.');
      if (empty) empty.hidden = false;
      if (body) body.hidden = true;
      return;
    }
    if (empty) empty.hidden = true;
    if (body) body.hidden = false;
    set('arv-value', usd(r.arv));
    set('sticky-value', usd(r.arv));
    set('arv-verdict', 'Maximum offer at the ' + Math.round(r.pct) + '% rule: ' + usd(r.offer));
    set('arv-sub', 'Average of ' + r.validCount + (r.validCount === 1 ? ' comp' : ' comps') + ' at $' + r.avg.toFixed(2) + '/sq ft × your ' + r.subject.toLocaleString('en-US') + ' sq ft.');
    set('row-offer', usd(r.offer));
    set('row-repairs', usd(r.repairs));
    set('row-margin', usd(r.margin));
    var total = Math.max(r.arv, 0);
    var segs = [['seg-offer', r.offer], ['seg-repairs', r.repairs], ['seg-margin', r.margin]];
    segs.forEach(function (pair) {
      var e = el(pair[0]);
      if (e && total > 0) e.style.width = (Math.max(pair[1], 0) / total * 100) + '%';
    });
    set('tile-ppsf', '$' + r.avg.toFixed(2));
    set('tile-offer-pct', r.arv > 0 ? (r.offer / r.arv * 100).toFixed(1) + '%' : '—');
    var addBtn = el('add-comp');
    if (addBtn) {
      var visibleCount = r.comps.filter(function (c) { return c.visible; }).length;
      addBtn.disabled = visibleCount >= MAX_COMPS;
    }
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
  if (copyBtn && typeof navigator !== 'undefined' && navigator.clipboard) {
    copyBtn.addEventListener('click', function () {
      var r = compute();
      var text = 'ARV Calculator — estimated after repair value ' + usd(r.arv) + ' (average $' + r.avg.toFixed(2) + '/sq ft from ' + r.validCount + ' comps), maximum offer ' + usd(r.offer) + ' at the ' + Math.round(r.pct) + '% rule after ' + usd(r.repairs) + ' repairs.';
      navigator.clipboard.writeText(text).then(function () {
        var old = copyBtn.textContent;
        copyBtn.textContent = 'Copied ✓';
        setTimeout(function () { copyBtn.textContent = old; }, 1600);
      });
    });
  }
  var printBtn = el('print-results');
  if (printBtn) {
    printBtn.addEventListener('click', function () {
      if (typeof window !== 'undefined' && window.print) window.print();
    });
  }
})();
