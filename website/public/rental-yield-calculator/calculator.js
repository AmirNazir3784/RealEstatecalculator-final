/* Rental Yield Calculator: gross yield = annual rent / price; net yield =
   NOI / price, where NOI = effective income (gross rent minus vacancy, plus
   other income) minus operating expenses. Financing is deliberately
   excluded — the same convention as the Cap Rate Calculator, whose engine
   this mirrors. The rent-needed rows solve the same equations backwards. */
(function () {
  var form = document.querySelector('#rental-yield-form');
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
  function usd(n) {
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function usd0(n) {
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function pct(n) {
    return n.toFixed(2) + '%';
  }
  function valid(v, min, max) {
    return Number.isFinite(v) && v >= min && v <= max;
  }
  var OUTPUTS = ['gross-yield', 'yield-verdict', 'annual-rent', 'vacancy-loss',
    'total-expenses', 'row-noi',
    'rent-for-5', 'rent-for-6', 'rent-for-7'];
  function verdictFor(net) {
    if (net < 0) return 'Negative — expenses exceed the rent.';
    if (net < 3) return 'Low — thin income for the price.';
    if (net < 5) return 'Modest — below the market middle.';
    if (net < 7) return 'Solid — a strong residential yield.';
    return 'Strong — check the risk behind it.';
  }
  function run() {
    var price = num('property-price');
    var rent = num('monthly-rent');
    var vacancy = num('vacancy-rate');
    var other = num('other-income');
    var tax = num('property-tax');
    var ins = num('home-insurance');
    var maint = num('maintenance-cost');
    var mgmtRate = num('management-rate');
    var hoa = num('hoa-other');
    var ok = valid(price, 0, 1e12) && price > 0 && valid(rent, 0, 1e12) &&
      valid(vacancy, 0, 100) && valid(other, 0, 1e12) && valid(tax, 0, 1e12) &&
      valid(ins, 0, 1e12) && valid(maint, 0, 1e12) && valid(mgmtRate, 0, 100) &&
      valid(hoa, 0, 1e12);
    var required = ['property-price', 'monthly-rent', 'vacancy-rate', 'other-income',
      'property-tax', 'home-insurance', 'maintenance-cost', 'management-rate', 'hoa-other'];
    for (var ri = 0; ri < required.length; ri++) {
      var rel = document.getElementById(required[ri]);
      if (!rel || rel.value === '') { ok = false; break; }
    }
    if (!ok) {
      set('net-yield', price === 0 ? 'Enter a price above $0' : 'Check inputs');
      OUTPUTS.forEach(function (id) { set(id, '—'); });
      set('validation-note', 'Check the values: price above $0, rates 0–100%, amounts 0 or more, and no field left empty.');
      set('sticky-value', '—');
      hideRow('result-body', true); hideRow('result-empty', false);
      return;
    }
    set('validation-note', '');
    hideRow('result-body', false); hideRow('result-empty', true);
    var gross = rent * 12;
    var vacancyLoss = gross * vacancy / 100;
    var effective = gross - vacancyLoss + other;
    var mgmt = effective * mgmtRate / 100;
    var fixed = tax + ins + maint + hoa;
    var expenses = fixed + mgmt;
    var noi = effective - expenses;
    var grossYield = gross / price * 100;
    var netYield = noi / price * 100;
    set('net-yield', pct(netYield));
    set('yield-verdict', verdictFor(netYield));
    set('gross-yield', pct(grossYield));
    set('annual-rent', usd(gross));
    set('vacancy-loss', usd(vacancyLoss));
    set('total-expenses', usd(expenses));
    set('row-noi', usd(noi));
    if (gross > 0) {
      setWidth('seg-kept', Math.max(0, noi / gross * 100));
      setWidth('seg-vacancy', vacancyLoss / gross * 100);
      setWidth('seg-expenses', expenses / gross * 100);
    }
    // Rent needed for a target net yield: NOI = EGI*(1-mgmt%) - fixed, and
    // EGI = 12*rent*(1-vacancy%) + other. Solve for rent.
    function rentFor(targetPct) {
      var targetNoi = price * targetPct / 100;
      var egiNeeded = (targetNoi + fixed) / (1 - mgmtRate / 100);
      var rentNeeded = (egiNeeded - other) / (12 * (1 - vacancy / 100));
      return rentNeeded > 0 ? usd0(rentNeeded) + '/mo' : '—';
    }
    set('rent-for-5', rentFor(5));
    set('rent-for-6', rentFor(6));
    set('rent-for-7', rentFor(7));
    set('sticky-value', pct(netYield));
    var cta = document.getElementById('ry-cap-cta');
    if (cta && price > 0) {
      cta.setAttribute('href', '../cap-rate-calculator/?price=' + Math.round(price) + '&rent=' + Math.round(rent) + '&vacancy=' + vacancy + '&other=' + Math.round(other) + '&tax=' + Math.round(tax) + '&insurance=' + Math.round(ins) + '&maintenance=' + Math.round(maint) + '&mgmt=' + mgmtRate + '&hoa=' + Math.round(hoa));
    }
  }
  document.querySelectorAll('#rental-yield-form input').forEach(function (input) {
    input.addEventListener('input', run);
  });
  function copyResults() {
    var pairs = [['Net rental yield', 'net-yield'], ['Gross yield', 'gross-yield'],
      ['Annual rent (gross)', 'annual-rent'], ['Vacancy loss', 'vacancy-loss'],
      ['Operating expenses', 'total-expenses'], ['Net operating income', 'row-noi']];
    var lines = ['Rental Yield Calculator'];
    pairs.forEach(function (pair) {
      var el = document.getElementById(pair[1]);
      if (el) lines.push(pair[0] + ': ' + el.textContent);
    });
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
  /* Quick Yield / Full Breakdown modes + expense presets (2026-12): the
     essentials (price, rent, vacancy) are shared by both modes; the modes
     only switch the expense area. Quick shows one-tap presets that write
     typical rates into the same itemised fields Full Breakdown edits, so
     there is one engine and one source of truth. Preset rates scale with
     the property price; "typical" reproduces this page's long-standing
     defaults at the sample price ($3,000 tax / $1,800 insurance / $1,500
     maintenance / 8% management on $300,000). */
  var mode = 'quick';
  var activePreset = 'typical';
  var PRESETS = {
    typical: { label: 'Typical preset', tax: 0.010, ins: 0.006, maint: 0.005, mgmt: 8, hoa: 0 },
    low: { label: 'Low-cost preset', tax: 0.007, ins: 0.004, maint: 0.0025, mgmt: 0, hoa: 0 },
    high: { label: 'High-cost / HOA preset', tax: 0.013, ins: 0.008, maint: 0.010, mgmt: 10, hoa: 2400 },
    none: { label: 'No expenses', tax: 0, ins: 0, maint: 0, mgmt: 0, hoa: 0 }
  };
  var PRESET_NAMES = ['typical', 'low', 'high', 'none'];
  var MONEY_IDS = ['property-price', 'monthly-rent', 'other-income',
    'property-tax', 'home-insurance', 'maintenance-cost', 'hoa-other'];
  function formatMoney(el) {
    var raw = String(el.value).replace(/,/g, '').trim();
    if (raw === '' || !Number.isFinite(Number(raw))) return;
    var parts = raw.split('.');
    parts[0] = Number(parts[0]).toLocaleString('en-US');
    el.value = parts.join('.');
  }
  MONEY_IDS.forEach(function (id) {
    var el = document.getElementById(id);
    if (el && el.addEventListener) el.addEventListener('blur', function () { formatMoney(el); });
  });
  function setInput(id, value) {
    var el = document.getElementById(id);
    if (el) { el.value = String(value); if (MONEY_IDS.indexOf(id) !== -1) formatMoney(el); }
  }
  function press(id, on) {
    var button = document.getElementById(id);
    if (button && button.setAttribute) button.setAttribute('aria-pressed', String(!!on));
  }
  function expenseTotal() {
    var gross = num('monthly-rent') * 12;
    var effective = gross - gross * num('vacancy-rate') / 100 + num('other-income');
    return num('property-tax') + num('home-insurance') + num('maintenance-cost') +
      num('hoa-other') + effective * num('management-rate') / 100;
  }
  function updateSummary() {
    var label = activePreset === 'custom' ? 'Custom expenses' : PRESETS[activePreset].label;
    set('preset-summary', label + ': ' + usd(expenseTotal()) + ' per year — switch to Full Breakdown to itemise every cost.');
  }
  function applyPreset(name) {
    var preset = PRESETS[name];
    if (!preset) return;
    activePreset = name;
    var price = num('property-price');
    setInput('property-tax', Math.round(price * preset.tax));
    setInput('home-insurance', Math.round(price * preset.ins));
    setInput('maintenance-cost', Math.round(price * preset.maint));
    setInput('management-rate', preset.mgmt);
    setInput('hoa-other', preset.hoa);
    PRESET_NAMES.forEach(function (n) { press('preset-' + n, n === name); });
    updateSummary();
  }
  function setMode(next) {
    mode = next;
    press('mode-quick', mode === 'quick');
    press('mode-full', mode === 'full');
    hideRow('expenses-quick', mode !== 'quick');
    hideRow('expenses-full', mode !== 'full');
    set('mode-helper', mode === 'quick'
      ? 'Essentials plus typical expenses — the fast answer.'
      : 'Itemised expenses — the exact net yield.');
    if (mode === 'quick' && activePreset !== 'custom') applyPreset(activePreset);
    run();
  }
  [['mode-quick', 'quick'], ['mode-full', 'full']].forEach(function (pair) {
    var button = document.getElementById(pair[0]);
    if (button && button.addEventListener) {
      button.addEventListener('click', function () { setMode(pair[1]); });
    }
  });
  PRESET_NAMES.forEach(function (name) {
    var button = document.getElementById('preset-' + name);
    if (button && button.addEventListener) {
      button.addEventListener('click', function () { applyPreset(name); run(); });
    }
  });
  var priceInput = document.getElementById('property-price');
  if (priceInput && priceInput.addEventListener) {
    priceInput.addEventListener('input', function () {
      if (mode === 'quick' && activePreset !== 'custom') { applyPreset(activePreset); run(); }
    });
  }
  ['monthly-rent', 'vacancy-rate', 'other-income'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el && el.addEventListener) el.addEventListener('input', updateSummary);
  });
  ['property-tax', 'home-insurance', 'maintenance-cost', 'management-rate', 'hoa-other'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el && el.addEventListener) {
      el.addEventListener('input', function () {
        if (activePreset !== 'custom') {
          activePreset = 'custom';
          PRESET_NAMES.forEach(function (n) { press('preset-' + n, false); });
        }
        updateSummary();
      });
    }
  });
  applyPreset('typical');
  setMode('quick');
})();
