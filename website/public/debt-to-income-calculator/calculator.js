(() => {
  'use strict';

  function calculate({ gross, current, proposed, buying, retain, debt, payoff, target }) {
    if (!(gross > 0)) return null;
    const housing = buying ? proposed : current;
    const other = debt + (buying && retain ? current : 0);
    const total = housing + other;
    const percent = amount => amount / gross * 100;
    const budget = gross * target / 100;
    return {
      gross, cost: housing, payments: other, total, left: gross - total,
      limit: Math.max(0, budget - other), gap: budget - total,
      front: percent(housing), ratio: percent(total),
      currentFront: percent(current), currentBack: percent(current + debt),
      preview: percent(total - payoff), change: percent(payoff),
    };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = calculate;
    return;
  }

  const el = id => document.getElementById(id);
  const form = el('dti');
  const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  const money = amount => currency.format(amount);
  const pct = value => Number(value.toFixed(2)) + '%';
  const number = id => Number(el(id).value);
  const put = (id, value) => {
    if (el(id).textContent !== value) el(id).textContent = value;
  };
  let buying = false;
  let count = 0;

  function render() {
    let invalid = false;
    for (const input of form.querySelectorAll('input[type=number]')) {
      const bad = !input.closest('[hidden]') && !input.validity.valid;
      if (bad) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
      invalid ||= bad;
    }
    const gross = number('income') * number('period') / 12 + number('co') + number('extra');
    const target = number('target');
    let debt = 0, payoff = 0;
    for (const box of el('payoffs').querySelectorAll('input')) {
      const amount = number(box.value);
      box.parentElement.hidden = !(amount > 0);
      if (!(amount > 0)) box.checked = false;
      debt += amount;
      if (box.checked) payoff += amount;
    }
    const result = calculate({
      gross, buying, current: number('housing'), retain: el('retain').checked,
      proposed: number('future') + number('tax') / number('tax-period')
        + number('insurance') / number('insurance-period') + number('hoa') + number('pmi'),
      debt, payoff, target,
    });
    const error = invalid ? 'Check the highlighted amounts. Use $0 to $1 billion with up to two decimal places.'
      : !result ? 'Enter income greater than zero.' : '';
    put('validation-note', error);
    put('result-error', error);
    el('result-error').hidden = !error;
    put('copy-note', '');
    el('result-body').hidden = !!error;
    put('scenario', buying ? 'Proposed back-end DTI' : 'Current back-end DTI');
    for (const id of ['ratio','sticky-value']) put(id, error ? '—' : pct(result.ratio));
    if (error) {
      put('front', '\u2014');
      put('preview', '');
      return;
    }

    const { ratio, gap, front, currentFront, currentBack, preview, change } = result;
    for (const key of ['gross','cost','payments','total','left','limit']) put(key, money(result[key]));
    put('front', pct(front));
    put('target-value', pct(target));
    el('results').style.setProperty('--ratio', Math.min(100, ratio / 60 * 100) + '%');
    el('results').style.setProperty('--target', target / 60 * 100 + '%');
    put('gap', Math.abs(gap) < 0.005 ? 'Your payments match your target.'
      : gap > 0 ? money(gap) + ' per month below your target.'
      : 'Reduce monthly payments by ' + money(-gap) + ' to reach your target.');
    el('comparison').hidden = !buying;
    if (buying) {
      put('before-front', pct(currentFront));
      put('before-back', pct(currentBack));
      put('after-front', pct(front));
      put('after-back', pct(ratio));
    }
    el('payoff-result').hidden = !payoff;
    if (payoff) {
      const remaining = gap + payoff;
      const status = remaining < -0.005 ? money(-remaining) + ' per month above target.'
        : remaining > 0.005 ? money(remaining) + ' per month below target.' : 'At your target.';
      put('payoff-result', 'After payoff: ' + pct(preview) + ' DTI. ' + status);
    }
    put('preview', payoff ? pct(ratio) + ' → ' + pct(preview) + '  ·  ' + money(payoff)
      + ' less per month. DTI falls by ' + Number(change.toFixed(2)) + ' percentage points.'
      : debt ? '' : 'Enter a debt payment above to try a payoff.');
  }

  function mode(next) {
    buying = next;
    el('now').setAttribute('aria-pressed', String(!next));
    el('buy').setAttribute('aria-pressed', String(next));
    el('proposed').hidden = el('buy-info').hidden = !next;
    render();
  }

  el('now').onclick = () => mode(false);
  el('buy').onclick = () => mode(true);
  el('add').onclick = () => {
    const id = 'debt-' + ++count;
    const row = el('other').closest('.form-field').cloneNode(true);
    const input = row.querySelector('input');
    input.id = id;
    input.value = '';
    const label = row.querySelector('label');
    label.htmlFor = id;
    label.textContent = 'Additional debt ' + count;
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = id;
    const choice = document.createElement('label');
    choice.append(box, ' ' + label.textContent);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', 'Remove ' + label.textContent);
    remove.onclick = () => {
      row.remove();
      choice.remove();
      el('add').focus();
      render();
    };
    row.append(remove);
    el('add').before(row);
    el('payoffs').append(choice);
    input.focus();
    render();
  };

  form.onreset = () => {
    for (const node of form.querySelectorAll('[id^="debt-"], [value^="debt-"]')) {
      node.closest('.form-field, label').remove();
    }
    count = 0;
    form.querySelectorAll('details').forEach(item => item.open = false);
    queueMicrotask(() => mode(false));
  };
  el('clear').onclick = () => {
    form.reset();
    form.querySelectorAll('input[type=number]').forEach(input => input.value = '');
    el('income').focus();
  };
  form.onsubmit = event => event.preventDefault();
  // Coalesce rapid range and keyboard events into one update per frame.
  let frame;
  function scheduleRender() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(render);
  }
  form.oninput = scheduleRender;
  el('target').oninput = scheduleRender;
  el('print-results').onclick = () => window.print();
  el('copy-results').onclick = async () => {
    const summary = ['scenario','ratio','target-value','gap','comparison','payoff-result','preview']
      .filter(id => !el(id).hidden).map(id => (id === 'target-value' ? 'Target ' : '') + el(id).innerText);
    summary.splice(2, 0, 'Front-end DTI ' + el('front').textContent);
    for (const row of el('results').querySelectorAll('.result-row')) {
      summary.push(row.firstElementChild.textContent + ' ' + row.lastElementChild.textContent);
    }
    try {
      await navigator.clipboard.writeText(summary.join('\n'));
      put('copy-note', 'Results copied.');
    } catch {
      put('copy-note', 'Clipboard unavailable. Select the results and copy manually.');
    }
  };
  render();
})();
