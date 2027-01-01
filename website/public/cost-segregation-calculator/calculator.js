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
  var lastCopy = '';
  function emptyState(note) {
    set('headline-value', '\u2014');
    set('sticky-value', '\u2014');
    set('validation-note', note || '');
    var empty = el('result-empty');
    var body = el('result-body');
    if (empty) empty.hidden = false;
    if (body) body.hidden = true;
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
  var fields = document.querySelectorAll('#cost-segregation-form input');
  function run() {
    var price = Math.max(val('price'), 0);
    var landPct = Math.min(Math.max(val('land-pct'), 0), 100);
    var reclassifiedPct = Math.min(Math.max(val('reclassified-pct'), 0), 100);
    var bonusPct = Math.min(Math.max(val('bonus-pct'), 0), 100);
    var taxRate = Math.min(Math.max(val('tax-rate'), 0), 100);
    var studyCost = Math.max(val('study-cost'), 0);
    var life = Math.max(val('building-life'), 0);
    var stateRate = Math.min(Math.max(val('state-tax-rate'), 0), 100);
    var month = val('service-month');
    var regularRate = val('regular-rate');
    if (!Number.isInteger(month) || month < 1 || month > 12 || regularRate < 0 || regularRate > 100 ||
        taxRate + stateRate > 100 || Array.prototype.some.call(fields, function (input) {
          return input.value === '' || Number(input.value) < Number(input.getAttribute('min')) ||
            Number(input.value) > Number(input.getAttribute('max'));
        })) {
      emptyState('Check the month, amounts and percentages. Combined rates cannot exceed 100%.');
      return;
    }
    if (price <= 0 || life <= 0) {
      emptyState('Enter a purchase price and building life above zero.');
      return;
    }
    showBody();
    var basis = price * (1 - landPct / 100);
    var reclassified = basis * reclassifiedPct / 100;
    var bonusAmount = reclassified * bonusPct / 100;
    var buildingRate = (12.5 - month) / (12 * life);
    var withoutStudy = basis * buildingRate;
    var regular = (reclassified - bonusAmount) * regularRate / 100;
    var straightLine = (basis - reclassified) * buildingRate;
    var withStudy = bonusAmount + regular + straightLine;
    var extra = withStudy - withoutStudy;
    var combinedRate = taxRate + stateRate;
    var saving = extra * combinedRate / 100;
    var net = saving - studyCost;
    set('headline-value', usd(saving));
    set('sticky-value', usd(saving));
    set('row-with', usd(withStudy));
    set('row-without', usd(withoutStudy));
    set('row-extra', usd(extra));
    set('row-saving', usd(saving));
    set('row-cost', usd(studyCost));
    set('row-net', usd(net));
    var barTotal = Math.max(withStudy, 1);
    seg('seg-1', bonusAmount / barTotal);
    seg('seg-2', regular / barTotal);
    seg('seg-3', straightLine / barTotal);
    set('tile-basis', usd(basis));
    set('tile-reclassified', usd(reclassified));
    set('tile-extra', usd(extra));
    set('tile-return', studyCost > 0 ? (saving / studyCost).toFixed(2) + '\u00d7' : '\u2014');
    lastCopy = 'Cost Segregation Calculator\nService month: ' + month + ' | Bonus: ' + bonusPct + '% | Regular rate: ' + regularRate + '%\nEstimated year-one tax saving if usable: ' + usd(saving) +
      '\nNet benefit ' + usd(net) + ' after a ' + usd(studyCost) + ' study' +
      '\nYear-1 deduction with study: ' + usd(withStudy) + ' | without: ' + usd(withoutStudy) +
      ' | extra: ' + usd(extra) + '\nDepreciable basis: ' + usd(basis) + ' | Reclassified: ' +
      usd(reclassified) + ' | Tax saving / fee: ' +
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
