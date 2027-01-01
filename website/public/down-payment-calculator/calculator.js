// The main result and comparison cards share one financing model.
(function () {
  'use strict';
  const form = document.querySelector('#down-payment-form');
  const el = id => document.getElementById(id);
  const chips = document.querySelectorAll('#down-payment-form .dp-chip');
  const cards = document.querySelectorAll('.dp-tier-card');
  const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  const money = n => Number.isFinite(n) ? usd.format(n) : '—';
  const trimNum = n => String(Number(n.toFixed(2)));
  const pctText = n => trimNum(n) + '%';
  const setText = (id, text) => { el(id).textContent = text; };
  function read(id, fallback = NaN) {
    const field = el(id);
    if (field.validity?.badInput) return NaN;
    if (field.value === '') return fallback;
    const n = Number(field.value);
    return n >= Number(field.getAttribute('min')) && n <= Number(field.getAttribute('max')) ? n : NaN;
  }

  function monthlyPI(loan, annualRatePct, years) {
    const r = annualRatePct / 1200;
    if (!r) return loan / (years * 12);
    return loan * r / -Math.expm1(-years * 12 * Math.log1p(r));
  }

  // Conventional PMI default bands, annual % of the loan, by LTV.
  function pmiBand(ltv) {
    if (ltv > 95) return 0.95;
    if (ltv > 90) return 0.75;
    if (ltv > 85) return 0.60;
    if (ltv > 80) return 0.35;
    return 0;
  }

  function estimate(price, down, pct, rate, years, override) {
    const base = price - down;
    const ltv = 100 - pct;
    const fha = Math.abs(pct - 3.5) < 1e-9;
    const loan = fha ? base * 1.0175 : base;
    // HUD forward purchase MIP schedule for the 96.5% LTV example.
    const high = base > 726200;
    const mipRate = years <= 15 ? (high ? 0.65 : 0.40) : (high ? 0.75 : 0.55);
    const insuranceRate = fha ? mipRate : ltv > 80 ? (override ?? pmiBand(ltv)) : 0;
    const insurance = base * insuranceRate / 1200;
    const pi = monthlyPI(loan, rate, years);
    return {base, loan, ltv, fha, insuranceRate, insurance, pi, monthly: pi + insurance};
  }

  // Preserve a typed dollar amount when its displayed percentage is rounded.
  let useDollars = false;
  function compute(source) {
    const price = read('dp-price');
    const rate = read('dp-rate');
    const years = Number(el('dp-term').value) || 30;
    const closingPct = read('dp-closing-pct', 0);
    const earnest = read('dp-earnest', 0);
    const override = read('dp-pmi-rate', null);
    if (source === 'dollars') useDollars = true;
    if (source === 'percent') useDollars = false;
    let down = read('dp-down-dollars');
    let pct = read('dp-down-percent');
    if (useDollars) {
      pct = price > 0 ? down / price * 100 : NaN;
      el('dp-down-percent').value = Number.isFinite(pct) ? trimNum(pct) : '';
    } else {
      down = price * pct / 100;
      el('dp-down-dollars').value = Number.isFinite(down) ? trimNum(down) : '';
    }
    const closing = price * closingPct / 100;
    const error = !price ? 'Enter a positive home price.'
      : !(pct >= 0 && pct <= 100) ? 'Enter a down payment between zero and the home price.'
      : !Number.isFinite(rate) ? 'Enter an annual interest rate from 0% to 100%.'
      : !Number.isFinite(closingPct) || Number.isNaN(override) ? 'Use a percentage between 0 and 100 for closing costs and PMI.'
      : !(earnest >= 0 && earnest <= price) ? 'Enter a deposit between zero and the home price.' : '';
    setText('dp-error', error);
    setText('copy-note', '');
    el('copy-results').disabled = el('print-results').disabled = !!error;
    el('dp-handoff').hidden = !!error;
    for (const chip of chips) {
      chip.setAttribute('aria-pressed', String(Math.abs(Number(chip.getAttribute('data-pct')) - pct) < 1e-9));
    }
    for (const card of cards) {
      const tier = Number(card.getAttribute('data-pct'));
      const selected = !error && Math.abs(tier - pct) < 1e-9;
      const amount = price * tier / 100;
      const result = estimate(price, amount, tier, rate, years, selected ? override : null);
      const values = {down: amount, ctc: Math.max(0, amount + closing - earnest), monthly: result.monthly};
      for (const [key,value] of Object.entries(values)) {
        card.querySelector('[data-f="' + key + '"]').textContent = error ? '—' : money(value);
      }
      card.classList.toggle('selected', selected);
      card.setAttribute('aria-pressed', String(selected));
    }
    el('dp-bd-earnest-row').hidden = !!error || !earnest;
    if (error) {
      for (const id of ['dp-cash-to-close','sticky-value','dp-loan','dp-ltv','dp-pi','dp-pmi','dp-monthly',
        'dp-bd-down','dp-bd-close','dp-bd-total','dp-f-price','dp-f-down','dp-f-loan']) setText(id, '—');
      setText('dp-pmi-note', '');
      el('dp-pmi-banner').className = 'dp-pmi-banner dp-banner-some';
      setText('dp-pmi-banner-ic', '!');
      setText('dp-pmi-banner-text', error);
      el('dp-pmi-rate').disabled = false;
      return;
    }

    const result = estimate(price, down, pct, rate, years, override);
    const {base, loan, ltv, fha, insuranceRate, insurance, pi, monthly} = result;
    const cash = Math.max(0, down + closing - earnest);
    const label = fha ? 'MIP' : 'PMI';
    setText('dp-cash-to-close', money(cash));
    setText('sticky-value', money(cash));
    setText('dp-bd-down', money(down) + ' (' + pctText(pct) + ')');
    setText('dp-bd-close', money(closing) + ' (' + pctText(closingPct) + ')');
    setText('dp-bd-earnest', '−' + money(earnest));
    setText('dp-bd-total', money(cash));
    setText('dp-loan-label', fha ? 'Loan incl. upfront MIP' : 'Loan amount');
    setText('dp-loan', money(loan));
    setText('dp-ltv', pctText(ltv));
    setText('dp-pi', money(pi));
    setText('dp-insurance-label', 'Est. monthly ' + label);
    setText('dp-pmi', money(insurance));
    setText('dp-monthly', money(monthly));
    setText('dp-f-price', money(price));
    setText('dp-f-down', money(down));
    setText('dp-f-loan', money(base));
    el('dp-pmi-rate').disabled = fha || ltv <= 80;
    setText('dp-pmi-note', fha ? 'FHA example uses ' + pctText(insuranceRate) + ' annual MIP.'
      : ltv <= 80 ? 'No conventional PMI modeled at this LTV.'
      : (override === null ? 'Estimated ' : 'Custom ') + pctText(insuranceRate) + ' per year.');
    el('dp-pmi-banner').className = 'dp-pmi-banner ' + (insurance ? 'dp-banner-some' : 'dp-banner-none');
    setText('dp-pmi-banner-ic', insurance ? 'i' : '✓');
    setText('dp-pmi-banner-text', fha ? 'FHA example includes a financed 1.75% upfront premium.'
      : insurance ? 'Estimated PMI adds ' + money(insurance) + ' per month. Confirm pricing with your lender.'
      : 'No monthly PMI included in this estimate.');
    const handoff = el('dp-handoff');
    handoff.setAttribute('href', '../mortgage-calculator/?price=' + Math.round(price) +
      '&down=' + Math.round(down) + '&rate=' + trimNum(rate) + '&term=' + years);
    handoff.textContent = fha ? 'Open mortgage calculator and select FHA →' : 'See full payment with tax, insurance & HOA →';
  }

  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('reset', () => setTimeout(() => compute('percent'), 0));
  for (const id of ['dp-price','dp-rate','dp-closing-pct','dp-pmi-rate','dp-earnest','dp-down-dollars','dp-down-percent']) {
    const source = id === 'dp-down-dollars' ? 'dollars' : id === 'dp-down-percent' ? 'percent' : 'other';
    el(id).addEventListener('input', () => compute(source));
  }
  el('dp-term').addEventListener('change', () => compute('other'));
  for (const button of [...chips, ...cards]) {
    button.addEventListener('click', () => {
      el('dp-down-percent').value = button.getAttribute('data-pct');
      compute('percent');
      if (button.classList.contains('dp-tier-card')) {
        el('dp-down-percent').focus({preventScroll:true});
        form.scrollIntoView({block:'start'});
      }
    });
  }
  compute('percent');

  function copyResults() {
    var pairs = [['Estimated cash to close', 'dp-cash-to-close'], ['Down payment', 'dp-bd-down'],
      ['Est. closing costs', 'dp-bd-close'], ['Loan amount', 'dp-loan'], ['LTV', 'dp-ltv'],
      ['Monthly P&I', 'dp-pi'], [el('dp-insurance-label').textContent, 'dp-pmi'], ['Monthly with mortgage insurance', 'dp-monthly']];
    if (!el('dp-bd-earnest-row').hidden) pairs.splice(3, 0, ['Earnest money credited', 'dp-bd-earnest']);
    var lines = ['Down Payment Calculator'];
    pairs.forEach(function (pair) {
      var node = el(pair[1]);
      if (node) lines.push(pair[0] + ': ' + node.textContent);
    });
    var text = lines.join('\n');
    var done = function (ok) {
      setText('copy-note', ok ? 'Results copied.' : 'Copy is not available in this browser — use Print instead.');
    };
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        var p = navigator.clipboard.writeText(text);
        if (p && p.then) p.then(function () { done(true); }, function () { done(false); });
        else done(true);
      } else done(false);
    } catch (err) { done(false); }
  }
  var copyBtn = el('copy-results');
  if (copyBtn) copyBtn.addEventListener('click', copyResults);
  var printBtn = el('print-results');
  if (printBtn) printBtn.addEventListener('click', function () {
    if (typeof window !== 'undefined' && window.print) window.print();
  });
})();

// FAQ accordion: button toggles, one open at a time.
(function () {
  if (typeof document.querySelectorAll !== 'function') return;
  var toggles = document.querySelectorAll('.dp-faq-toggle');
  if (!toggles.length) return;
  function closeAll(except) {
    for (var i = 0; i < toggles.length; i++) {
      if (toggles[i] === except) continue;
      toggles[i].setAttribute('aria-expanded', 'false');
      var panel = document.getElementById(toggles[i].getAttribute('aria-controls'));
      if (panel) panel.hidden = true;
    }
  }
  for (var i = 0; i < toggles.length; i++) {
    toggles[i].addEventListener('click', function () {
      var open = this.getAttribute('aria-expanded') === 'true';
      closeAll(this);
      this.setAttribute('aria-expanded', open ? 'false' : 'true');
      var panel = document.getElementById(this.getAttribute('aria-controls'));
      if (panel) panel.hidden = open;
    });
  }
})();
