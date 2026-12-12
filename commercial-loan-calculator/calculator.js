(function () {
  'use strict';
  var form = document.getElementById('commercial-loan-form');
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

  var TERM_CHIPS = ['term-5', 'term-7', 'term-10'];
  function termChip(id, years) {
    var b = el(id);
    if (b) b.addEventListener('click', function () {
      setField('term-years', years);
      press(TERM_CHIPS, id);
      run();
    });
  }
  termChip('term-5', 5);
  termChip('term-7', 7);
  termChip('term-10', 10);
  function run() {
    var price = Math.max(val('price'), 0);
    var downPct = Math.min(Math.max(val('down-pct'), 0), 100);
    var rate = Math.max(val('rate'), 0);
    var amortYears = Math.max(val('amort-years'), 0);
    var termYears = Math.max(val('term-years'), 0);
    var noi = Math.max(val('noi'), 0);
    var minDscr = Math.max(val('min-dscr'), 0);
    var maxLtv = Math.min(Math.max(val('max-ltv'), 0), 100);
    if (price <= 0 || amortYears <= 0 || termYears <= 0) {
      emptyState('headline-value', 'Add a property price, amortization and loan term',
        'Your monthly payment and balloon appear as soon as those are in.',
        'Enter a property price, amortization and loan term above zero.');
      return;
    }
    showBody();
    var loan = price * (1 - downPct / 100);
    var r = rate / 100 / 12;
    var nAmort = Math.round(amortYears * 12);
    var factor = r > 0 ? r / (1 - Math.pow(1 + r, -nAmort)) : 1 / nAmort;
    var payment = loan * factor;
    var annualDebt = payment * 12;
    var k = Math.min(Math.round(termYears * 12), nAmort);
    var balloon;
    if (loan <= 0 || k >= nAmort) {
      balloon = 0;
    } else if (r > 0) {
      balloon = loan * Math.pow(1 + r, k) - payment * ((Math.pow(1 + r, k) - 1) / r);
    } else {
      balloon = loan - payment * k;
    }
    balloon = Math.max(balloon, 0);
    var interest = payment * k - (loan - balloon);
    var dscr = annualDebt > 0 ? noi / annualDebt : 0;
    var ltv = loan / price * 100;
    var noiNeeded = minDscr * annualDebt;
    var dscrLoan = minDscr > 0 ? (noi / minDscr / 12) / factor : Infinity;
    var ltvLoan = price * maxLtv / 100;
    var maxLoan = Math.min(dscrLoan, ltvLoan);
    set('headline-value', usd(payment));
    set('sticky-value', usd(payment));
    set('result-verdict', balloon > 0
      ? 'Balloon of ' + usd(balloon) + ' due at the end of year ' + termYears
      : 'Fully repaid over the term \u2014 no balloon due');
    set('result-sub', 'Loan ' + usd(loan) + ' at ' + rate + '% over ' + amortYears +
      '-year amortization, ' + termYears + '-year term');
    set('row-loan', usd(loan));
    set('row-debt-service', usd(annualDebt));
    set('row-balloon-label', 'Balloon due at end of year ' + termYears);
    set('row-balloon', usd(balloon));
    set('row-interest', usd(interest));
    var headroom = Math.max(noi - annualDebt, 0);
    var barTotal = Math.max(noi, annualDebt);
    seg('seg-1', headroom / barTotal);
    seg('seg-2', 0);
    seg('seg-3', annualDebt / barTotal);
    if (annualDebt > 0 && minDscr > 0 && dscr < minDscr) {
      banner('DSCR is ' + dscr.toFixed(2) + '\u00d7 \u2014 below the lender minimum of ' +
        minDscr.toFixed(2) + '\u00d7. A smaller loan or more NOI is needed to qualify.');
    } else {
      banner('');
    }
    set('tile-dscr', annualDebt > 0 ? dscr.toFixed(2) + '\u00d7' : '\u2014');
    set('tile-ltv', Math.round(ltv) + '%');
    set('tile-max-loan', usd(maxLoan));
    set('tile-noi-needed', usd(noiNeeded));
    lastCopy = 'Commercial Loan Calculator\nMonthly payment: ' + usd(payment) +
      '\nLoan ' + usd(loan) + ' at ' + rate + '% over ' + amortYears + '-year amortization, ' +
      termYears + '-year term\nAnnual debt service: ' + usd(annualDebt) + ' | Balloon due: ' +
      usd(balloon) + ' | Interest in term: ' + usd(interest) + '\nDSCR: ' +
      (annualDebt > 0 ? dscr.toFixed(2) + '\u00d7' : '\u2014') + ' | LTV: ' + Math.round(ltv) +
      '% | Max loan: ' + usd(maxLoan) + ' | NOI needed: ' + usd(noiNeeded);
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
