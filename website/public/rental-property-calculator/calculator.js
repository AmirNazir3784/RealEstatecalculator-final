(function () {
  'use strict';
  var form = document.getElementById('rental-property-form');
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
  function emptyState(headlineId, verdict, sub, note) {
    set(headlineId, '\u2014');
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
  }

  var PRESETS = ['preset-typical', 'preset-low', 'preset-high', 'preset-none'];
  function applyPreset(id, vacancy, maintenance, management, hoa) {
    setField('vacancy-pct', vacancy);
    setField('maintenance-pct', maintenance);
    setField('management-pct', management);
    if (hoa !== null) setField('hoa', hoa);
    press(PRESETS, id);
    run();
  }
  function chip(id, vacancy, maintenance, management, hoa) {
    var b = el(id);
    if (b) b.addEventListener('click', function () { applyPreset(id, vacancy, maintenance, management, hoa); });
  }
  chip('preset-typical', 5, 5, 8, 0);
  chip('preset-low', 3, 3, 0, 0);
  chip('preset-high', 8, 8, 10, 300);
  chip('preset-none', 0, 0, 0, 0);
  function run() {
    set('copy-note', '');
    const fields = document.querySelectorAll('#rental-property-form input');
    for (const input of fields) {
      if (input.id === 'cash-invested') continue;
      const value = Number(input.value);
      const bad = input.validity?.badInput || value < Number(input.getAttribute('min')) || value > Number(input.getAttribute('max'));
      input.setAttribute('aria-invalid', String(!!bad));
      if (bad) {
        emptyState('headline-value', '', '', 'Check the highlighted amount or percentage.');
        return;
      }
    }
    var price = Math.max(val('price'), 0);
    var downPct = Math.min(Math.max(val('down-pct'), 0), 100);
    var rate = Math.max(val('rate'), 0);
    var termYears = Math.max(val('term-years'), 0);
    var closing = Math.max(val('closing-costs'), 0);
    var rent = Math.max(val('rent'), 0);
    var vacancyPct = Math.min(Math.max(val('vacancy-pct'), 0), 100);
    var tax = Math.max(val('property-tax'), 0);
    var insurance = Math.max(val('insurance'), 0);
    var maintenancePct = Math.min(Math.max(val('maintenance-pct'), 0), 100);
    var managementPct = Math.min(Math.max(val('management-pct'), 0), 100);
    var hoa = Math.max(val('hoa'), 0);
    var other = Math.max(val('other-expenses'), 0);
    var cashInvested = price * downPct / 100 + closing;
    setField('cash-invested', Math.round(cashInvested));
    if (price <= 0 || rent <= 0 || termYears <= 0) {
      emptyState('headline-value', 'Add a purchase price, rent and loan term',
        'Your monthly cash flow appears as soon as those three are in.',
        'Enter a purchase price, monthly rent and loan term above zero.');
      return;
    }
    showBody();
    var loan = price * (1 - downPct / 100);
    var r = rate / 100 / 12;
    var n = Math.max(1, Math.round(termYears * 12));
    var payment = r > 0 ? loan * r / -Math.expm1(-n * Math.log1p(r)) : loan / n;
    const vacancy = rent * vacancyPct / 100;
    const fixedCosts = tax / 12 + insurance / 12 + hoa + other;
    const operating = fixedCosts + rent * (maintenancePct + managementPct) / 100;
    const available = 1 - (vacancyPct + maintenancePct + managementPct) / 100;
    const opex = vacancy + operating;
    var noiMonthly = rent - opex;
    var noiYear = noiMonthly * 12;
    var cashFlow = noiMonthly - payment;
    set('headline-value', usdSigned(cashFlow));
    set('sticky-value', usdSigned(cashFlow));
    set('row-rent', usd(rent));
    set('row-vacancy', '−' + usd(vacancy));
    set('row-collected', usd(rent - vacancy));
    set('row-expenses', '−' + usd(operating));
    set('row-net', usd(noiMonthly));
    set('annual-net', usdSigned(cashFlow * 12));
    set('minimum-rent', available > 0 ? usd((fixedCosts + payment) / available) : 'N/A');
    set('row-mortgage', '\u2212' + usd(payment).replace('-', ''));
    set('row-cashflow', usdSigned(cashFlow));
    var barTotal = Math.max(rent, opex + payment);
    seg('seg-1', Math.max(cashFlow, 0) / barTotal);
    seg('seg-2', opex / barTotal);
    seg('seg-3', payment / barTotal);
    set('tile-cap-rate', (noiYear / price * 100).toFixed(2) + '%');
    set('tile-cash-on-cash', cashInvested > 0 ? (cashFlow * 12 / cashInvested * 100).toFixed(2) + '%' : '\u2014');
    set('tile-noi', usd(noiYear));
    set('tile-grm', (price / (rent * 12)).toFixed(1));
    lastCopy = 'Rental Property Calculator\nMonthly cash flow: ' + usdSigned(cashFlow) +
      ' (' + usd(cashFlow * 12) + ' a year)\nRent ' + usd(rent) + ' − vacancy ' + usd(vacancy) + ' − expenses ' + usd(operating) +
      ' \u2212 mortgage ' + usd(payment) + '\nCap rate: ' + (noiYear / price * 100).toFixed(2) +
      '% | Cash-on-cash: ' + (cashInvested > 0 ? (cashFlow * 12 / cashInvested * 100).toFixed(2) + '%' : '\u2014') +
      ' | NOI/year: ' + usd(noiYear) + ' | GRM: ' + (price / (rent * 12)).toFixed(1);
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
