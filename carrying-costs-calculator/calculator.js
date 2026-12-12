(function () {
  'use strict';
  var form = document.getElementById('carrying-costs-form');
  if (!form) return;
  function el(id) { return document.getElementById(id); }
  function raw(id) { var e = el(id); if (!e || e.value === '' || e.value === null || typeof e.value === 'undefined') return NaN; var n = parseFloat(e.value); return isNaN(n) ? NaN : n; }
  function set(id, text) { var e = el(id); if (e) e.textContent = text; }
  function usd(v) { return (v < 0 ? '-$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US'); }
  function usd2(v) { return (v < 0 ? '-$' : '$') + Math.abs(v).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function num(v) { return (Math.round(v * 10) / 10).toLocaleString('en-US'); }
  var CHIPS = [3, 6, 9, 12];
  function compute() {
    var loan = raw('loan-amount');
    var rate = raw('interest-rate');
    var taxes = raw('property-taxes');
    var insurance = raw('insurance');
    var utilities = raw('utilities');
    var hoa = raw('hoa');
    var maintenance = raw('maintenance-other');
    var months = raw('months-held');
    var parts = [loan, rate, taxes, insurance, utilities, hoa, maintenance, months];
    var valid = parts.every(function (n) { return !isNaN(n) && n >= 0; }) && months > 0;
    var interest = valid ? loan * rate / 100 / 12 : 0;
    var other = valid ? taxes + insurance + utilities + hoa + maintenance : 0;
    var monthly = interest + other;
    return {
      valid: valid, months: months, interest: interest, other: other, monthly: monthly,
      taxesInsurance: valid ? taxes + insurance : 0,
      rest: valid ? utilities + hoa + maintenance : 0,
      daily: monthly * 12 / 365,
      total: monthly * months,
      share: monthly > 0 ? interest / monthly * 100 : 0
    };
  }
  function seg(id, share) { var e = el(id); if (e && e.style) e.style.width = Math.max(0, Math.min(100, share)) + '%'; }
  function syncChips(months) {
    CHIPS.forEach(function (m) {
      var chip = el('chip-' + m + '-months');
      if (chip && chip.setAttribute) chip.setAttribute('aria-pressed', months === m ? 'true' : 'false');
    });
  }
  function run() {
    var r = compute();
    var banner = el('warning-banner');
    syncChips(r.months);
    if (!r.valid) {
      set('carrying-value', '—');
      set('sticky-value', '—');
      set('carrying-verdict', 'Enter your loan and monthly holding costs');
      set('carrying-sub', 'The monthly carrying cost appears once months held is above zero.');
      ['row-interest', 'row-other', 'row-monthly-total', 'row-daily', 'row-total-3', 'row-total-9', 'row-total-12', 'tile-daily', 'tile-total', 'tile-interest-share', 'tile-extra-month'].forEach(function (id) { set(id, '—'); });
      if (banner) banner.hidden = true;
      seg('seg-1', 0); seg('seg-2', 0); seg('seg-3', 0);
      set('validation-note', 'All costs must be zero or more, and months held must be above zero.');
      return;
    }
    set('validation-note', '');
    set('carrying-value', usd(r.monthly));
    set('sticky-value', usd(r.monthly));
    set('carrying-verdict', usd2(r.daily) + ' a day · ' + usd(r.total) + ' over ' + num(r.months) + (r.months === 1 ? ' month' : ' months'));
    set('carrying-sub', usd(r.interest) + ' interest + ' + usd(r.other) + ' other costs each month.');
    set('row-interest', usd(r.interest));
    set('row-other', usd(r.other));
    set('row-monthly-total', usd(r.monthly));
    set('row-daily', usd2(r.daily));
    set('row-total-3', usd(r.monthly * 3));
    set('row-total-9', usd(r.monthly * 9));
    set('row-total-12', usd(r.monthly * 12));
    if (banner) {
      banner.hidden = !(r.months > 9);
      banner.textContent = 'Long hold: each extra month costs ' + usd(r.monthly) + ' — delays eat the margin fast.';
    }
    seg('seg-1', r.monthly > 0 ? r.interest / r.monthly * 100 : 0);
    seg('seg-2', r.monthly > 0 ? r.taxesInsurance / r.monthly * 100 : 0);
    seg('seg-3', r.monthly > 0 ? r.rest / r.monthly * 100 : 0);
    set('tile-daily', usd2(r.daily));
    set('tile-total', usd(r.total));
    set('tile-interest-share', Math.round(r.share) + '%');
    set('tile-extra-month', usd(r.monthly));
  }
  if (form.addEventListener) {
    form.addEventListener('input', run);
    form.addEventListener('submit', function (e) { if (e && e.preventDefault) e.preventDefault(); });
  }
  CHIPS.forEach(function (m) {
    var chip = el('chip-' + m + '-months');
    if (chip && chip.addEventListener) {
      chip.addEventListener('click', function () {
        var field = el('months-held');
        if (field) field.value = String(m);
        syncChips(m);
        run();
      });
    }
  });
  run();
  var copyBtn = el('copy-results');
  if (copyBtn && copyBtn.addEventListener) {
    copyBtn.addEventListener('click', function () {
      var r = compute();
      if (!r.valid) { set('copy-note', 'Enter your details first, then copy the results.'); return; }
      var text = 'Carrying Costs Calculator — monthly carrying cost ' + usd(r.monthly) + ' (' + usd2(r.daily) + ' a day, ' + usd(r.total) + ' over ' + num(r.months) + ' months): ' + usd(r.interest) + ' loan interest + ' + usd(r.other) + ' other monthly costs. Interest share ' + Math.round(r.share) + '%. Interest-only assumption.';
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
