/* Cash Flow Calculator: cash flow = NOI - debt service, where NOI =
   effective rental income (rent after the vacancy allowance) minus
   operating expenses. Two modes share the results panel: Quick Cash Flow
   takes the mortgage payment as one figure plus monthly costs; Full
   Breakdown builds the loan from price, down payment, rate and term and
   itemises expenses per year, adding cash-on-cash return. Switching modes
   carries the shared figures (rent, vacancy, tax, insurance) across, and
   Full -> Quick also carries the computed mortgage payment, so the result
   does not jump. */
(function () {
  var form = document.querySelector('#cash-flow-form');
  if (!form) return;
  form.addEventListener('submit', function (event) { event.preventDefault(); });
  function num(id) {
    var el = document.getElementById(id);
    return el ? Number(String(el.value).replace(/,/g, '').trim()) : 0;
  }
  function set(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = value;
  }
  function setWidth(id, pct) {
    var el = document.getElementById(id);
    if (el && el.style) el.style.width = pct + '%';
  }
  function hideRow(id, hide) {
    var el = document.getElementById(id);
    if (el) el.hidden = hide;
  }
  function setInput(id, value) {
    var el = document.getElementById(id);
    if (el) el.value = String(value);
  }
  function press(id, on) {
    var button = document.getElementById(id);
    if (button && button.setAttribute) button.setAttribute('aria-pressed', String(!!on));
  }
  function usd0(n) {
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function signed(n) {
    return (n < 0 ? '−' : '+') + usd0(Math.abs(n));
  }
  function valid(v, min, max) {
    return Number.isFinite(v) && v >= min && v <= max;
  }
  function filled(ids) {
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (!el || el.value === '') return false;
    }
    return true;
  }
  var QUICK_IDS = ['q-rent', 'q-vacancy', 'q-mortgage', 'q-tax', 'q-insurance', 'q-other'];
  var FULL_IDS = ['f-price', 'f-down', 'f-rate', 'f-term', 'f-closing', 'f-rent',
    'f-vacancy', 'f-tax', 'f-insurance', 'f-maintenance', 'f-management', 'f-hoa'];
  var mode = 'quick';
  function mortgagePayment(loan, annualRatePct, years) {
    var months = years * 12;
    if (months <= 0) return 0;
    var r = annualRatePct / 100 / 12;
    if (r === 0) return loan / months;
    var f = Math.pow(1 + r, months);
    return loan * r * f / (f - 1);
  }
  function verdictFor(cf) {
    if (cf < 0) return 'Negative — this property needs covering each month.';
    if (cf === 0) return 'Break-even — the rent exactly covers the costs.';
    if (cf < 200) return 'Positive — it covers its costs, with a thin margin.';
    return 'Strong — well above the $200-a-month screening mark.';
  }
  function run() {
    var rent, vacancy, mortgage, opexMonthly, ok;
    var invested = 0;
    if (mode === 'quick') {
      rent = num('q-rent'); vacancy = num('q-vacancy');
      mortgage = num('q-mortgage');
      opexMonthly = num('q-tax') + num('q-insurance') + num('q-other');
      ok = filled(QUICK_IDS) && valid(rent, 0, 1e12) && rent > 0 &&
        valid(vacancy, 0, 100) && valid(mortgage, 0, 1e12) &&
        valid(num('q-tax'), 0, 1e12) && valid(num('q-insurance'), 0, 1e12) &&
        valid(num('q-other'), 0, 1e12);
    } else {
      var price = num('f-price');
      var down = num('f-down');
      var rate = num('f-rate');
      var term = num('f-term');
      rent = num('f-rent'); vacancy = num('f-vacancy');
      var loan = price * (1 - down / 100);
      mortgage = mortgagePayment(loan, rate, term);
      var effRent0 = rent * (1 - vacancy / 100);
      opexMonthly = (num('f-tax') + num('f-insurance') + num('f-maintenance') + num('f-hoa')) / 12 +
        effRent0 * num('f-management') / 100;
      invested = price * down / 100 + num('f-closing');
      ok = filled(FULL_IDS) && valid(price, 0, 1e12) && price > 0 &&
        valid(down, 0, 100) && valid(rate, 0, 100) && valid(term, 0, 100) && term > 0 &&
        valid(num('f-closing'), 0, 1e12) && valid(rent, 0, 1e12) && rent > 0 &&
        valid(vacancy, 0, 100) && valid(num('f-tax'), 0, 1e12) &&
        valid(num('f-insurance'), 0, 1e12) && valid(num('f-maintenance'), 0, 1e12) &&
        valid(num('f-management'), 0, 100) && valid(num('f-hoa'), 0, 1e12);
    }
    if (!ok) {
      set('monthly-cash-flow', 'Check inputs');
      set('validation-note', 'Check the values: rent above $0, rates 0–100%, amounts 0 or more, and no field left empty.');
      set('sticky-value', '—');
      hideRow('result-body', true); hideRow('result-empty', false);
      return;
    }
    set('validation-note', '');
    hideRow('result-body', false); hideRow('result-empty', true);
    var effRent = rent * (1 - vacancy / 100);
    var noi = effRent - opexMonthly;
    var cf = noi - mortgage;
    var annual = cf * 12;
    var hero = document.getElementById('monthly-cash-flow');
    if (hero) {
      hero.textContent = signed(cf);
      if (hero.style) hero.style.color = cf < 0 ? '#B42318' : '';
    }
    set('cf-verdict', verdictFor(cf));
    var sub = document.getElementById('cf-annual-sub');
    if (sub) sub.innerHTML = cf >= 0
      ? '<b>' + usd0(annual) + ' a year</b> left after the mortgage and expenses'
      : '<b>' + usd0(-annual) + ' a year</b> to cover out of pocket';
    set('row-rent', usd0(effRent));
    set('row-mortgage', '−' + usd0(mortgage));
    set('row-expenses', '−' + usd0(opexMonthly));
    set('row-noi', usd0(noi));
    set('row-cf', signed(cf));
    var total = Math.max(effRent, mortgage + opexMonthly);
    if (total > 0) {
      setWidth('seg-mortgage', mortgage / total * 100);
      setWidth('seg-expenses', opexMonthly / total * 100);
      setWidth('seg-cashflow', Math.max(0, cf) / total * 100);
    }
    if (mode === 'quick') {
      set('tile-annual', signed(annual));
      set('tile-breakeven', vacancy >= 100 ? '—' : usd0((mortgage + opexMonthly) / (1 - vacancy / 100)));
      set('tile-margin', effRent > 0 ? (cf / effRent * 100).toFixed(1) + '%' : '—');
    } else {
      set('tile-annual-full', signed(annual));
      set('tile-coc', invested > 0 ? (annual / invested * 100).toFixed(2) + '%' : '—');
      set('tile-invested', usd0(invested));
    }
    set('sticky-value', signed(cf));
  }
  document.querySelectorAll('#cash-flow-form input').forEach(function (input) {
    input.addEventListener('input', run);
  });
  function copyResults() {
    var lines = ['Cash Flow Calculator'];
    function add(label, id) {
      var el = document.getElementById(id);
      if (el) lines.push(label + ': ' + el.textContent);
    }
    add('Monthly cash flow', 'monthly-cash-flow');
    add('Effective monthly rent', 'row-rent');
    add('Mortgage (principal & interest)', 'row-mortgage');
    add('Operating expenses', 'row-expenses');
    add('Net operating income', 'row-noi');
    if (mode === 'quick') {
      add('Annual cash flow', 'tile-annual');
      add('Break-even rent', 'tile-breakeven');
      add('Cash flow margin', 'tile-margin');
    } else {
      add('Annual cash flow', 'tile-annual-full');
      add('Cash-on-cash return', 'tile-coc');
      add('Cash invested', 'tile-invested');
    }
    var done = function (ok) {
      set('copy-note', ok ? 'Results copied.' : 'Copy is not available in this browser.');
    };
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        var p = navigator.clipboard.writeText(lines.join('\n'));
        if (p && p.then) p.then(function () { done(true); }, function () { done(false); });
        else done(true);
      } else done(false);
    } catch (err) { done(false); }
  }
  var copyBtn = document.getElementById('copy-results');
  if (copyBtn) copyBtn.addEventListener('click', copyResults);
  var printBtn = document.getElementById('print-results');
  if (printBtn) {
    printBtn.addEventListener('click', function () {
      if (typeof window !== 'undefined' && window.print) window.print();
    });
  }
  function setMode(next) {
    if (next === mode) { run(); return; }
    if (next === 'quick') {
      // Full -> Quick: carry the computed loan payment and monthly costs
      // across so the headline result does not change.
      var price = num('f-price');
      var loan = price * (1 - num('f-down') / 100);
      var effRent = num('f-rent') * (1 - num('f-vacancy') / 100);
      setInput('q-rent', num('f-rent'));
      setInput('q-vacancy', num('f-vacancy'));
      setInput('q-mortgage', Math.round(mortgagePayment(loan, num('f-rate'), num('f-term'))));
      setInput('q-tax', Math.round(num('f-tax') / 12));
      setInput('q-insurance', Math.round(num('f-insurance') / 12));
      setInput('q-other', Math.round(num('f-maintenance') / 12 + num('f-hoa') / 12 +
        effRent * num('f-management') / 100));
    } else {
      // Quick -> Full: rent, vacancy and the monthly costs carry across
      // (annualised); the loan and itemised fields keep their own values.
      setInput('f-rent', num('q-rent'));
      setInput('f-vacancy', num('q-vacancy'));
      setInput('f-tax', Math.round(num('q-tax') * 12));
      setInput('f-insurance', Math.round(num('q-insurance') * 12));
    }
    mode = next;
    press('mode-quick', mode === 'quick');
    press('mode-full', mode === 'full');
    hideRow('cf-quick', mode !== 'quick');
    hideRow('cf-full', mode !== 'full');
    hideRow('tiles-quick', mode !== 'quick');
    hideRow('tiles-full', mode !== 'full');
    run();
  }
  [['mode-quick', 'quick'], ['mode-full', 'full']].forEach(function (pair) {
    var button = document.getElementById(pair[0]);
    if (button && button.addEventListener) {
      button.addEventListener('click', function () { setMode(pair[1]); });
    }
  });
  run();
})();
