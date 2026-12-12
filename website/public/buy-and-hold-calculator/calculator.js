(function () {
  'use strict';
  var form = document.getElementById('buy-and-hold-form');
  if (!form) return;
  function el(id) { return document.getElementById(id); }
  function raw(id) { var e = el(id); return e ? parseFloat(e.value) : NaN; }
  function num(id) { var n = raw(id); return isNaN(n) ? 0 : n; }
  function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }
  function set(id, text) { var e = el(id); if (e) e.textContent = text; }
  function usd(v) { return (v < 0 ? '−$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US'); }
  function pct(v) { return isFinite(v) ? v.toFixed(2) + '%' : '—'; }
  function seg(id, part, total) {
    var e = el(id);
    if (e && e.style) e.style.width = (total > 0 ? clamp(part, 0, total) / total * 100 : 0) + '%';
  }
  function compute() {
    var price = raw('purchase-price');
    var years = raw('years-held');
    var downPct = clamp(num('down-pct'), 0, 100);
    var upfront = Math.max(num('closing-repairs'), 0);
    var ratePct = clamp(num('interest-rate'), 0, 100);
    var termYears = Math.max(num('loan-term'), 0);
    var monthlyCf = num('monthly-cash-flow');
    var appreciationPct = clamp(num('appreciation-pct'), -100, 100);
    var sellingPct = clamp(num('selling-costs-pct'), 0, 100);
    var valid = !isNaN(price) && price > 0 && !isNaN(years) && years > 0;
    price = valid ? price : 0;
    years = valid ? years : 0;
    var loan = price * (1 - downPct / 100);
    var invested = price * downPct / 100 + upfront;
    var monthlyRate = ratePct / 100 / 12;
    var termMonths = Math.round(termYears * 12);
    var payment = 0;
    if (loan > 0 && termMonths > 0) {
      payment = monthlyRate > 0
        ? loan * monthlyRate / (1 - Math.pow(1 + monthlyRate, -termMonths))
        : loan / termMonths;
    }
    var monthsHeld = Math.min(Math.round(years * 12), termMonths > 0 ? termMonths : Math.round(years * 12));
    var balance = loan;
    if (loan > 0 && termMonths > 0) {
      if (monthsHeld >= termMonths) balance = 0;
      else if (monthlyRate > 0) {
        balance = loan * Math.pow(1 + monthlyRate, monthsHeld) -
          payment * ((Math.pow(1 + monthlyRate, monthsHeld) - 1) / monthlyRate);
      } else {
        balance = Math.max(loan - payment * monthsHeld, 0);
      }
    }
    var paydown = loan - balance;
    var cumulativeCf = monthlyCf * 12 * years;
    var valueAtSale = price * Math.pow(1 + appreciationPct / 100, years);
    var equity = valueAtSale - balance;
    var sellingCosts = valueAtSale * sellingPct / 100;
    var proceeds = equity - sellingCosts;
    var profit = cumulativeCf + proceeds - invested;
    var totalRoi = invested > 0 ? profit / invested * 100 : NaN;
    var annualised = invested > 0 && years > 0 && 1 + profit / invested > 0
      ? (Math.pow(1 + profit / invested, 1 / years) - 1) * 100 : NaN;
    return {
      valid: valid, price: price, years: years, loan: loan, payment: payment,
      invested: invested, cumulativeCf: cumulativeCf, valueAtSale: valueAtSale,
      balance: balance, paydown: paydown, equity: equity, sellingCosts: sellingCosts,
      proceeds: proceeds, profit: profit, totalRoi: totalRoi, annualised: annualised,
      appreciationPct: appreciationPct, upfront: upfront
    };
  }
  function run() {
    var r = compute();
    var banner = el('warning-banner');
    if (!r.valid || r.invested <= 0) {
      set('profit-value', '—');
      set('sticky-value', '—');
      set('profit-verdict', 'Enter a purchase price and years held to see your estimate');
      set('profit-sub', 'The profit build-up appears as soon as both are above zero.');
      ['row-cash-flow', 'row-proceeds', 'row-invested', 'row-profit',
       'tile-total-roi', 'tile-annualised', 'tile-equity', 'tile-value'].forEach(function (id) { set(id, '—'); });
      seg('seg-1', 0, 0); seg('seg-2', 0, 0); seg('seg-3', 0, 0);
      if (banner) banner.hidden = true;
      set('validation-note', 'Enter a purchase price and years held above zero to see your estimate.');
      return;
    }
    set('validation-note', '');
    set('profit-value', usd(r.profit));
    set('sticky-value', usd(r.profit));
    set('profit-verdict', pct(r.totalRoi) + ' total ROI · ' + pct(r.annualised) + ' a year on ' + usd(r.invested) + ' invested');
    set('profit-sub', usd(r.cumulativeCf) + ' cash flow + ' + usd(r.proceeds) +
      ' net sale proceeds − ' + usd(r.invested) + ' cash invested.');
    set('row-cash-flow', usd(r.cumulativeCf));
    set('row-proceeds', usd(r.proceeds));
    set('row-invested', usd(-r.invested));
    set('row-profit', usd(r.profit));
    // Bar: profit sources — cash flow, loan paydown, and appreciation net of
    // selling costs and upfront closing/repairs.
    var netAppreciation = (r.valueAtSale - r.price) - r.sellingCosts - r.upfront;
    var barTotal = Math.max(r.cumulativeCf, 0) + Math.max(r.paydown, 0) + Math.max(netAppreciation, 0);
    seg('seg-1', r.cumulativeCf, barTotal);
    seg('seg-2', r.paydown, barTotal);
    seg('seg-3', netAppreciation, barTotal);
    if (banner) banner.hidden = r.appreciationPct <= 5;
    set('tile-total-roi', pct(r.totalRoi));
    set('tile-annualised', pct(r.annualised));
    set('tile-equity', usd(r.equity));
    set('tile-value', usd(r.valueAtSale));
  }
  form.addEventListener('input', run);
  form.addEventListener('submit', function (e) { if (e && e.preventDefault) e.preventDefault(); });
  run();
  var copyBtn = el('copy-results');
  if (copyBtn && copyBtn.addEventListener) {
    copyBtn.addEventListener('click', function () {
      var r = compute();
      if (!r.valid || r.invested <= 0) { set('copy-note', 'Enter a purchase price and years held first.'); return; }
      var text = 'Buy and Hold Calculator — estimated total profit ' + usd(r.profit) + ' over ' + r.years +
        ' years (' + pct(r.totalRoi) + ' total ROI, ' + pct(r.annualised) + ' a year on ' + usd(r.invested) +
        ' invested; ' + usd(r.cumulativeCf) + ' cumulative cash flow, ' + usd(r.proceeds) +
        ' net sale proceeds, value at sale ' + usd(r.valueAtSale) + ').';
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        var done = function () {
          set('copy-note', 'Results copied.');
          if (typeof setTimeout !== 'undefined') setTimeout(function () { set('copy-note', ''); }, 2000);
        };
        var p = navigator.clipboard.writeText(text);
        if (p && p.then) p.then(done, function () { set('copy-note', 'Copy failed — select the figures manually.'); });
        else done();
      } else {
        set('copy-note', 'Copy is not available in this browser.');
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
