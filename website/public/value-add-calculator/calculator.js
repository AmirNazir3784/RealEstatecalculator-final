(function () {
  'use strict';
  var form = document.getElementById('value-add-form');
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
    var capPct = raw('cap-rate-pct');
    var currentNoi = num('current-noi');
    var stabilisedNoi = num('stabilised-noi');
    var renovation = Math.max(num('renovation-budget'), 0);
    var carrying = Math.max(num('carrying-closing'), 0);
    var valid = !isNaN(price) && price > 0 && !isNaN(capPct) && capPct > 0;
    price = valid ? price : 0;
    capPct = valid ? capPct : 0;
    var capRate = capPct / 100;
    var addedNoi = stabilisedNoi - currentNoi;
    var valueCreated = capRate > 0 ? addedNoi / capRate : 0;
    var asIsValue = capRate > 0 ? currentNoi / capRate : 0;
    var stabilisedValue = capRate > 0 ? stabilisedNoi / capRate : 0;
    var allIn = price + renovation + carrying;
    var profit = stabilisedValue - allIn;
    var yieldOnCost = allIn > 0 ? stabilisedNoi / allIn * 100 : NaN;
    var spreadBps = isFinite(yieldOnCost) ? (yieldOnCost - capPct) * 100 : NaN;
    var entryCap = price > 0 ? currentNoi / price * 100 : NaN;
    return {
      valid: valid, price: price, capPct: capPct, currentNoi: currentNoi,
      stabilisedNoi: stabilisedNoi, renovation: renovation, carrying: carrying,
      addedNoi: addedNoi, valueCreated: valueCreated, asIsValue: asIsValue,
      stabilisedValue: stabilisedValue, allIn: allIn, profit: profit,
      yieldOnCost: yieldOnCost, spreadBps: spreadBps, entryCap: entryCap
    };
  }
  function run() {
    var r = compute();
    var banner = el('warning-banner');
    if (!r.valid) {
      set('value-created-value', '—');
      set('sticky-value', '—');
      set('value-add-verdict', 'Enter a purchase price and market cap rate to see your estimate');
      set('value-add-sub', 'The value build-up appears as soon as both are above zero.');
      ['row-added-noi', 'row-stabilised-value', 'row-all-in', 'row-profit',
       'tile-yield-on-cost', 'tile-spread', 'tile-entry-cap', 'tile-stabilised-value']
        .forEach(function (id) { set(id, '—'); });
      seg('seg-1', 0, 0); seg('seg-2', 0, 0); seg('seg-3', 0, 0);
      if (banner) banner.hidden = true;
      set('validation-note', 'Enter a purchase price and a market cap rate above zero to see your estimate.');
      return;
    }
    set('validation-note', '');
    set('value-created-value', usd(r.valueCreated));
    set('sticky-value', usd(r.valueCreated));
    set('value-add-verdict', 'Profit ' + usd(r.profit) + ' after all-in costs of ' + usd(r.allIn));
    set('value-add-sub', usd(r.addedNoi) + ' added NOI ÷ ' + pct(r.capPct) + ' cap rate; ' +
      usd(r.stabilisedValue) + ' stabilised value − ' + usd(r.allIn) + ' all-in cost.');
    set('row-added-noi', usd(r.addedNoi));
    set('row-stabilised-value', usd(r.stabilisedValue));
    set('row-all-in', usd(-r.allIn));
    set('row-profit', usd(r.profit));
    // Bar: stabilised value split into purchase price, renovation + carrying, profit.
    seg('seg-1', r.price, r.stabilisedValue);
    seg('seg-2', r.renovation + r.carrying, r.stabilisedValue);
    seg('seg-3', r.profit, r.stabilisedValue);
    if (banner) banner.hidden = !(isFinite(r.spreadBps) && r.spreadBps < 100);
    set('tile-yield-on-cost', pct(r.yieldOnCost));
    set('tile-spread', isFinite(r.spreadBps) ? Math.round(r.spreadBps).toLocaleString('en-US') + ' bps' : '—');
    set('tile-entry-cap', pct(r.entryCap));
    set('tile-stabilised-value', usd(r.stabilisedValue));
  }
  form.addEventListener('input', run);
  form.addEventListener('submit', function (e) { if (e && e.preventDefault) e.preventDefault(); });
  run();
  var copyBtn = el('copy-results');
  if (copyBtn && copyBtn.addEventListener) {
    copyBtn.addEventListener('click', function () {
      var r = compute();
      if (!r.valid) { set('copy-note', 'Enter a purchase price and market cap rate first.'); return; }
      var text = 'Value-Add Calculator — value created ' + usd(r.valueCreated) + ' from ' +
        usd(r.addedNoi) + ' added NOI at a ' + pct(r.capPct) + ' cap rate; profit ' + usd(r.profit) +
        ' after ' + usd(r.allIn) + ' all-in costs; yield on cost ' + pct(r.yieldOnCost) +
        ', spread ' + Math.round(r.spreadBps) + ' bps over the cap rate.';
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
