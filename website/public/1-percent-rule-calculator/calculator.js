(function () {
  'use strict';
  var form = document.getElementById('1-percent-rule-form');
  if (!form) return;
  function el(id) { return document.getElementById(id); }
  function raw(id) { var e = el(id); if (!e || e.value === '' || e.value === null || typeof e.value === 'undefined') return NaN; var n = parseFloat(e.value); return isNaN(n) ? NaN : n; }
  function set(id, text) { var e = el(id); if (e) e.textContent = text; }
  function usd(v) { return (v < 0 ? '-$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US'); }
  function pct(v) { return (Math.round(v * 100) / 100).toString() + '%'; }
  function compute() {
    var price = raw('purchase-price');
    var repairs = raw('initial-repairs');
    var rent = raw('monthly-rent');
    var target = raw('target-ratio');
    var valid = !isNaN(price) && !isNaN(repairs) && !isNaN(rent) && !isNaN(target) && price > 0 && repairs >= 0 && rent >= 0 && target > 0;
    var allIn = valid ? price + repairs : 0;
    return {
      valid: valid && allIn > 0, price: price, repairs: repairs, rent: rent, target: target,
      allIn: allIn,
      ratio: allIn > 0 ? rent / allIn * 100 : 0,
      priceOnly: price > 0 ? rent / price * 100 : 0,
      rentNeeded: allIn * target / 100,
      shortfall: allIn * target / 100 - rent,
      maxPrice: target > 0 ? rent / (target / 100) : 0,
      grossYield: allIn > 0 ? rent * 12 / allIn * 100 : 0,
      grm: rent > 0 ? allIn / (rent * 12) : 0
    };
  }
  function seg(id, share) { var e = el(id); if (e && e.style) e.style.width = Math.max(0, Math.min(100, share)) + '%'; }
  function run() {
    var r = compute();
    var banner = el('warning-banner');
    if (!r.valid) {
      set('rule-value', '—');
      set('sticky-value', '—');
      set('rule-verdict', 'Enter the purchase price and monthly rent');
      set('rule-sub', 'The rent-to-price ratio appears once the price is above zero.');
      ['row-all-in', 'row-rent-needed', 'row-shortfall', 'row-max-price', 'tile-price-only', 'tile-gross-yield', 'tile-grm', 'tile-rent-needed'].forEach(function (id) { set(id, '—'); });
      if (banner) banner.hidden = true;
      seg('seg-1', 0); seg('seg-2', 0); seg('seg-3', 0);
      set('validation-note', 'Purchase price and target ratio must be above zero.');
      return;
    }
    set('validation-note', '');
    var headline = r.ratio.toFixed(2) + '%';
    set('rule-value', headline);
    set('sticky-value', headline);
    var verdict;
    if (r.ratio >= r.target) {
      verdict = 'Passes the ' + pct(r.target) + ' rule — still run the full numbers';
    } else if (r.ratio >= r.target * 0.8) {
      verdict = 'Near miss — below the ' + pct(r.target) + ' rule, run the full numbers';
    } else {
      verdict = 'Below the ' + pct(r.target) + ' rule — rent is well short of the target';
    }
    set('rule-verdict', verdict);
    set('rule-sub', usd(r.rent) + ' a month on a ' + usd(r.allIn) + ' all-in cost (' + usd(r.price) + ' price + ' + usd(r.repairs) + ' repairs).');
    set('row-all-in', usd(r.allIn));
    set('row-rent-needed', usd(r.rentNeeded));
    set('row-shortfall', usd(r.shortfall));
    set('row-max-price', usd(r.maxPrice));
    if (banner) banner.hidden = !(r.ratio < r.target);
    seg('seg-1', r.price / r.allIn * 100);
    seg('seg-2', r.repairs / r.allIn * 100);
    seg('seg-3', 0);
    set('tile-price-only', r.priceOnly.toFixed(2) + '%');
    set('tile-gross-yield', r.grossYield.toFixed(2) + '%');
    set('tile-grm', r.rent > 0 ? r.grm.toFixed(2) : '—');
    set('tile-rent-needed', usd(r.rentNeeded));
  }
  if (form.addEventListener) {
    form.addEventListener('input', run);
    form.addEventListener('submit', function (e) { if (e && e.preventDefault) e.preventDefault(); });
  }
  run();
  var copyBtn = el('copy-results');
  if (copyBtn && copyBtn.addEventListener) {
    copyBtn.addEventListener('click', function () {
      var r = compute();
      if (!r.valid) { set('copy-note', 'Enter your details first, then copy the results.'); return; }
      var text = '1% Rule Calculator — rent-to-price ratio ' + r.ratio.toFixed(2) + '% all-in (' + r.priceOnly.toFixed(2) + '% price-only) against a ' + pct(r.target) + ' target. Rent ' + usd(r.rent) + '/month on ' + usd(r.allIn) + ' all-in; rent needed ' + usd(r.rentNeeded) + ', shortfall ' + usd(r.shortfall) + '/month, max all-in price ' + usd(r.maxPrice) + '. Gross annual yield ' + r.grossYield.toFixed(2) + '%, GRM ' + (r.rent > 0 ? r.grm.toFixed(2) : '—') + '.';
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        var p = navigator.clipboard.writeText(text);
        if (p && p.then) p.then(function () { set('copy-note', 'Results copied.'); });
      }
    });
  }
  var printBtn = el('print-results');
  if (printBtn && printBtn.addEventListener) {
    printBtn.addEventListener('click', function () {
      if (typeof window !== 'undefined' && window.print) window.print();
    });
  }
})();
