(function () {
  'use strict';

  var form = document.getElementById('bridge-loan-form');
  if (!form) return;

  var mode = 'buy';
  var loanMode = 'max';
  var interestMode = 'serviced';
  var rateUnit = 'annual';
  var annualRate = 9;
  var running = false;
  var modeState = {
    buy: { rate: 9, annualRate: 9, rateUnit: 'annual', term: 6, interestMode: 'serviced', origination: 1, closing: 3000 },
    standard: { rate: 10.5, annualRate: 10.5, rateUnit: 'annual', term: 12, interestMode: 'serviced', origination: 2, closing: 2500 },
  };
  var initializedModes = { buy: true, standard: false };

  function el(id) { return document.getElementById(id); }
  function value(id) {
    var node = el(id);
    if (!node) return NaN;
    var raw = String(node.value || '').replace(/[$,\s]/g, '');
    return raw === '' ? NaN : Number(raw);
  }
  function setText(id, text) {
    var node = el(id);
    if (node) node.textContent = text;
  }
  function setHidden(id, hidden) {
    var node = el(id);
    if (node) node.hidden = hidden;
  }
  function setWidth(id, percent) {
    var node = el(id);
    if (node && node.style) node.style.width = percent + '%';
  }
  function isCurrencyInput(input) {
    if (input && typeof input.hasAttribute === 'function') return input.hasAttribute('data-currency-input');
    return !!(input && input.attributes && Object.prototype.hasOwnProperty.call(input.attributes, 'data-currency-input'));
  }
  function percent(amount) {
    return (Number.isFinite(amount) ? amount : 0).toLocaleString('en-US', { maximumFractionDigits: 1 }) + '%';
  }
  function money(amount) {
    var safe = Number.isFinite(amount) ? amount : 0;
    return '$' + safe.toLocaleString('en-US', { maximumFractionDigits: 0 });
  }
  function number(id, fallback) {
    var result = value(id);
    return Number.isFinite(result) ? result : fallback;
  }
  function setPressed(selector, attr, selected) {
    document.querySelectorAll(selector).forEach(function (button) {
      button.setAttribute('aria-pressed', button.getAttribute(attr) === selected ? 'true' : 'false');
    });
  }
  function formatCurrencyInput(input) {
    var raw = input.value;
    var start = input.selectionStart;
    var digitsBefore = raw.slice(0, start == null ? raw.length : start).replace(/[^\d]/g, '').length;
    var cleaned = raw.replace(/[^\d]/g, '');
    if (!cleaned) {
      input.value = '';
      return;
    }
    input.value = cleaned.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (typeof input.setSelectionRange === 'function') {
      var position = 0;
      var seen = 0;
      while (position < input.value.length && seen < digitsBefore) {
        if (/\d/.test(input.value.charAt(position))) seen++;
        position++;
      }
      input.setSelectionRange(position, position);
    }
  }
  function updateActiveLtv(modeName, selectedValue) {
    document.querySelectorAll('[data-ltv-mode="' + modeName + '"]').forEach(function (button) {
      button.setAttribute('aria-pressed', button.getAttribute('data-set-ltv') === String(selectedValue) ? 'true' : 'false');
    });
  }
  function saveModeState(modeName) {
    modeState[modeName] = {
      rate: number('bridge-rate', modeState[modeName].rate),
      annualRate: annualRate,
      rateUnit: rateUnit,
      term: number('months-to-sale', modeState[modeName].term),
      interestMode: interestMode,
      origination: number('origination-rate', modeState[modeName].origination),
      closing: number('other-closing', modeState[modeName].closing),
    };
  }
  function loadModeState(modeName) {
    var state = modeState[modeName];
    rateUnit = state.rateUnit;
    annualRate = state.annualRate;
    setInput('bridge-rate', state.rate);
    setInput('months-to-sale', state.term);
    setInput('origination-rate', state.origination);
    setInput('other-closing', state.closing);
    interestMode = state.interestMode;
    setPressed('[data-rate-unit]', 'data-rate-unit', rateUnit);
    setPressed('[data-interest-mode]', 'data-interest-mode', interestMode);
  }
  function applyMode(nextMode) {
    if (nextMode !== mode) {
      saveModeState(mode);
      if (!initializedModes[nextMode]) {
        loadModeState(nextMode);
        initializedModes[nextMode] = true;
      } else {
        loadModeState(nextMode);
      }
    }
    mode = nextMode;
    setHidden('buy-fields', mode !== 'buy');
    setHidden('standard-fields', mode !== 'standard');
    setHidden('home-sale-summary', mode !== 'buy');
    setPressed('[data-bridge-tab]', 'data-bridge-tab', mode);
    setText('bridge-input-title', mode === 'buy' ? 'Buy-Before-Sell estimate' : 'Standard / Commercial Bridge estimate');
    setText('resulting-ltv-label', mode === 'buy' ? 'Resulting CLTV' : 'Resulting LTV');
    setText('advanced-title', mode === 'buy' ? 'Advanced fees & selling costs' : 'Fees & exit costs');
    setHidden('selling-cost-field', mode !== 'buy');
    setText('bridge-mortgage-cta', mode === 'buy' ? 'See the payment on the mortgage calculator ↗' : 'Estimate permanent loan payments ↗');
    var mortgageLink = el('bridge-mortgage-cta');
    if (mortgageLink && mode !== 'buy') mortgageLink.setAttribute('href', (mortgageLink.getAttribute('href') || '../mortgage-calculator/').split('?')[0]);
    calculate();
  }
  function setRateUnit(nextUnit) {
    if (nextUnit === rateUnit) return;
    var field = el('bridge-rate');
    if (rateUnit === 'annual') annualRate = number('bridge-rate', annualRate);
    if (nextUnit === 'monthly') field.value = (annualRate / 12).toFixed(6).replace(/\.?0+$/, '');
    else field.value = annualRate.toFixed(6).replace(/\.?0+$/, '');
    rateUnit = nextUnit;
    setPressed('[data-rate-unit]', 'data-rate-unit', rateUnit);
    calculate();
  }
  function getInputs() {
    var buy = mode === 'buy';
    var propertyValue = value(buy ? 'current-value' : 'property-value');
    var existingMortgage = number(buy ? 'current-mortgage' : 'existing-mortgage', 0);
    var cap = number(buy ? 'bridge-ltv' : 'standard-ltv', NaN);
    var amount = buy
      ? propertyValue * cap / 100 - existingMortgage
      : value('desired-loan');
    var downNeeded = buy ? value('new-price') * number('down-percent', NaN) / 100 : 0;
    var maxEligible = propertyValue * cap / 100 - existingMortgage;
    if (buy && loanMode === 'down') amount = Math.min(downNeeded, maxEligible);
    var monthlyRate = annualRate / 12 / 100;
    var term = number('months-to-sale', NaN);
    var originationPct = number('origination-rate', NaN);
    var closing = value('other-closing');
    var sellingPct = number('selling-rate', 0);
    var required = buy
      ? [propertyValue, value('current-mortgage'), value('new-price'), value('down-percent'), cap, amount, term, originationPct, closing]
      : [propertyValue, value('desired-loan'), cap, amount, term, originationPct, closing];
    var valid = required.every(function (item) { return Number.isFinite(item); }) &&
      value('bridge-rate') >= 0 && value('bridge-rate') <= 100 &&
      propertyValue > 0 && amount > 0 && Number.isInteger(term) && term >= 1 && term <= (buy ? 24 : 36) &&
      cap >= 50 && cap <= 90 && originationPct >= 0 && originationPct <= 100 &&
      closing >= 0 && Number.isFinite(monthlyRate) && monthlyRate >= 0 &&
      (mode !== 'buy' || (existingMortgage >= 0 && downNeeded >= 0 && sellingPct >= 0 && sellingPct <= 100)) &&
      (mode !== 'standard' || (existingMortgage >= 0 && amount > 0));
    return {
      valid: valid,
      buy: buy,
      propertyValue: propertyValue,
      existingMortgage: existingMortgage,
      cap: cap,
      maxEligible: maxEligible,
      amount: amount,
      downNeeded: downNeeded,
      term: term,
      monthlyRate: monthlyRate,
      originationPct: originationPct,
      closing: closing,
      sellingPct: sellingPct,
    };
  }
  function calculate() {
    if (running) return;
    running = true;
    var data = getInputs();
    var ltv = data.propertyValue > 0 ? (data.existingMortgage + data.amount) / data.propertyValue * 100 : 0;

    if (mode === 'buy') {
      setText('max-loan-mode-label', money(data.maxEligible));
      setText('down-payment-mode-label', money(data.downNeeded));
      setHidden('buy-shortfall', data.downNeeded <= data.maxEligible);
      if (data.downNeeded > data.maxEligible) {
        setText('buy-shortfall', 'The down payment exceeds your estimated maximum bridge loan by ' + money(data.downNeeded - data.maxEligible) + '. Consider a lower purchase price, more cash, or a higher eligible LTV.');
      }
      setText('bridge-ltv', String(number('bridge-ltv', 80)));
    } else {
      var withinCap = data.amount <= data.maxEligible;
      setText('standard-ltv-status', withinCap
        ? 'Within the ' + data.cap + '% LTV cap · ' + ltv.toFixed(1) + '% resulting LTV'
        : 'Above the ' + data.cap + '% LTV cap · ' + ltv.toFixed(1) + '% resulting LTV; maximum eligible is ' + money(Math.max(0, data.maxEligible)) + '.');
      var status = el('standard-ltv-status');
      if (status) status.className = 'bridge-status ' + (withinCap ? 'bridge-status-ok' : 'bridge-warning');
      setHidden('set-max-eligible', withinCap);
    }

    setText('fees-badge', percent(data.originationPct) + ' orig · ' + money(data.closing) + ' closing' + (mode === 'buy' ? ' · ' + percent(data.sellingPct) + ' selling' : ''));
    setText('term-max-label', (mode === 'buy' ? '24' : '36') + ' mo');
    var termInput = el('months-to-sale');
    var termSlider = el('months-to-sale-slider');
    if (termInput) termInput.max = mode === 'buy' ? '24' : '36';
    if (termSlider) {
      termSlider.max = mode === 'buy' ? '24' : '36';
      termSlider.value = String(number('months-to-sale', 6));
    }
    var ltvSlider = el(mode === 'buy' ? 'bridge-ltv-slider' : 'standard-ltv-slider');
    if (ltvSlider) ltvSlider.value = String(data.cap);
    setText('validation-note', data.valid ? '' : 'Check the values: enter positive property and loan amounts, rates from 0–100%, a valid LTV cap, and a term within the selected loan type.');

    setHidden('bridge-terms', !data.valid);
    if (!data.valid) {
      setText('total-bridge-cost', '—');
      setText('bridge-amount', 'Check inputs');
      setText('bridge-monthly', '—');
      setText('resulting-ltv', '—');
      setText('net-day1', '—');
      setText('sticky-value', '—');
      setHidden('result-body', true);
      setHidden('result-empty', false);
      setWidth('bar-interest', 0);
      setWidth('bar-fees', 0);
      running = false;
      return;
    }

    var simpleInterest = data.amount * data.monthlyRate * data.term;
    var interest = interestMode === 'rolled-up'
      ? data.amount * (Math.pow(1 + data.monthlyRate, data.term) - 1)
      : simpleInterest;
    var monthlyPayment = interestMode === 'serviced' ? data.amount * data.monthlyRate : 0;
    var originationFee = data.amount * data.originationPct / 100;
    var fees = originationFee + data.closing;
    var totalCost = interest + fees;
    // Hold principal, rate and one-time fees constant across payoff dates.
    const monthlyInterest = data.amount * data.monthlyRate;
    for (const months of [3, 6, 9, 12]) {
      const paid = monthlyInterest * months;
      const prefix = 'term' + months + '-';
      setText(prefix + '0', money(paid));
      setText(prefix + '1', money(fees));
      setText(prefix + '2', money(paid + fees));
      setText(prefix + '3', money(monthlyInterest * (months - 3)));
    }
    setText('bridge-terms-insight', 'On ' + money(data.amount) + ', a three-month delay adds ' +
      money(monthlyInterest * 3) + ' in interest at the entered rate.');
    var payoff = data.amount + (interestMode === 'rolled-up' ? interest : 0);
    var dayOneNet = data.amount - fees - (interestMode === 'retained' ? interest : 0);
    var equity = data.propertyValue - data.existingMortgage;
    var sellingCosts = data.propertyValue * data.sellingPct / 100;
    var cashAfterSale = data.propertyValue - data.existingMortgage - payoff - sellingCosts;
    var covered = Math.min(data.downNeeded, data.amount);

    setText('total-bridge-cost', money(totalCost));
    setText('total-cost-summary', money(totalCost));
    setText('bridge-amount', money(data.amount));
    setText('sticky-value', money(data.amount));
    setText('bridge-monthly', interestMode === 'serviced' ? money(monthlyPayment) + '/mo' : '$0/mo');
    setText('resulting-ltv', ltv.toFixed(1) + '%');
    setText('net-day1', money(dayOneNet));
    setText('total-interest', money(interest));
    setText('origination-fee', money(originationFee));
    setText('other-closing-out', money(data.closing));
    setText('bridge-payoff-at-exit', money(payoff));
    setText('lg-interest', money(interest));
    setText('lg-fees', money(fees));
    setWidth('bar-interest', totalCost > 0 ? interest / totalCost * 100 : 0);
    setWidth('bar-fees', totalCost > 0 ? fees / totalCost * 100 : 0);
    setText('available-equity', money(equity));
    setText('down-needed', money(data.downNeeded));
    setText('covered-by-bridge', money(covered));
    const gap = Math.max(0, data.downNeeded - dayOneNet);
    setHidden('bridge-gap-row', !data.buy || gap < 0.5);
    setText('bridge-gap', money(gap));
    setText('total-debt-repaid', '−' + money(data.existingMortgage + payoff));
    setText('selling-costs', '−' + money(sellingCosts));
    setText('cash-after-sale', money(cashAfterSale));
    setHidden('result-body', false);
    setHidden('result-empty', true);
    setText('copy-note', '');

    var dot = el('ltv-dot');
    if (dot) dot.className = 'bridge-status-dot ' + (ltv <= data.cap + 0.01 ? 'is-ok' : 'is-over');
    var cta = el('bridge-mortgage-cta');
    if (cta && data.buy) {
      var currentHref = cta.getAttribute('href') || '../mortgage-calculator/';
      var path = currentHref.split('?')[0];
      cta.setAttribute('href', path + '?price=' + Math.round(number('new-price', 0)) +
        '&down=' + Math.round(data.downNeeded) + '&rate=6.5&term=30');
    }
    renderPrintReport(data, interest, monthlyPayment, originationFee, fees, totalCost, payoff, dayOneNet, cashAfterSale);
    running = false;
  }
  function renderPrintReport(data, interest, monthlyPayment, originationFee, fees, totalCost, payoff, dayOneNet, cashAfterSale) {
    var rows = [
      'Bridge Loan Calculator estimate',
      'Mode: ' + (data.buy ? 'Buy-Before-Sell' : 'Standard / Commercial Bridge'),
      'Bridge loan amount: ' + money(data.amount),
      'Maximum LTV / CLTV cap: ' + data.cap + '%',
      'Resulting LTV / CLTV: ' + ((data.existingMortgage + data.amount) / data.propertyValue * 100).toFixed(1) + '%',
      'Interest handling: ' + interestMode,
      'Monthly payment: ' + (interestMode === 'serviced' ? money(monthlyPayment) + '/mo' : '$0/mo'),
      'Total interest: ' + money(interest),
      'Origination fee: ' + money(originationFee),
      'Other closing / exit costs: ' + money(data.closing),
      'Total financing cost: ' + money(totalCost),
      'Net Day-1 proceeds: ' + money(dayOneNet),
      'Bridge payoff at exit: ' + money(payoff),
    ];
    if (data.buy) {
      rows.push('Down payment gap after deductions: ' + money(Math.max(0, data.downNeeded - dayOneNet)));
      rows.push('Estimated net cash after sale: ' + money(cashAfterSale));
    }
    setText('print-report', rows.join('\n'));
  }
  function updateRateAnnualFromField() {
    if (rateUnit === 'annual') annualRate = number('bridge-rate', 0);
    else annualRate = number('bridge-rate', 0) * 12;
  }
  function setInput(id, val) {
    var node = el(id);
    if (node) node.value = String(val);
  }
  function applyPreset(preset) {
    if (preset === 'buy-max' || preset === 'buy-down' || preset === 'buy-9') {
      applyMode('buy');
      setInput('current-value', 450000);
      setInput('current-mortgage', 200000);
      setInput('bridge-ltv', 80);
      setInput('new-price', 600000);
      setInput('down-percent', 20);
      setInput('origination-rate', 1);
      setInput('other-closing', 3000);
      setInput('selling-rate', 6);
      loanMode = preset === 'buy-down' ? 'down' : 'max';
      setPressed('[data-loan-mode]', 'data-loan-mode', loanMode);
      setRateUnit('annual');
      setInput('bridge-rate', 9);
      annualRate = 9;
      setInput('months-to-sale', 6);
      setInterestMode('serviced');
    } else {
      applyMode('standard');
      setInput('property-value', 500000);
      setInput('existing-mortgage', 0);
      setInput('standard-ltv', 75);
      setInput('desired-loan', 350000);
      setInput('origination-rate', 2);
      setInput('other-closing', 2500);
      if (preset === 'uk-0-75') {
        setRateUnit('monthly');
        setInput('bridge-rate', 0.75);
        annualRate = 9;
        setInput('months-to-sale', 12);
      } else {
        setRateUnit('annual');
        setInput('bridge-rate', 10.5);
        annualRate = 10.5;
        setInput('months-to-sale', 12);
      }
      setInterestMode('serviced');
    }
    document.querySelectorAll('[data-currency-input]').forEach(formatCurrencyInput);
    updateActiveLtv('buy', number('bridge-ltv', 80));
    updateActiveLtv('standard', number('standard-ltv', 75));
    calculate();
    var calculator = el('bridge-loan-form');
    if (calculator && calculator.scrollIntoView) calculator.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function setInterestMode(nextMode) {
    interestMode = nextMode;
    setPressed('[data-interest-mode]', 'data-interest-mode', interestMode);
    calculate();
  }
  form.addEventListener('submit', function (event) { event.preventDefault(); });
  form.addEventListener('input', function (event) {
    var target = event.target;
    if (!target) return;
    if (isCurrencyInput(target)) formatCurrencyInput(target);
    if (target.id === 'bridge-rate') updateRateAnnualFromField();
    if (target.id === 'bridge-ltv' || target.id === 'standard-ltv') {
      var which = target.id === 'bridge-ltv' ? 'buy' : 'standard';
      var slider = el(target.id + '-slider');
      if (slider) slider.value = target.value;
      updateActiveLtv(which, target.value);
    }
    if (target.type === 'range') {
      var numberField = el(target.id.replace(/-slider$/, ''));
      if (numberField) numberField.value = target.value;
      if (target.id === 'bridge-ltv-slider') updateActiveLtv('buy', target.value);
      if (target.id === 'standard-ltv-slider') updateActiveLtv('standard', target.value);
    }
    if (target.type === 'number' && target.id !== 'bridge-rate') {
      var relatedSlider = el(target.id + '-slider');
      if (relatedSlider) relatedSlider.value = target.value;
    }
    calculate();
  });
  form.addEventListener('change', function (event) {
    var target = event.target;
    if (isCurrencyInput(target)) formatCurrencyInput(target);
    calculate();
  });

  document.querySelectorAll('[data-bridge-tab]').forEach(function (button) {
    button.addEventListener('click', function () { applyMode(button.getAttribute('data-bridge-tab')); });
  });
  document.querySelectorAll('[data-loan-mode]').forEach(function (button) {
    button.addEventListener('click', function () {
      loanMode = button.getAttribute('data-loan-mode');
      setPressed('[data-loan-mode]', 'data-loan-mode', loanMode);
      calculate();
    });
  });
  document.querySelectorAll('[data-interest-mode]').forEach(function (button) {
    button.addEventListener('click', function () { setInterestMode(button.getAttribute('data-interest-mode')); });
  });
  document.querySelectorAll('[data-rate-unit]').forEach(function (button) {
    button.addEventListener('click', function () { setRateUnit(button.getAttribute('data-rate-unit')); });
  });
  document.querySelectorAll('[data-set-ltv]').forEach(function (button) {
    button.addEventListener('click', function () {
      var which = button.getAttribute('data-ltv-mode');
      var id = which === 'buy' ? 'bridge-ltv' : 'standard-ltv';
      setInput(id, button.getAttribute('data-set-ltv'));
      updateActiveLtv(which, button.getAttribute('data-set-ltv'));
      calculate();
    });
  });
  document.querySelectorAll('[data-bridge-preset]').forEach(function (button) {
    button.addEventListener('click', function () { applyPreset(button.getAttribute('data-bridge-preset')); });
  });
  document.querySelectorAll('[data-interest-preset]').forEach(function (button) {
    button.addEventListener('click', function () {
      applyPreset('buy-9');
      setInterestMode(button.getAttribute('data-interest-preset'));
    });
  });
  document.querySelectorAll('.bridge-faq-toggle').forEach(function (button) {
    button.addEventListener('click', function () {
      var expanded = button.getAttribute('aria-expanded') === 'true';
      var answer = el(button.getAttribute('aria-controls'));
      button.setAttribute('aria-expanded', expanded ? 'false' : 'true');
      if (answer) answer.hidden = expanded;
    });
  });
  var maxButton = el('set-max-eligible');
  if (maxButton) maxButton.addEventListener('click', function () {
    setInput('desired-loan', Math.max(0, value('property-value') * number('standard-ltv', 75) / 100 - number('existing-mortgage', 0)));
    formatCurrencyInput(el('desired-loan'));
    calculate();
  });
  var resetButton = el('bridge-reset');
  if (resetButton) resetButton.addEventListener('click', function () { applyPreset('buy-9'); });
  var copyButton = el('copy-results');
  if (copyButton) copyButton.addEventListener('click', function () {
    var report = el('print-report');
    var note = el('copy-note');
    var text = report ? report.textContent : '';
    function finished(success) {
      setText('copy-note', success ? 'Results copied.' : 'Copy is unavailable in this browser.');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { finished(true); }, function () { finished(false); });
    } else if (note && document.createRange && window.getSelection) {
      var range = document.createRange();
      var reportNode = el('print-report');
      range.selectNodeContents(reportNode);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      finished(false);
    } else finished(false);
  });
  var printButton = el('print-results');
  if (printButton) printButton.addEventListener('click', function () { window.print(); });

  document.querySelectorAll('[data-currency-input]').forEach(formatCurrencyInput);
  setPressed('[data-rate-unit]', 'data-rate-unit', rateUnit);
  calculate();
})();
