(function () {
  'use strict';
  var form = document.getElementById('cost-segregation-form');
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

  var TYPE_CHIPS = ['type-residential', 'type-commercial'];
  function typeChip(id, life, reclassified) {
    var b = el(id);
    if (b) b.addEventListener('click', function () {
      setField('building-life', life);
      setField('reclassified-pct', reclassified);
      press(TYPE_CHIPS, id);
      run();
    });
  }
  typeChip('type-residential', 27.5, 25);
  typeChip('type-commercial', 39, 20);
  function run() {
    var price = Math.max(val('price'), 0);
    var landPct = Math.min(Math.max(val('land-pct'), 0), 100);
    var reclassifiedPct = Math.min(Math.max(val('reclassified-pct'), 0), 100);
    var bonusPct = Math.min(Math.max(val('bonus-pct'), 0), 100);
    var taxRate = Math.min(Math.max(val('tax-rate'), 0), 100);
    var studyCost = Math.max(val('study-cost'), 0);
    var life = Math.max(val('building-life'), 0);
    var stateRate = Math.min(Math.max(val('state-tax-rate'), 0), 100);
    if (price <= 0 || life <= 0) {
      emptyState('headline-value', 'Add a purchase price and building life',
        'Your estimated year-one tax saving appears as soon as those are in.',
        'Enter a purchase price and building life above zero.');
      return;
    }
    showBody();
    var basis = price * (1 - landPct / 100);
    var reclassified = basis * reclassifiedPct / 100;
    var bonusAmount = reclassified * bonusPct / 100;
    var withoutStudy = basis / life;
    var withStudy = bonusAmount + (basis - reclassified) / life;
    var extra = withStudy - withoutStudy;
    var combinedRate = taxRate + stateRate;
    var saving = extra * combinedRate / 100;
    var net = saving - studyCost;
    set('headline-value', usd(saving));
    set('sticky-value', usd(saving));
    set('result-verdict', 'Net benefit ' + usd(net) + ' after a ' + usd(studyCost) + ' study');
    set('result-sub', 'Extra ' + usd(extra) + ' of year-one deduction at a ' + combinedRate + '% marginal rate');
    set('row-with', usd(withStudy));
    set('row-without', usd(withoutStudy));
    set('row-extra', usd(extra));
    set('row-saving', usd(saving));
    var straightLine = (basis - reclassified) / life;
    var barTotal = Math.max(withStudy, 1);
    seg('seg-1', bonusAmount / barTotal);
    seg('seg-2', 0);
    seg('seg-3', straightLine / barTotal);
    if (net < 0) {
      banner('The study costs more than the estimated year-one saving \u2014 net benefit is ' +
        usd(net) + '. The deduction may still pay off over later years.');
    } else {
      banner('');
    }
    set('tile-basis', usd(basis));
    set('tile-reclassified', usd(reclassified));
    set('tile-extra', usd(extra));
    set('tile-return', studyCost > 0 ? (saving / studyCost).toFixed(2) + '\u00d7' : '\u2014');
    lastCopy = 'Cost Segregation Calculator\nEstimated year-one tax saving: ' + usd(saving) +
      '\nNet benefit ' + usd(net) + ' after a ' + usd(studyCost) + ' study' +
      '\nYear-1 deduction with study: ' + usd(withStudy) + ' | without: ' + usd(withoutStudy) +
      ' | extra: ' + usd(extra) + '\nDepreciable basis: ' + usd(basis) + ' | Reclassified: ' +
      usd(reclassified) + ' | Return on study cost: ' +
      (studyCost > 0 ? (saving / studyCost).toFixed(2) + '\u00d7' : '\u2014');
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
