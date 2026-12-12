(function () {
  'use strict';
  var form = document.getElementById('absorption-rate-form');
  if (!form) return;
  function el(id) { return document.getElementById(id); }
  function raw(id) { var e = el(id); if (!e || e.value === '' || e.value === null || typeof e.value === 'undefined') return NaN; var n = parseFloat(e.value); return isNaN(n) ? NaN : n; }
  function set(id, text) { var e = el(id); if (e) e.textContent = text; }
  function num(v) { return (Math.round(v * 10) / 10).toLocaleString('en-US'); }
  function compute() {
    var listings = raw('active-listings');
    var sales = raw('closed-sales');
    var period = raw('period-months');
    var valid = !isNaN(listings) && !isNaN(sales) && !isNaN(period) && listings > 0 && sales >= 0 && period > 0;
    var pace = valid ? sales / period : 0;
    var rate = valid ? pace / listings * 100 : 0;
    return {
      valid: valid, listings: listings, sales: sales, period: period,
      pace: pace, rate: rate,
      supply: pace > 0 ? listings / pace : null,
      need15: listings * 0.15, need20: listings * 0.20
    };
  }
  function seg(id, share) { var e = el(id); if (e && e.style) e.style.width = Math.max(0, Math.min(100, share)) + '%'; }
  function marketType(rate) { return rate >= 20 ? "Seller's edge" : rate >= 15 ? 'Balanced' : "Buyer's"; }
  function run() {
    var r = compute();
    var banner = el('warning-banner');
    if (!r.valid) {
      set('absorption-value', '—');
      set('sticky-value', '—');
      set('absorption-verdict', 'Enter active listings, closed sales and the period');
      set('absorption-sub', 'The absorption rate appears once listings and period are above zero.');
      ['row-pace', 'row-supply', 'row-needed-20', 'row-supply-total', 'tile-supply', 'tile-pace', 'tile-balanced-floor', 'tile-market-type'].forEach(function (id) { set(id, '—'); });
      if (banner) banner.hidden = true;
      seg('seg-1', 0); seg('seg-2', 0); seg('seg-3', 0);
      set('validation-note', 'Active listings and period length must be above zero; closed sales can be zero.');
      return;
    }
    set('validation-note', '');
    var headline = r.rate.toFixed(2) + '%';
    set('absorption-value', headline);
    set('sticky-value', headline);
    var supplyText = r.supply === null ? '—' : r.supply.toFixed(1);
    var verdict;
    if (Math.abs(r.rate - 20) < 0.005) {
      verdict = "At the seller's-market threshold (about 20% / 5 months of supply)";
    } else if (r.rate > 20) {
      verdict = "Seller's market — above the 20% threshold (" + supplyText + ' months of supply)';
    } else if (r.rate >= 15) {
      verdict = 'Balanced market — between 15% and 20% (' + supplyText + ' months of supply)';
    } else if (r.supply === null) {
      verdict = "Buyer's market — no closed sales in the period, so supply is not being absorbed";
    } else {
      verdict = "Buyer's market — below the 15% balanced floor (" + supplyText + ' months of supply)';
    }
    set('absorption-verdict', verdict);
    set('absorption-sub', num(r.sales) + ' closed sales over ' + num(r.period) + (r.period === 1 ? ' month' : ' months') + ' = ' + num(r.pace) + ' sales a month against ' + num(r.listings) + ' active listings.');
    set('row-pace', num(r.pace) + '/month');
    set('row-supply', supplyText);
    set('row-needed-20', num(r.need20) + '/month');
    set('row-supply-total', supplyText);
    if (banner) banner.hidden = !(r.rate < 15);
    seg('seg-1', Math.min(r.rate, 100));
    seg('seg-2', Math.max(0, Math.min(20 - r.rate, 100 - Math.min(r.rate, 100))));
    seg('seg-3', Math.max(0, 100 - Math.min(r.rate, 100) - Math.max(0, Math.min(20 - r.rate, 100 - Math.min(r.rate, 100)))));
    set('tile-supply', supplyText);
    set('tile-pace', num(r.pace) + '/mo');
    set('tile-balanced-floor', num(r.need15) + '/mo');
    set('tile-market-type', marketType(r.rate));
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
      var text = 'Absorption Rate Calculator — absorption rate ' + r.rate.toFixed(2) + '% per month (' + marketType(r.rate) + '), sales pace ' + num(r.pace) + '/month, months of supply ' + (r.supply === null ? '—' : r.supply.toFixed(1)) + ', from ' + num(r.listings) + ' active listings and ' + num(r.sales) + ' closed sales over ' + num(r.period) + ' months.';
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
