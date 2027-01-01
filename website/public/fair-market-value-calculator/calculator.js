(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const form = el('fair-market-value-form');
  const dollars = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD', maximumFractionDigits:0});
  const rate = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'});
  const put = (id, value) => { el(id).textContent = value; };
  const saleIds = [1, 2, 3];
  let useSales = false;
  let summary = '';

  function read(id, optional = false) {
    const input = el(id);
    const empty = input.value === '' && !input.validity?.badInput;
    const n = Number(input.value);
    const valid = empty ? optional : Number.isFinite(n) && !input.validity?.badInput
      && n >= Number(input.getAttribute('min')) && n <= Number(input.getAttribute('max'));
    input.setAttribute('aria-invalid', String(!valid));
    return valid ? n : NaN;
  }

  function comparableRate() {
    let count = 0, total = 0, incomplete = false;
    for (const i of saleIds) {
      const price = el('price-' + i), area = el('area-' + i);
      const unused = [price, area].every(field => field.value === '' && !field.validity?.badInput);
      const sold = read(price.id, unused);
      const size = read(area.id, unused);
      const unit = sold / size;
      if (Number.isFinite(unit)) {
        total += unit;
        count++;
        put('rate-' + i, rate.format(unit));
      } else {
        put('rate-' + i, '—');
        if (!unused) incomplete = true;
      }
    }
    const mean = !incomplete && count ? total / count : NaN;
    put('mean', mean ? rate.format(mean) : '—');
    put('sale-note', incomplete ? 'Complete both fields for each sale or clear the row. Use a positive price and at least 1 sq ft.'
      : !count ? 'Enter at least one sale or load the sample sales.'
      : count === 1 ? 'Based on one sale. Add another to compare.' : 'Equal weight across ' + count + ' sales.');
    return mean;
  }

  function render() {
    const area = read('living-area');
    const price = useSales ? comparableRate() : read('comp-price-per-sqft');
    const condition = read('condition-adjustment', true);
    const location = read('location-adjustment', true);
    const noi = read('annual-noi', true);
    const cap = read('cap-rate', !noi);
    const error = !area ? 'Enter a living area between 1 and 1,000,000 sq ft.'
      : !price ? (useSales ? '' : 'Enter a price per square foot between $0.01 and $100,000.')
      : !Number.isFinite(condition + location) ? 'Use adjustments between −50% and +50%.' : '';
    const valid = !error && !!price;
    const invalidRental = !Number.isFinite(noi) || (noi > 0 && !cap);
    if (noi > 0 && !cap) el('cap-rate').setAttribute('aria-invalid', 'true');
    const income = noi > 0 && cap > 0 ? noi / (cap / 100) : 0;
    const base = area * price;
    const adjusted = base * (1 + condition / 100);
    const estimate = adjusted * (1 + location / 100);
    const show = n => valid ? dollars.format(n) : '—';
    put('validation-note', error || (invalidRental ? 'Check rental income and use a cap rate above 0% and up to 100%.' : ''));
    put('copy-note', '');
    put('fmv-value', show(estimate));
    put('sticky-value', show(estimate));
    put('tile-base', show(base));
    put('row-condition', show(adjusted));
    put('row-location', show(estimate));
    put('tile-implied', valid ? rate.format(estimate / area) : '—');
    put('tile-range-low', show(estimate * .95));
    put('tile-range-high', show(estimate * 1.05));
    el('row-income-wrap').hidden = !valid || !income;
    put('row-income', income ? show(income) : '—');
    el('copy-results').disabled = el('print-results').disabled = !valid;
    summary = valid ? [
      'Estimated fair market value ' + show(estimate),
      'Fixed ±5% scenarios ' + show(estimate * .95) + ' to ' + show(estimate * 1.05),
      area + ' sq ft at ' + rate.format(price) + '/sq ft' + (useSales ? ' (average of comparable sales)' : ''),
      'Condition ' + condition + '%, location ' + location + '%. Adjusted ' + rate.format(estimate / area) + '/sq ft.',
      income ? 'Income approach ' + show(income) : '',
    ].filter(Boolean).join('\n') : '';
  }

  function mode(sales) {
    useSales = sales;
    el('sales').setAttribute('aria-pressed', String(sales));
    el('quick').setAttribute('aria-pressed', String(!sales));
    el('worksheet').hidden = el('average').hidden = !sales;
    el('direct-price').hidden = el('comp-price-per-sqft').disabled = sales;
    render();
  }
  el('quick').addEventListener('click', () => mode(false));
  el('sales').addEventListener('click', () => mode(true));
  el('sample').addEventListener('click', () => {
    const hasSales = saleIds.some(i => el('price-' + i).value || el('area-' + i).value);
    if (hasSales && !window.confirm('Replace your comparable sales with three examples?')) return;
    const sample = [[350000,1800],[375000,1900],[390000,2000]];
    for (const i of saleIds) {
      const [price, area] = sample[i - 1];
      el('price-' + i).value = price;
      el('area-' + i).value = area;
    }
    render();
  });
  form.addEventListener('input', render);
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('reset', () => {
    el('rental').open = false;
    queueMicrotask(() => mode(false));
  });
  el('copy-results').addEventListener('click', async () => {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(summary);
      put('copy-note', 'Results copied.');
    } catch {
      put('copy-note', 'Clipboard unavailable. Select and copy the results manually.');
    }
  });
  el('print-results').addEventListener('click', () => window.print());
  render();
})();
