// Commission calculator — scoped to #commission-form only.
// Uses only document.querySelector, querySelectorAll and getElementById so the
// repo's DOM-stub tests can execute it. No shared-script logic lives here.
//
// In Agent Earnings, the entered rate describes the selected side; total
// commission is derived from its allocation before the agent-side fee and split.
(function () {
  var form = document.querySelector('#commission-form');
  if (!form) return;
  form.addEventListener('submit', function (event) { event.preventDefault(); });
  var mode = 'quick';
  var estimateValid = false;
  var report = '';
  var defaults = { 'sale-price': 450000, 'commission-rate': 3, 'listing-share': 50,
    'agent-split': 70, 'referral-franchise-fee': 0,
    'transaction-fee': 0, 'other-closing-costs': 0, 'mortgage-payoff': 0 };
  var sliderDefaults = { 'sale-price': { max: 2000000, step: 1000 },
    'commission-rate': { max: 10, step: 0.1 } };
  var rateChips = [
    { id: 'rate-chip-2-5', rate: 2.5 },
    { id: 'rate-chip-3', rate: 3 },
    { id: 'rate-chip-5', rate: 5 },
    { id: 'rate-chip-6', rate: 6 }
  ];

  function presentation() {
    var labels = { quick: 'Total estimated commission', agent: 'Your estimated net commission', seller: 'Estimated seller proceeds' };
    set('primary-label', labels[mode]);
    set('sticky-label', { quick: 'Total commission', agent: 'Agent net', seller: 'Seller proceeds' }[mode]);
    set('input-title', { quick: 'Quick commission estimate', agent: 'Estimate your agent earnings', seller: 'Estimate your seller proceeds' }[mode]);
    set('mode-helper', { quick: 'Enter the property sale price and negotiated commission rate.',
      agent: 'Choose your role and brokerage split. Add applicable fees below.',
      seller: 'Enter your sale details, then add any optional selling costs.' }[mode]);
    var rateLabel = mode === 'agent' && role() !== 'both'
      ? 'Your side commission rate (%)' : 'Total commission rate (%)';
    set('commission-rate-label', rateLabel);
    var rateSlider = document.getElementById('commission-rate-slider');
    if (rateSlider && rateSlider.setAttribute) rateSlider.setAttribute('aria-label', rateLabel + ' slider');
    rateChips.forEach(function (choice) {
      var chip = document.getElementById(choice.id);
      if (chip && chip.setAttribute) chip.setAttribute('aria-pressed', String(num('commission-rate') === choice.rate));
    });
    var layout = document.getElementById('calculator-layout');
    if (layout && layout.classList) layout.classList.toggle('quick-mode', mode === 'quick');
    setVisible('quick-rate-options', mode === 'quick');
    ['quick', 'agent', 'seller'].forEach(function (name) {
      var button = document.getElementById('mode-' + name);
      if (button && button.setAttribute) button.setAttribute('aria-pressed', String(mode === name));
      setVisible(name + '-results', mode === name);
    });
    setVisible('agent-inputs', mode === 'agent');
    setVisible('seller-inputs', mode === 'seller');
    setVisible('listing-share-field', mode === 'agent' && role() !== 'both');
    var hasFees = num('referral-franchise-fee') > 0 || num('transaction-fee') > 0;
    setVisible('fee-indicator', mode === 'agent' && hasFees);
    if (hasFees) set('fee-indicator', 'Fees applied');
  }

  function usd(n) {
    return Number.isFinite(n)
      ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n)
      : '—';
  }
  function formatSalePrice(input) {
    if (!input) return;
    var raw = input.value;
    var caret = typeof input.selectionStart === 'number' ? input.selectionStart : null;
    var ungrouped = raw.replace(/,/g, '');
    if (!/^\d*\.?\d*$/.test(ungrouped)) return;
    var parts = ungrouped.split('.');
    var whole = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var formatted = parts.length > 1 ? whole + '.' + parts[1] : whole;
    input.value = formatted;
    if (caret !== null && typeof input.setSelectionRange === 'function') {
      var before = raw.slice(0, caret).replace(/,/g, '').length;
      var position = 0, seen = 0;
      while (position < formatted.length && seen < before) {
        if (formatted.charAt(position) !== ',') seen++;
        position++;
      }
      input.setSelectionRange(position, position);
    }
  }
  function updateSliderMax(id) {
    var slider = document.getElementById(id + '-slider');
    var maxOutput = document.getElementById(id + '-slider-max');
    if (!slider || !maxOutput) return;
    set(maxOutput.id, id === 'sale-price' ? usd(Number(slider.max)) : slider.max + '%');
  }
  function num(id) {
    var el = document.getElementById(id);
    return el ? Number(String(el.value).replace(/,/g, '').trim()) : 0;
  }
  function set(id, s) {
    var el = document.getElementById(id);
    if (el) el.textContent = s;
  }
  function setWidth(id, pct) {
    var el = document.getElementById(id);
    if (el && el.style) el.style.width = pct + '%';
  }
  function hideRow(id, hide) {
    var el = document.getElementById(id);
    if (el) el.hidden = hide;
  }
  function setVisible(id, showIt) {
    var el = document.getElementById(id);
    if (el) el.hidden = !showIt;
  }
  function neg(n) {
    return '\u2212' + usd(n);
  }
  function valid(n, a, b) {
    return Number.isFinite(n) && n >= a && n <= b;
  }
  function role() {
    var el = document.getElementById('agent-role');
    var v = el && el.value ? el.value : 'listing';
    return v === 'listing' || v === 'buyer' ? v : 'both';
  }

  var OUTPUTS = ['commission-total',
    'listing-side', 'buyer-side', 'your-side-gross',
    'commission-agent', 'breakdown-broker', 'breakdown-fee',
    'breakdown-net', 'commission-net',
    'selling-cost', 'seller-net-output', 'seller-payoff', 'breakdown-deductions',
    'agent-total-rate'];

  function run() {
    presentation();
    set('copy-note', '');
    var price = num('sale-price'), rate = num('commission-rate'),
      listingShare = num('listing-share'), split = num('agent-split'),
      feePct = num('referral-franchise-fee'),
      fee = num('transaction-fee'), otherPct = num('other-closing-costs'),
      payoff = num('mortgage-payoff');
    var r = role();
    // With Both sides the allocation cannot affect earnings. Use the documented
    // default only for the explanatory side figures if a retained value is invalid.
    if (r === 'both' && !valid(listingShare, 0, 100)) listingShare = defaults['listing-share'];

    // Named validation: every problem is reported by field name in the panel.
    // Validate only inputs relevant to the selected mode. Empty optional
    // amounts use num()'s existing zero behavior; required fields stay strict.
    var FIELDS = [
      { id: 'sale-price', label: 'Property sale price', value: price, max: 1e12 },
      { id: 'commission-rate', label: mode === 'agent' && r !== 'both' ? 'Your side commission rate' : 'Total commission rate', value: rate, max: 100 },
      { id: 'listing-share', label: 'Listing side share', value: listingShare, max: 100 },
      { id: 'agent-split', label: 'Your commission split', value: split, max: 100 },
      { id: 'referral-franchise-fee', label: 'Referral / franchise fee', value: feePct, max: 100 },
      { id: 'transaction-fee', label: 'Transaction fee', value: fee, max: 1e12 },
      { id: 'other-closing-costs', label: 'Other seller closing costs', value: otherPct, max: 100 },
      { id: 'mortgage-payoff', label: 'Mortgage payoff', value: payoff, max: 1e12 }
    ];
    var problems = [];
    for (var fi = 0; fi < FIELDS.length; fi++) {
      var f = FIELDS[fi];
      var fel = document.getElementById(f.id);
      var shared = fi < 2, seller = fi >= 6;
      var applicable = shared || (mode === 'seller' ? seller : mode === 'agent' && !seller);
      if (f.id === 'listing-share' && r === 'both') applicable = false;
      if (fel && fel.setAttribute) {
        fel.setAttribute('aria-invalid', 'false');
        // Disabled controls retain their value and cannot block native validation.
        fel.disabled = !applicable;
      }
      if (!applicable) continue;
      var message = '';
      var optional = fi >= 4;
      if (fel && fel.validity && fel.validity.badInput) message = f.label + ' must be a number.';
      else if (!fel || (fel.value === '' && !optional)) message = f.label + ' is empty.';
      else if (f.id === 'sale-price' && !Number.isFinite(f.value)) message = f.label + ' must be a number.';
      else if (!valid(f.value, 0, f.max)) message = f.label + (f.max === 100 ? ' must be 0–100%.' : f.value > f.max ? ' must be at most 1,000,000,000,000.' : ' must be 0 or more.');
      if (message) {
        problems.push(message);
        if (fel && fel.setAttribute) fel.setAttribute('aria-invalid', 'true');
      }
    }
    var selectedSideShare = r === 'listing' ? listingShare : r === 'buyer' ? 100 - listingShare : 100;
    if (mode === 'agent' && r !== 'both' && rate > 0 && selectedSideShare === 0) {
      problems.push('Your selected side allocation must be above 0% when your side commission rate is positive.');
    }
    var ok = problems.length === 0;
    estimateValid = ok;
    ['copy-results', 'print-results'].forEach(function (id) {
      var button = document.getElementById(id);
      if (button) button.disabled = !ok;
    });

    if (!ok) {
      set('commission-total', problems[0]);
      set('result-empty', problems.join(' '));
      OUTPUTS.slice(1).forEach(function (id) { set(id, '—'); });
      set('validation-note', problems.join(' '));
      set('primary-result', '—');
      set('sticky-value', '—');
      set('print-report', 'No valid estimate. ' + problems.join(' '));
      report = '';
      set('lg-fee', '—'); set('lg-broker', '—');
      hideRow('result-body', true); hideRow('result-empty', false);
      setWidth('bd-referral-franchise', 0);
      setWidth('bd-yours', 0); setWidth('bd-broker', 0);
      return;
    }
    set('validation-note', '');
    hideRow('result-body', false); hideRow('result-empty', true);

    var totalRate = rate;
    if (mode === 'agent' && r !== 'both') {
      totalRate = selectedSideShare > 0 ? rate * 100 / selectedSideShare : 0;
    }
    var total = price * totalRate / 100;
    var listingGross = total * listingShare / 100;
    var buyerGross = total - listingGross;
    var yourSideGross = r === 'listing' ? listingGross : r === 'buyer' ? buyerGross : total;
    var feeDeduction = yourSideGross * feePct / 100;
    var yourSideAfterFees = yourSideGross - feeDeduction;
    var listingFees = r === 'listing' ? feeDeduction : r === 'both' ? feeDeduction * listingShare / 100 : 0;
    var buyerFees = r === 'buyer' ? feeDeduction : r === 'both' ? feeDeduction * (100 - listingShare) / 100 : 0;
    var listingSide = listingGross - listingFees;
    var buyerSide = buyerGross - buyerFees;
    var yourShare = yourSideAfterFees * split / 100;
    var brokerShare = yourSideAfterFees - yourShare;
    var net = yourShare - fee;
    var otherCosts = price * otherPct / 100;
    var sellingCost = total + otherCosts;
    var sellerNet = price - total - otherCosts - payoff;
    var otherSide = r === 'listing' ? buyerSide : r === 'buyer' ? listingSide : 0;

    set('commission-total', usd(total));
    set('agent-total-rate', totalRate + '%');
    set('listing-side', usd(listingSide));
    set('buyer-side', usd(buyerSide));
    set('your-side-gross', usd(yourSideGross));
    set('commission-agent', usd(yourShare));
    set('legend-agent-share', usd(yourShare));
    set('breakdown-broker', neg(brokerShare));
    set('breakdown-fee', neg(fee));
    set('breakdown-net', usd(net));
    set('seller-payoff', neg(payoff));
    set('commission-net', usd(net));
    set('selling-cost', usd(sellingCost));
    set('seller-net-output', usd(sellerNet));
    set('primary-result', usd(mode === 'quick' ? total : mode === 'agent' ? net : sellerNet));
    set('sticky-value', usd(mode === 'quick' ? total : mode === 'agent' ? net : sellerNet));
    set('quick-price', usd(price)); set('quick-rate', rate + '%');
    set('quick-formula', usd(price) + ' × ' + rate + '% = ' + usd(total));
    set('seller-price', usd(price)); set('seller-commission', neg(total));
    set('seller-other', neg(otherCosts));

    set('lg-fee', usd(feeDeduction));
    set('lg-broker', usd(brokerShare));
    setVisible('lg-item-fee', feeDeduction > 0);
    setVisible('lg-item-yours', yourShare > 0);
    setVisible('lg-item-broker', brokerShare > 0);
    setVisible('breakdown-deductions-row', feeDeduction > 0);
    if (feeDeduction > 0) set('breakdown-deductions', neg(feeDeduction));
    // Retain the other side in the graphic so one-side allocations sum to 100%.
    set('other-side', usd(otherSide));
    setVisible('lg-item-other', otherSide > 0);
    var showChart = total > 0;
    set('split-caption', showChart ? 'Allocation of gross commission before the transaction fee' : 'No split graphic for zero commission.');

    if (showChart) {
      setWidth('bd-referral-franchise', (feeDeduction / total) * 100);
      setWidth('bd-yours', (yourShare / total) * 100);
      setWidth('bd-broker', (brokerShare / total) * 100);
      setWidth('bd-other', (otherSide / total) * 100);
    } else {
      setWidth('bd-referral-franchise', 0);
      setWidth('bd-yours', 0); setWidth('bd-broker', 0);
      setWidth('bd-other', 0);
    }
    report = makeReport(price, rate, totalRate, total, feeDeduction, listingSide, buyerSide,
      yourSideGross, yourShare, brokerShare, fee, net, otherCosts, payoff, sellerNet);
    set('print-report', report);
  }

  function makeReport(price, rate, totalRate, total, feeDeduction, listingSide, buyerSide,
    yourSideGross, yourShare, brokerShare, fee, net, otherCosts, payoff, sellerNet) {
    var names = { quick: 'Quick Commission', agent: 'Agent Earnings', seller: 'Seller Proceeds' };
    var rateLabel = mode === 'agent' && role() !== 'both' ? 'Your side commission rate' : 'Total commission rate';
    var lines = ['Real Estate Commission Calculator — ' + names[mode],
      'Property sale price: ' + usd(price), rateLabel + ': ' + rate + '%',
      mode === 'agent' && role() !== 'both' ? 'Derived total commission rate: ' + totalRate + '%' : '',
      'Total commission: ' + usd(total),
      mode === 'quick' ? 'Total commission = Sale price × Commission rate' : ''];
    lines = lines.filter(Boolean);
    if (mode === 'agent') {
      lines.push('Role: ' + { listing: 'Listing agent (1 side)', buyer: 'Buyer agent (1 side)', both: 'Both sides' }[role()]);
      if (role() !== 'both') lines.push('Listing side allocation: ' + num('listing-share') + '%');
      lines.push('Agent split: ' + num('agent-split') + '%',
        'Referral / franchise fee (' + num('referral-franchise-fee') + '% of your gross side): ' + neg(feeDeduction),
        'Listing side after fees: ' + usd(listingSide), 'Buyer side after fees: ' + usd(buyerSide),
        'Your gross side commission: ' + usd(yourSideGross), 'Your share before transaction fee: ' + usd(yourShare),
        'Brokerage share on your side: ' + usd(brokerShare), 'Transaction fee: ' + neg(fee),
        'Your estimated net commission: ' + usd(net),
        'Order: calculate your gross side; deduct the referral / franchise fee; apply the agent split; subtract the transaction fee.',
        'Before personal taxes and additional business expenses. Team splits and broker caps are not included.');
    } else if (mode === 'seller') {
      lines.push('Other closing costs (' + num('other-closing-costs') + '% of price): ' + usd(otherCosts),
        'Mortgage payoff: ' + neg(payoff), 'Estimated seller proceeds: ' + usd(sellerNet),
        'Assumes the entire entered commission is deducted from seller proceeds. Payment arrangements vary by agreement.',
        'Sale price − entered commission − other closing costs − mortgage payoff.',
        'Not a complete settlement statement or taxable profit estimate; other selling expenses and taxes may apply.');
    } else lines.push('Gross commission only; no agent-side fees or seller deductions apply.');
    lines.push('Example rates are illustrative. Commission rates are negotiable and not set by law.',
      'Estimates only, not financial advice.');
    return lines.join('\n');
  }

  function setInputValue(id, value) {
    var input = document.getElementById(id);
    if (!input || value === null) return;
    input.value = String(value);
    if (id === 'sale-price') formatSalePrice(input);
    var slider = document.getElementById(id + '-slider');
    var config = sliderDefaults[id];
    if (slider && config) {
      var numericValue = Number(value);
      slider.max = String(Math.max(config.max, numericValue));
      slider.step = String(config.step);
      slider.value = String(numericValue);
      updateSliderMax(id);
    }
  }

  function scrollToCalculator() {
    var target = document.getElementById('calculator-layout');
    if (!target || !target.scrollIntoView) return;
    var behavior = 'smooth';
    if (typeof window !== 'undefined' && window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches) behavior = 'auto';
    target.scrollIntoView({ behavior: behavior, block: 'start' });
  }

  function applyCalculatorPreset(button) {
    var presetMode = button.getAttribute('data-mode') || 'quick';
    mode = presetMode === 'agent' || presetMode === 'seller' ? presetMode : 'quick';
    setInputValue('sale-price', button.getAttribute('data-price'));
    setInputValue('commission-rate', button.getAttribute('data-rate'));
    setInputValue('agent-role', button.getAttribute('data-agent-role'));
    setInputValue('agent-split', button.getAttribute('data-agent-split'));
    setInputValue('listing-share', button.getAttribute('data-listing-share'));
    setInputValue('referral-franchise-fee', button.getAttribute('data-referral-franchise-fee'));
    setInputValue('transaction-fee', button.getAttribute('data-transaction-fee'));
    setInputValue('other-closing-costs', button.getAttribute('data-other-closing-costs'));
    setInputValue('mortgage-payoff', button.getAttribute('data-mortgage-payoff'));
    if (button.getAttribute('data-open-advanced') === 'true') {
      var advanced = document.getElementById('advanced-fees');
      if (advanced) advanced.open = true;
    }
    run();
    scrollToCalculator();
  }

  function updateBrokerSplit(agentPercent) {
    var brokerPercent = 100 - agentPercent;
    var grossSide = 13500;
    setWidth('broker-agent-bar', agentPercent);
    setWidth('broker-broker-bar', brokerPercent);
    var agentValue = usd(grossSide * agentPercent / 100);
    var brokerValue = usd(grossSide * brokerPercent / 100);
    set('broker-agent-readout', 'Agent: ' + agentValue + (agentPercent === 100 ? '*' : '') + ' (' + agentPercent + '%)');
    set('broker-broker-readout', 'Broker: ' + brokerValue + (agentPercent === 100 ? '*' : '') + ' (' + brokerPercent + '%)');
    var track = document.getElementById('broker-split-track');
    if (track && track.setAttribute) track.setAttribute('aria-label', agentPercent + '% agent share and ' + brokerPercent + '% broker share');
    document.querySelectorAll('[data-broker-split]').forEach(function (button) {
      var active = Number(button.getAttribute('data-broker-split')) === agentPercent;
      if (button.setAttribute) button.setAttribute('aria-pressed', String(active));
      if (active) set('broker-profile', button.getAttribute('data-profile') || '');
    });
  }

  ['quick', 'agent', 'seller'].forEach(function (name) {
    var button = document.getElementById('mode-' + name);
    if (button) button.addEventListener('click', function () { mode = name; run(); });
  });
  var resetBtn = document.getElementById('reset-calculator');
  if (resetBtn) resetBtn.addEventListener('click', function () {
    Object.keys(defaults).forEach(function (id) {
      var input = document.getElementById(id), slider = document.getElementById(id + '-slider');
      if (input) input.value = String(defaults[id]);
      if (slider) {
        slider.max = String(sliderDefaults[id].max);
        slider.step = String(sliderDefaults[id].step);
        slider.value = String(defaults[id]);
      }
    });
    var roleInput = document.getElementById('agent-role');
    if (roleInput) roleInput.value = 'listing';
    formatSalePrice(document.getElementById('sale-price'));
    updateSliderMax('sale-price');
    updateSliderMax('commission-rate');
    ['advanced-fees', 'calculation-breakdown'].forEach(function (id) {
      var section = document.getElementById(id);
      if (section) section.open = false;
    });
    mode = 'quick'; run();
    set('copy-note', 'Defaults restored. No optional fees applied.');
  });

  var salePriceInput = document.getElementById('sale-price');
  if (salePriceInput) {
    salePriceInput.addEventListener('input', function () { formatSalePrice(salePriceInput); });
    formatSalePrice(salePriceInput);
  }
  rateChips.forEach(function (choice) {
    var chip = document.getElementById(choice.id);
    if (chip) chip.addEventListener('click', function () {
      var rateInput = document.getElementById('commission-rate');
      var rateSlider = document.getElementById('commission-rate-slider');
      if (rateInput) rateInput.value = String(choice.rate);
      if (rateSlider) {
        rateSlider.max = String(Math.max(sliderDefaults['commission-rate'].max, choice.rate));
        rateSlider.value = String(choice.rate);
      }
      updateSliderMax('commission-rate');
      run();
    });
  });
  document.querySelectorAll('[data-calculator-preset]').forEach(function (button) {
    button.addEventListener('click', function () { applyCalculatorPreset(button); });
  });
  document.querySelectorAll('[data-broker-split]').forEach(function (button) {
    button.addEventListener('click', function () {
      updateBrokerSplit(Number(button.getAttribute('data-broker-split')));
    });
  });
  document.querySelectorAll('.commission-faq-toggle').forEach(function (button) {
    button.addEventListener('click', function () {
      var expanded = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(expanded));
      var answer = document.getElementById(button.getAttribute('aria-controls'));
      if (answer) answer.hidden = !expanded;
    });
  });
  document.querySelectorAll('#commission-form input').forEach(function (input) {
    input.addEventListener('input', run);
  });
  var roleEl = document.getElementById('agent-role');
  if (roleEl) roleEl.addEventListener('change', run);
  // Slider sync by delegation on the form (keeps the per-input listeners above intact).
  form.addEventListener('input', function (e) {
    var t = e && e.target;
    if (!t || !t.id) return;
    if (t.type === 'range') {
      var numEl = document.getElementById(t.id.replace(/-slider$/, ''));
      if (numEl) {
        numEl.value = t.value;
        if (numEl.id === 'sale-price') formatSalePrice(numEl);
      }
      run();
    } else if (t.type === 'number' || t.id === 'sale-price') {
      var slider = document.getElementById(t.id + '-slider');
      if (slider) {
        var v = Number(String(t.value).replace(/,/g, ''));
        var config = sliderDefaults[t.id];
        var maxInput = t.id === 'sale-price' ? 1e12 : Number(t.max);
        if (t.value !== '' && valid(v, 0, maxInput)) {
          // Keep valid typed prices/rates synchronized beyond the initial
          // slider range and at finer precision, without changing the input.
          slider.max = String(Math.max(config.max, v));
          var steps = v / config.step;
          slider.step = Math.abs(steps - Math.round(steps)) < 1e-8 ? String(config.step) : 'any';
          slider.value = String(v);
          updateSliderMax(t.id);
        }
      }
    }
  });
  function copyResults() {
    if (!estimateValid) return;
    var text = report;
    var done = function (ok) {
      set('copy-note', ok ? 'Results copied.' : 'Copy is not available in this browser — use Print instead.');
    };
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        var p = navigator.clipboard.writeText(text);
        if (p && p.then) p.then(function () { done(true); }, function () { done(false); });
        else done(true);
      } else done(false);
    } catch (err) { done(false); }
  }
  var copyBtn = document.getElementById('copy-results');
  if (copyBtn) copyBtn.addEventListener('click', function () {
    copyResults();
  });
  var printBtn = document.getElementById('print-results');
  if (printBtn) printBtn.addEventListener('click', function () {
    if (estimateValid && typeof window !== 'undefined' && window.print) window.print();
  });
  updateBrokerSplit(70);
  run();
})();
