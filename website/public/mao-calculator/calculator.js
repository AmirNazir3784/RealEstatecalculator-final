(function () {
  'use strict';
  var form = document.getElementById('mao-form');
  if (!form) return;
  function el(id) { return document.getElementById(id); }
  function raw(id) { var e = el(id); return e ? parseFloat(e.value) : NaN; }
  function num(id) { var n = raw(id); return isNaN(n) ? 0 : n; }
  function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }
  function set(id, text) { var e = el(id); if (e) e.textContent = text; }
  function usd(v) { return (v < 0 ? '−$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US'); }
  function pct(v) { return v.toFixed(2) + '%'; }
  function seg(id, part, total) {
    var e = el(id);
    if (e && e.style) e.style.width = (total > 0 ? clamp(part, 0, total) / total * 100 : 0) + '%';
  }
  var CHIPS = [65, 70, 75];
  function compute() {
    var arv = raw('arv');
    var repairs = Math.max(num('repairs'), 0);
    var fee = Math.max(num('assignment-fee'), 0);
    var closing = Math.max(num('closing-costs'), 0);
    var rule = clamp(num('rule-pct'), 0, 100);
    var valid = !isNaN(arv) && arv > 0;
    arv = valid ? arv : 0;
    var ruleValue = arv * rule / 100;
    var buyerMax = ruleValue - repairs;
    var mao = buyerMax - fee - closing;
    return {
      valid: valid, arv: arv, repairs: repairs, fee: fee, closing: closing, rule: rule,
      ruleValue: ruleValue, buyerMax: buyerMax, mao: mao,
      mao65: arv * 0.65 - repairs - fee - closing,
      mao75: arv * 0.75 - repairs - fee - closing,
      offerPct: arv > 0 ? mao / arv * 100 : 0,
      heldBack: arv - mao
    };
  }
  function syncChips(rule) {
    CHIPS.forEach(function (value) {
      var chip = el('rule-chip-' + value);
      if (chip && chip.setAttribute) chip.setAttribute('aria-pressed', rule === value ? 'true' : 'false');
    });
  }
  function run() {
    var r = compute();
    syncChips(r.rule);
    var banner = el('warning-banner');
    if (!r.valid) {
      set('mao-value', '—');
      set('sticky-value', '—');
      set('mao-verdict', 'Enter the after repair value to see your maximum offer');
      set('mao-sub', 'The offer ceiling appears as soon as the ARV is above zero.');
      set('row-rule-label', 'ARV × rule');
      ['row-rule-value', 'row-buyer-max', 'row-fee', 'row-closing', 'row-mao',
       'tile-mao-65', 'tile-mao-75', 'tile-offer-pct', 'tile-held-back'].forEach(function (id) { set(id, '—'); });
      seg('seg-1', 0, 0); seg('seg-2', 0, 0); seg('seg-3', 0, 0);
      if (banner) banner.hidden = true;
      set('validation-note', 'Enter an after repair value above zero to see your estimate.');
      return;
    }
    set('validation-note', '');
    set('mao-value', usd(r.mao));
    set('sticky-value', usd(r.mao));
    set('mao-verdict', pct(r.offerPct) + ' of ARV after repairs and your fee' + (r.closing > 0 ? ' and closing costs' : ''));
    set('mao-sub', usd(r.arv) + ' ARV × ' + (Math.round(r.rule * 100) / 100) + '% − ' + usd(r.repairs) +
      ' repairs − ' + usd(r.fee) + ' fee − ' + usd(r.closing) + ' closing costs.');
    set('row-rule-label', 'ARV × ' + (Math.round(r.rule * 100) / 100) + '% rule');
    set('row-rule-value', usd(r.ruleValue));
    set('row-buyer-max', usd(r.buyerMax));
    set('row-fee', usd(-r.fee));
    var closingRow = el('row-closing-wrap');
    if (closingRow) closingRow.hidden = r.closing <= 0;
    set('row-closing', usd(-r.closing));
    set('row-mao', usd(r.mao));
    // Bar: ARV split into offer, repairs + fee + closing, and the held-back slice.
    seg('seg-1', r.mao, r.arv);
    seg('seg-2', r.repairs + r.fee + r.closing, r.arv);
    seg('seg-3', r.arv - r.ruleValue, r.arv);
    if (banner) banner.hidden = r.mao > 0;
    set('tile-mao-65', usd(r.mao65));
    set('tile-mao-75', usd(r.mao75));
    set('tile-offer-pct', pct(r.offerPct));
    set('tile-held-back', usd(r.heldBack));
  }
  form.addEventListener('input', run);
  form.addEventListener('submit', function (e) { if (e && e.preventDefault) e.preventDefault(); });
  CHIPS.forEach(function (value) {
    var chip = el('rule-chip-' + value);
    if (chip && chip.addEventListener) {
      chip.addEventListener('click', function () {
        var field = el('rule-pct');
        if (field) field.value = String(value);
        run();
      });
    }
  });
  run();
  var copyBtn = el('copy-results');
  if (copyBtn && copyBtn.addEventListener) {
    copyBtn.addEventListener('click', function () {
      var r = compute();
      if (!r.valid) { set('copy-note', 'Enter an after repair value first.'); return; }
      var text = 'MAO Calculator — maximum allowable offer ' + usd(r.mao) + ' (' + pct(r.offerPct) +
        ' of ' + usd(r.arv) + ' ARV at the ' + r.rule + '% rule, after ' + usd(r.repairs) +
        ' repairs, ' + usd(r.fee) + ' assignment fee and ' + usd(r.closing) + ' closing costs).';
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
