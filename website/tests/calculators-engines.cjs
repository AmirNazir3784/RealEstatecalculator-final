// Consolidated calculator directory, financial engine & design-system contract guards.
// Covers checks previously split across w2 (registry/directory/calculators),
// commission (250 assertions + baselines), w7 (calculator copy/sources),
// w8 (frozen contracts), and w9 (design system CSS/HTML invariants).
// Link crawling & CSP HTML/JS validation are handled once by scripts/package-deploy.mjs.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { distRoot, readDist, loadRegistry, Element } = require('./helpers/site-helpers.cjs');

const root = distRoot();
const read = (file) => readDist(root, file);
const hash = (text) => crypto.createHash('sha256').update(text).digest('hex');

let passed = 0;
function check(name, cond) { assert(cond, name); passed++; }
function equal(name, actual, expected) { assert.deepEqual(actual, expected, name); passed++; }

// ---------------------------------------------------------------------------
// 1. Tool Registry & Directory Filtering
// ---------------------------------------------------------------------------
const registry = loadRegistry(root);
check('registry is array', Array.isArray(registry));
const slugs = new Set();
for (const tool of registry) {
  for (const k of ['slug', 'title', 'category', 'description', 'status', 'publicUrl']) {
    equal(`${tool.slug || 'tool'} ${k} string`, typeof tool[k], 'string');
    check(`${tool.slug} ${k} non-empty`, tool[k].trim().length > 0);
  }
  check(`${tool.slug} slug format`, /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tool.slug));
  check(`${tool.slug} unique slug`, !slugs.has(tool.slug));
  slugs.add(tool.slug);
  check(`${tool.slug} valid status`, ['draft', 'published'].includes(tool.status));
  equal(`${tool.slug} publicUrl`, tool.publicUrl, `${tool.slug}/`);
  if (tool.status === 'published') check(`${tool.slug} index exists`, fs.existsSync(path.join(root, tool.publicUrl, 'index.html')));
}

function directory(data) {
  const ids = Object.fromEntries(['tool-grid', 'tool-search', 'tool-filters', 'no-results', 'tool-count'].map((id) => [id, new Element()]));
  const ctx = { window: { realEstateTools: data }, document: { getElementById: (id) => ids[id], createElement: () => new Element() } };
  vm.runInNewContext(read('assets/tool-search.js'), ctx);
  vm.runInNewContext(read('assets/tool-directory.js'), ctx);
  return {
    ids,
    visible: () => ids['tool-grid'].children.filter((card) => !card.hidden),
    search(v) { ids['tool-search'].value = v; ids['tool-search'].fire('input'); },
    filter(l) { ids['tool-filters'].children.find((b) => b.getAttribute('aria-label') === l).fire('click'); },
  };
}

let dir = directory(registry);
equal('30 published tools in directory', dir.visible().length, 30);
dir.search('  MORTGAGE  '); equal('search mortgage', dir.visible().length, 1);
dir.search('transaction fees'); equal('search commission', dir.visible()[0].href, '../commission-calculator/');
dir.search('NOI'); equal('search NOI', dir.visible().map((c) => c.href), ['../cap-rate-calculator/', '../commercial-real-estate-calculator/', '../noi-calculator/']);
dir.search('cgt'); equal('search CGT', dir.visible().map((c) => c.href), ['../capital-gains-tax-calculator/']);
dir.search('not-a-tool'); check('empty search state', dir.visible().length === 0 && dir.ids['no-results'].style.display === 'block');
dir.search(''); equal('reset search restores 30', dir.visible().length, 30);
equal('category filters counts', dir.ids['tool-filters'].children.map((b) => b.getAttribute('aria-label')), ['All tools · 30', 'Buying · 4', 'Investing · 17', 'Selling · 5', 'Tax · 3', 'For agents · 1']);
dir = directory([...registry, { slug: 'test', title: 'Test', category: 'Planning', description: 'Schedule', status: 'published', publicUrl: 'test/' }, { slug: 'draft', title: 'Secret draft', category: 'Draft category', description: '', status: 'draft', publicUrl: 'draft/' }]);
equal('synthetic test/draft handling', dir.visible().length, 31);
dir.filter('Planning · 1'); equal('filter Planning', dir.visible().length, 1);

const toolsIndexHtml = read('tools/index.html');
check('tools index intro & SVG search & script order', toolsIndexHtml.includes('<h1>Free Real Estate Calculators</h1>') && toolsIndexHtml.indexOf('tool-registry.js') < toolsIndexHtml.indexOf('tool-directory.js') && read('assets/tool-listing.css').includes('#tool-grid .listing-card[hidden] {display:none;}'));

// ---------------------------------------------------------------------------
// 2. Shared DOM Stub Harness & All 10 Financial Engine Assertions (w2.cjs)
// ---------------------------------------------------------------------------
function calculator(name, search) {
  const html = read(`${name}-calculator/index.html`);
  const elements = {};
  const allElements = [];
  for (const tag of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    const el = new Element();
    el.value = tag[0].match(/\bvalue="([^"]*)"/)?.[1] || '';
    el.id = tag[1];
    const type = tag[0].match(/\btype="([^"]+)"/); if (type) el.type = type[1];
    const years = tag[0].match(/\bdata-years="([^"]+)"/); if (years) el.attributes['data-years'] = years[1];
    for (const attr of tag[0].matchAll(/\b([\w-]+)="([^"]*)"/g)) el.setAttribute(attr[1], attr[2]);
    for (const attr of tag[0].matchAll(/\s([\w-]+)(?=\s|\/?>)/g)) if (el.getAttribute(attr[1]) === null) el.setAttribute(attr[1], '');
    elements[tag[1]] = el;
    allElements.push(el);
  }
  const form = `${name}-form`;
  const inputs = [...html.matchAll(/<input[^>]*\bid="([^"]+)"[^>]*>/g)].map((m) => elements[m[1]]);
  for (const tag of html.matchAll(/<button\b[^>]*>/g)) {
    const id = tag[0].match(/\bid="([^"]+)"/)?.[1];
    const button = id ? elements[id] : new Element();
    for (const attr of tag[0].matchAll(/\b([\w-]+)="([^"]*)"/g)) button.setAttribute(attr[1], attr[2]);
    for (const attr of tag[0].matchAll(/\s([\w-]+)(?=\s|\/?>)/g)) if (button.getAttribute(attr[1]) === null) button.setAttribute(attr[1], '');
    if (!allElements.includes(button)) allElements.push(button);
  }
  for (const input of inputs) input._bubbleTo = elements[form];
  const buttons = name === 'mortgage'
    ? [...html.matchAll(/<button[^>]*>/g)].map((tag) => {
        const el = new Element();
        const y = tag[0].match(/\bdata-years="([^"]+)"/); if (y) el.attributes['data-years'] = y[1];
        const t = tag[0].match(/\bdata-loan-type="([^"]+)"/); if (t) el.attributes['data-loan-type'] = t[1];
        return el;
      })
    : name === 'bridge-loan'
      ? allElements.filter((el) => ['data-years', 'data-loan-mode', 'data-interest-mode', 'data-bridge-tab', 'data-rate-unit', 'data-bridge-preset', 'data-interest-preset'].some((attr) => el.getAttribute(attr) !== null))
      : Object.values(elements).filter((el) => el.attributes['data-years']);
  const ctx = {
    Intl,
    document: {
      querySelector: (s) => (s === '#' + form ? elements[form] : null),
      querySelectorAll: (s) => {
        if (s === '#' + form + ' input') return inputs;
        if (s === '.seg-control button') return buttons;
        if (name === 'bridge-loan') {
          const attr = s.match(/^\[([^\]]+)\]$/)?.[1];
          if (attr) return allElements.filter((el) => el.getAttribute(attr) !== null);
          if (s === '.bridge-faq-toggle') return allElements.filter((el) => el.id && el.id.startsWith('bridge-faq-q'));
        }
        return [];
      },
      getElementById: (id) => elements[id],
    },
  };
  if (search !== undefined) { ctx.location = { search }; ctx.window = { location: { search } }; }
  vm.runInNewContext(read(`${name}-calculator/calculator.js`), ctx);
  const submitEvent = { prevented: false, preventDefault() { this.prevented = true; } };
  elements[form].fire('submit', submitEvent);
  check(`${name}: form submit prevented`, submitEvent.prevented);
  return {
    get: (id) => elements[id].textContent,
    html: (id) => elements[id].innerHTML,
    fire: (id, ev) => elements[id].fire(ev),
    put: (id, v) => { elements[id].value = String(v); },
    val: (id) => elements[id].value,
    set: (id, v) => { elements[id].value = String(v); elements[id].fire('input'); },
    press: (attr, v) => { const b = buttons.find((x) => x.attributes[attr] === v); check(`button ${attr}=${v}`, b); b.fire('click'); },
    hidden: (id) => elements[id].hidden,
    disabled: (id) => elements[id].disabled,
  };
}

// Commission quick VM smoke + deep 250-assertion suite below
const c = calculator('commission');
c.fire('mode-agent', 'click');
equal('commission agent default', c.get('commission-net'), '$9,450');
equal('commission agent default derived total', c.get('commission-total'), '$27,000');
c.set('sale-price', ''); equal('commission empty sale price', c.get('commission-total'), 'Property sale price is empty.');

// Mortgage + URL params + sliders + extras + FHA + ARM + State selector
const m = calculator('mortgage');
equal('mortgage default payment', m.get('monthly-payment'), '$2,022.62');
m.set('interest-rate', 0); equal('mortgage 0% rate', m.get('monthly-payment'), '$888.89');
m.set('down-payment', 400001); equal('mortgage down > price', m.get('monthly-payment'), '—');
m.set('down-payment', 80000); m.set('loan-years', 30); m.set('interest-rate', 6.5);
m.set('extra-payment', 200); equal('mortgage extra payment', m.get('interest-saved'), '$105,428.67');
m.fire('schedule-monthly-btn', 'click'); equal('mortgage monthly schedule rows', (m.html('mortgage-schedule-body').match(/<tr>/g) || []).length, 281);

const mu = calculator('mortgage', '?price=2500000&down=500000&rate=5.25&term=15');
equal('mortgage URL params load', [mu.val('home-price'), mu.val('down-payment'), mu.val('interest-rate'), mu.val('loan-years')], ['2500000', '500000', '5.25', '15']);
const mi = calculator('mortgage', '?price=oops&down=-50&rate=999&term=nope');
equal('mortgage invalid URL params fallback', [mi.val('home-price'), mi.val('down-payment'), mi.val('interest-rate'), mi.val('loan-years')], ['400000', '80000', '6.5', '30']);

const fha = calculator('mortgage');
fha.press('data-loan-type', 'fha');
equal('FHA default payment', fha.get('monthly-payment'), '$2,058.01');
fha.set('down-payment', 14000);
equal('FHA 3.5% down total', fha.get('monthly-total'), '$3,209.40');

const arm5 = calculator('mortgage');
arm5.press('data-loan-type', 'arm5');
equal('ARM5 projected payment', arm5.get('arm-projected-payment'), '$2,412.10');

const st = calculator('mortgage');
st.put('property-location', 'TX'); st.fire('property-location', 'change');
equal('Texas state preset rate', st.val('interest-rate'), '7.32');

// Home Affordability, Rent vs Buy, Cap Rate, Bridge Loan, Property Investment, CGT, ROI, NOI
const a = calculator('home-affordability');
equal('affordability default', a.get('afford-price'), '$330,118.43');
a.fire('guide-budget-btn', 'click'); equal('affordability guide budget', a.get('afford-price'), '$334,426.11');

const r = calculator('rent-vs-buy');
equal('rent-vs-buy default verdict', r.get('rent-verdict'), 'Renting wins for your 7-year stay');
r.set('years-stay', 10); equal('rent-vs-buy 10yr savings', r.get('savings-amount'), '$13,894.25');

const k = calculator('cap-rate');
equal('cap rate default', [k.get('cap-rate'), k.get('noi-annual'), k.get('value-at-target')], ['4.45%', '$15,573.60', '$194,670.00']);
k.set('vacancy-rate', 0); equal('cap rate 0% vacancy', k.get('cap-rate'), '4.80%');

const b = calculator('bridge-loan');
equal('bridge loan default', [b.get('bridge-amount'), b.get('bridge-monthly'), b.get('total-bridge-cost')], ['$160,000', '$1,200/mo', '$11,800']);
b.set('months-to-sale', 12); equal('bridge 12m cost', b.get('total-bridge-cost'), '$19,000');
b.set('months-to-sale', 6);
b.press('data-loan-mode', 'down');
equal('bridge down-payment-only output', [b.get('bridge-amount'), b.get('resulting-ltv'), b.get('total-bridge-cost')], ['$120,000', '71.1%', '$9,600']);
b.press('data-loan-mode', 'max');
b.press('data-interest-mode', 'rolled-up');
equal('bridge rolled-up output', [b.get('total-interest'), b.get('bridge-payoff-at-exit'), b.get('total-bridge-cost')], ['$7,336', '$167,336', '$11,936']);
b.press('data-interest-mode', 'retained');
equal('bridge retained output', [b.get('bridge-monthly'), b.get('net-day1')], ['$0/mo', '$148,200']);
b.press('data-bridge-tab', 'standard');
equal('bridge standard defaults', [b.get('bridge-amount'), b.get('resulting-ltv'), b.get('bridge-monthly'), b.get('total-bridge-cost')], ['$350,000', '70.0%', '$3,063/mo', '$46,250']);
b.press('data-rate-unit', 'monthly');
equal('bridge annual-to-monthly rate toggle', b.val('bridge-rate'), '0.88');
b.press('data-bridge-tab', 'buy');
b.press('data-bridge-tab', 'standard');
equal('bridge monthly display survives tab switch', b.val('bridge-rate'), '0.88');
b.press('data-rate-unit', 'annual');
equal('bridge monthly-to-annual rate toggle', b.val('bridge-rate'), '10.5');
equal('bridge mode preserves matching term slider', b.val('months-to-sale-slider'), '12');
b.set('property-value', '650000');
equal('bridge currency formatting while typing', b.val('property-value'), '650,000');
b.set('property-value', '500000');
b.set('desired-loan', '400000');
check('bridge over-cap warning exposes max action', !b.hidden('set-max-eligible'));
b.fire('set-max-eligible', 'click');
equal('bridge max action caps loan to LTV', [b.val('desired-loan'), b.get('resulting-ltv')], ['375,000', '75.0%']);
b.press('data-bridge-tab', 'buy');
equal('bridge mode restores independent defaults', [b.val('bridge-rate'), b.val('months-to-sale'), b.val('months-to-sale-slider')], ['9', '6', '6']);

const v = calculator('property-investment');
equal('property investment default', [v.get('monthly-cash-flow'), v.get('tile-coc'), v.get('tile-dscr')], ['$177.00', '3.69%', '1.13x']);
v.set('monthly-rent', 2000); equal('property investment low rent', v.get('monthly-cash-flow'), '−$132.60');

// ARV from comps: defaults must match the worked example in the content
const arv = calculator('arv');
equal('arv default estimate', arv.get('arv-value'), '$305,400');
equal('arv default verdict', arv.get('arv-verdict'), 'Maximum offer at the 70% rule: $173,780');
equal('arv default tiles', [arv.get('tile-ppsf'), arv.get('tile-offer-pct')], ['$210.61', '56.9%']);
equal('arv default rows', [arv.get('row-offer'), arv.get('row-repairs'), arv.get('row-margin')], ['$173,780', '$40,000', '$91,620']);
arv.set('discount-pct', 80); equal('arv 80% rule offer', arv.get('row-offer'), '$204,320');
arv.set('discount-pct', 70); arv.set('comp1-price', ''); arv.set('comp2-price', ''); arv.set('comp3-price', '');
equal('arv no comps empty state', arv.get('arv-value'), '—');

const g = calculator('capital-gains-tax');
equal('CGT default', [g.get('total-tax'), g.get('net-proceeds'), g.get('tile-effective')], ['$59,654.00', '$551,346.00', '25.60%']);
g.set('depreciation', 0); equal('CGT zero depreciation', g.get('total-tax'), '$41,174.00');

const roi = calculator('roi');
equal('ROI default', [roi.get('total-roi'), roi.get('hero-profit'), roi.get('hero-annual')], ['201.58%', '$139,086.80', '11.67%']);
roi.set('hold-years', 5); equal('ROI 5yr profit', roi.get('tile-profit'), '$43,919.55');

const n = calculator('noi');
equal('NOI default', [n.get('noi-annual'), n.get('noi-monthly'), n.get('tile-ratio')], ['$15,573.60', '$1,297.80', '37.90%']);
n.set('monthly-rent', 3000); equal('NOI 3000 rent', n.get('noi-annual'), '$23,964.00');

// New tools (12): verified default examples from research
const rp = calculator('rental-property');
equal('rental property default', [rp.get('headline-value'), rp.get('tile-cap-rate'), rp.get('tile-cash-on-cash'), rp.get('tile-noi'), rp.get('tile-grm')], ['+$182', '6.86%', '3.23%', '$17,148', '9.5']);
equal('rental property rows', [rp.get('row-rent'), rp.get('row-expenses'), rp.get('row-mortgage'), rp.get('row-cashflow')], ['$2,200', '−$771', '−$1,247', '+$182']);
const cl = calculator('commercial-loan');
equal('commercial loan default', [cl.get('headline-value'), cl.get('tile-dscr'), cl.get('tile-ltv'), cl.get('tile-max-loan')], ['$5,542', '1.43×', '75%', '$750,000']);
equal('commercial loan balloon', cl.get('row-balloon'), '$597,881');
const cs = calculator('cost-segregation');
equal('cost segregation default', [cs.get('headline-value'), cs.get('tile-basis'), cs.get('tile-reclassified'), cs.get('tile-return')], ['$49,338', '$640,000', '$160,000', '6.58×']);
const cma = calculator('cma');
equal('cma default', [cma.get('headline-value'), cma.get('tile-median'), cma.get('tile-implied'), cma.get('tile-crosscheck')], ['$450,000', '$450,000', '$225.00/sq ft', '$456,960']);
const fmv = calculator('fair-market-value');
equal('fmv default', [fmv.get('fmv-value'), fmv.get('tile-base'), fmv.get('tile-range-low'), fmv.get('tile-range-high')], ['$445,230', '$450,000', '$422,969', '$467,492']);
const ab = calculator('absorption-rate');
equal('absorption default', [ab.get('absorption-value'), ab.get('tile-supply'), ab.get('tile-pace')], ['20.00%', '5.0', '48/mo']);
ab.set('closed-sales', 0); equal('absorption zero sales supply', ab.get('tile-supply'), '—');
const rule = calculator('1-percent-rule');
equal('1% rule default', [rule.get('rule-value'), rule.get('tile-price-only'), rule.get('tile-gross-yield'), rule.get('tile-grm'), rule.get('row-max-price')], ['0.85%', '0.88%', '10.15%', '9.85', '$220,000']);
const cc = calculator('carrying-costs');
equal('carrying costs default', [cc.get('carrying-value'), cc.get('tile-daily'), cc.get('tile-total'), cc.get('tile-interest-share')], ['$2,500', '$82.19', '$15,000', '66%']);
const mao = calculator('mao');
equal('mao default', [mao.get('mao-value'), mao.get('tile-mao-65'), mao.get('tile-mao-75'), mao.get('tile-offer-pct')], ['$150,000', '$135,000', '$165,000', '50.00%']);
const bh = calculator('buy-and-hold');
equal('buy and hold default', [bh.get('profit-value'), bh.get('tile-total-roi'), bh.get('tile-annualised'), bh.get('tile-equity')], ['$131,907', '157.03%', '9.90%', '$210,097']);
const avm = calculator('avm');
equal('avm default', [avm.get('avm-value'), avm.get('tile-avg-ppsf'), avm.get('tile-low'), avm.get('tile-high')], ['$366,000', '$203.33/sq ft', '$339,575', '$392,425']);
const va = calculator('value-add');
equal('value-add default', [va.get('value-created-value'), va.get('tile-yield-on-cost'), va.get('tile-spread'), va.get('tile-entry-cap')], ['$200,000', '7.66%', '166 bps', '6.00%']);

// ---------------------------------------------------------------------------
// 3. Dedicated 250-Assertion Commission Parity & Edge-Case Suite (commission.cjs)
// ---------------------------------------------------------------------------
function commissionStub() {
  const html = read('commission-calculator/index.html');
  const ids = {}; const inputs = [];
  for (const tag of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    const el = Object.assign(new Element(), {
      value: tag[0].match(/\bvalue="([^"]*)"/)?.[1] || '',
      hidden: /\bhidden\b/.test(tag[0]),
      id: tag[1],
    });
    for (const attr of ['type', 'min', 'max', 'step']) {
      const value = tag[0].match(new RegExp('\\b' + attr + '="([^"]*)"'));
      if (value) el[attr] = value[1];
    }
    for (const attr of tag[0].matchAll(/\b([\w-]+)="([^"]*)"/g)) el.setAttribute(attr[1], attr[2]);
    ids[tag[1]] = el;
    if (tag[0].startsWith('<input')) inputs.push(el);
  }
  for (const select of html.matchAll(/<select\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    const selected = select[2].match(/<option\b[^>]*\bvalue="([^"]+)"[^>]*\bselected\b/);
    if (selected) ids[select[1]].value = selected[1];
  }
  for (const input of inputs) input._bubbleTo = ids['commission-form'];
  const withAttribute = (name) => Object.values(ids).filter((el) => el.getAttribute(name) !== null);
  let clipboard = ''; let prints = 0;
  vm.runInNewContext(read('commission-calculator/calculator.js'), {
    Intl,
    navigator: { clipboard: { writeText(t) { clipboard = t; } } },
    window: { print() { prints++; } },
    document: {
      querySelector: (s) => (s === '#commission-form' ? ids['commission-form'] : null),
      querySelectorAll: (s) => s === '#commission-form input' ? inputs
        : s === '[data-calculator-preset]' ? withAttribute('data-calculator-preset')
          : s === '[data-broker-split]' ? withAttribute('data-broker-split')
            : s === '.commission-faq-toggle' ? Object.values(ids).filter((el) => el.getAttribute('class') === 'commission-faq-toggle') : [],
      getElementById: (id) => ids[id],
    },
  });
  return {
    ids,
    text: (id) => ids[id]?.textContent,
    value: (id) => ids[id]?.value,
    attr: (id, name) => ids[id]?.getAttribute(name),
    hidden: (id) => ids[id]?.hidden,
    click: (id) => ids[id]?.fire('click'),
    put(vals) { for (const [id, v] of Object.entries(vals)) { ids[id].value = String(v); ids[id].fire(id === 'agent-role' ? 'change' : 'input'); } },
    clipboard: () => clipboard,
    prints: () => prints,
  };
}

const commCases = [
  { name: 'quick defaults', mode: 'quick', inputs: {}, outputs: { primary: '$13,500', total: '$13,500' } },
  { name: 'quick published example', mode: 'quick', inputs: { 'sale-price': 400000, 'commission-rate': 5 }, outputs: { primary: '$20,000', total: '$20,000' } },
  { name: 'agent listing defaults', mode: 'agent', inputs: {}, outputs: { primary: '$9,450', total: '$27,000', agent: '$9,450', seller: '$423,000' } },
  { name: 'agent buyer side allocation', mode: 'agent', inputs: { 'agent-role': 'buyer', 'listing-share': 40 }, outputs: { primary: '$9,450', total: '$22,500', agent: '$9,450', seller: '$427,500' } },
  { name: 'agent both sides total rate', mode: 'agent', inputs: { 'agent-role': 'both' }, outputs: { primary: '$9,450', total: '$13,500', agent: '$9,450', seller: '$436,500' } },
  { name: 'agent combined percentage fee', mode: 'agent', inputs: { 'referral-franchise-fee': 10 }, outputs: { primary: '$8,505', total: '$27,000', agent: '$8,505', seller: '$423,000' } },
  { name: 'agent transaction fee', mode: 'agent', inputs: { 'transaction-fee': 1000 }, outputs: { primary: '$8,450', total: '$27,000', agent: '$8,450', seller: '$423,000' } },
  { name: 'seller defaults', mode: 'seller', inputs: {}, outputs: { primary: '$436,500', total: '$13,500', agent: '$4,725', seller: '$436,500' } },
  { name: 'seller closing costs and payoff', mode: 'seller', inputs: { 'other-closing-costs': 1.5, 'mortgage-payoff': 200000 }, outputs: { primary: '$229,750', total: '$13,500', agent: '$4,725', seller: '$229,750' } },
];
const commBaseline = require('./fixtures/commission-baseline.json');
const commValBaseline = require('./fixtures/commission-validation-baseline.json');

for (const tc of commCases) {
  const cs = commissionStub();
  cs.click(`mode-${tc.mode}`); cs.put(tc.inputs);
  equal(`${tc.name} primary`, cs.text('primary-result'), tc.outputs.primary);
  for (const [key, id] of Object.entries({ total: 'commission-total', agent: 'commission-net', seller: 'seller-net-output' })) {
    if (tc.outputs[key] !== undefined) equal(`${tc.name} ${key}`, cs.text(id), tc.outputs[key]);
  }
  const old = commBaseline.find((x) => x.name === tc.name);
  equal(`${tc.name} baseline parity`, tc.outputs, old.outputs);
}
for (const vc of [
  { id: 'sale-price', value: '' }, { id: 'sale-price', value: -1 }, { id: 'commission-rate', value: 101 },
  { id: 'listing-share', value: 101 }, { id: 'agent-split', value: '' }, { id: 'referral-franchise-fee', value: 101 },
  { id: 'transaction-fee', value: -1 }, { id: 'other-closing-costs', value: 101 },
  { id: 'mortgage-payoff', value: -1 }, { id: 'transaction-fee', value: '', currentError: '' }, { id: 'mortgage-payoff', value: '', currentError: '' },
]) {
  const cs = commissionStub();
  cs.click(['other-closing-costs', 'mortgage-payoff'].includes(vc.id) ? 'mode-seller' : 'mode-agent');
  cs.put({ 'agent-role': 'listing', [vc.id]: vc.value });
  const old = commValBaseline.find((x) => x.id === vc.id && x.value === vc.value);
  equal(`commission validation ${vc.id}=${vc.value}`, cs.text('validation-note'), vc.currentError === undefined ? old.output : vc.currentError);
}

const commissionHtml = read('commission-calculator/index.html');
const commissionToolHtml = read('tools/commission-calculator/index.html');
check('sale price uses a comma-formattable text input', /id="sale-price" type="text"/.test(commissionHtml));
check('quick formula label is exact', commissionHtml.includes('Total commission = Sale price × Commission rate'));
check('quick rate chips retained', ['2.5%', '3%', '5%', '6%'].every((rate) => commissionHtml.includes(`>${rate}</button>`)));
check('promo sits below the calculator grid', commissionHtml.indexOf('class="commission-promo"') > commissionHtml.indexOf('</aside></div>'));
check('results retain only copy and print actions', /class="copy-row"[^>]*><button[^>]*>Copy results<\/button><button[^>]*>Print<\/button>/.test(commissionHtml));
check('seller proceeds has no duplicate summary row', !commissionHtml.includes('Estimated remaining proceeds'));
check('seller cost labels and helper copy', commissionHtml.includes('Other closing costs (%)') && commissionHtml.includes('Mortgage payoff ($)') && commissionHtml.includes('Optional. Typically 1%–3% for title, transfer taxes, and concessions.') && commissionHtml.includes('Optional. Leave blank or 0 if not included.'));
check('default agent role and combined fee control', commissionHtml.includes('<option value="listing" selected>Listing agent (1 side)</option>') && commissionHtml.includes('id="referral-franchise-fee"') && !commissionHtml.includes('id="referral-fee"') && !commissionHtml.includes('id="franchise-fee"'));
check('below-calculator manual block removed', !commissionHtml.includes('How to Use the Commission Calculator') && !commissionHtml.includes('agency fees') && !commissionHtml.includes('Choose Quick Commission, Agent Earnings, or Seller Proceeds'));
check('requested tool route metadata', commissionToolHtml.includes('<title>Real Estate Commission Calculator — Splits, Agent Net &amp; Seller Proceeds</title>') && commissionToolHtml.includes('name="description" content="Calculate real estate and Realtor commission, agent-broker splits, referral fees, commission rates, and seller net proceeds with clear formulas and worked examples."') && commissionToolHtml.includes('rel="canonical" href="https://everyrealestatecalculator.com/tools/commission-calculator/"'));
check('formula cards use matching title lines', commissionToolHtml.includes('How to Calculate Gross Commission') && commissionToolHtml.includes('How to Find the Commission Rate (Reverse Formula)'));
check('agent comparison table labels and context', commissionToolHtml.includes('“With Fees” includes a 10% referral and $295 transaction fee.') && commissionToolHtml.includes('<th scope="col">No Fees</th><th scope="col">With Fees</th>'));
check('example actions share footer wrappers', (commissionToolHtml.match(/class="commission-example-footer"/g) || []).length === 2);
check('related calculator cards show arrows', (commissionToolHtml.match(/class="commission-related-arrow"/g) || []).length === 3);
const jsonLdScripts = [...commissionToolHtml.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
equal('commission JSON-LD script count', jsonLdScripts.length, 1);
const commissionGraph = JSON.parse(jsonLdScripts[0][1])['@graph'];
equal('commission JSON-LD schema types', commissionGraph.map((schema) => schema['@type']), ['WebApplication', 'FAQPage']);
equal('commission schema tool URL', commissionGraph[0].url, 'https://everyrealestatecalculator.com/tools/commission-calculator/');
const visibleFaq = [...commissionToolHtml.matchAll(/<article class="commission-faq-item">[\s\S]*?<button[^>]*>([\s\S]*?)<\/button>[\s\S]*?<div[^>]*><p>([\s\S]*?)<\/p>/g)]
  .map((match) => ({ question: match[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'"), answer: match[2].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'") }));
equal('commission FAQ matches JSON-LD word for word', visibleFaq, commissionGraph[1].mainEntity.map((item) => ({ question: item.name, answer: item.acceptedAnswer.text })));
equal('commission FAQ first item expanded', [...commissionToolHtml.matchAll(/class="commission-faq-toggle"[^>]*aria-expanded="([^"]+)"/g)].map((match) => match[1]), ['true', 'false', 'false', 'false', 'false', 'false']);
const zeroSide = commissionStub();
zeroSide.click('mode-agent'); zeroSide.put({ 'listing-share': 0 });
check('zero selected side is rejected for a positive side rate', zeroSide.text('validation-note').includes('allocation must be above 0%'));

const cm = commissionStub();
equal('sale price formatted on load', cm.value('sale-price'), '450,000');
check('whole-dollar currency omits cents', cm.text('primary-result') === '$13,500');
cm.click('rate-chip-5');
equal('quick rate chip updates amount', cm.text('primary-result'), '$22,500');
equal('quick rate chip is announced active', cm.attr('rate-chip-5', 'aria-pressed'), 'true');
cm.put({ 'sale-price': 2500000 });
equal('sale price groups while typing', cm.value('sale-price'), '2,500,000');
equal('sale slider follows typed price', cm.ids['sale-price-slider'].value, '2500000');
equal('sale slider expands to typed price', cm.ids['sale-price-slider'].max, '2500000');
const ratePreset = commissionStub();
ratePreset.click('commission-rate-300000-2-5');
equal('rate-table button loads quick scenario', [ratePreset.value('sale-price'), ratePreset.value('commission-rate'), ratePreset.text('primary-result'), ratePreset.attr('mode-quick', 'aria-pressed')], ['300,000', '2.5', '$7,500', 'true']);
const agentPreset = commissionStub();
agentPreset.click('load-agent-example');
equal('agent example trigger loads all requested values', [agentPreset.value('sale-price'), agentPreset.value('agent-role'), agentPreset.value('commission-rate'), agentPreset.value('agent-split'), agentPreset.value('listing-share'), agentPreset.value('referral-franchise-fee'), agentPreset.value('transaction-fee')], ['450,000', 'listing', '3', '70', '50', '10', '295']);
equal('agent example trigger calculates net and opens fees', [agentPreset.text('primary-result'), agentPreset.hidden('advanced-fees'), agentPreset.attr('mode-agent', 'aria-pressed')], ['$8,210', false, 'true']);
const sellerPreset = commissionStub();
sellerPreset.click('load-seller-example');
equal('seller example trigger calculates proceeds', [sellerPreset.value('sale-price'), sellerPreset.value('commission-rate'), sellerPreset.value('other-closing-costs'), sellerPreset.value('mortgage-payoff'), sellerPreset.text('primary-result')], ['450,000', '5', '2', '220000', '$198,500']);
cm.click('broker-split-50');
equal('broker split toggle updates readout and bar', [cm.text('broker-agent-readout'), cm.text('broker-broker-readout'), cm.ids['broker-agent-bar'].style.width, cm.ids['broker-broker-bar'].style.width], ['Agent: $6,750 (50%)', 'Broker: $6,750 (50%)', '50%', '50%']);
cm.click('broker-split-100');
equal('100/0 brokerage toggle marks flat fee', [cm.text('broker-agent-readout'), cm.text('broker-broker-readout'), cm.attr('broker-split-100', 'aria-pressed')], ['Agent: $13,500* (100%)', 'Broker: $0* (0%)', 'true']);
cm.click('commission-faq-q2');
equal('FAQ toggle updates expanded state', [cm.attr('commission-faq-q2', 'aria-expanded'), cm.hidden('commission-faq-a2')], ['true', false]);
cm.click('reset-calculator');
cm.click('mode-agent');
equal('agent default role', cm.value('agent-role'), 'listing');
equal('agent one-side rate label', cm.text('commission-rate-label'), 'Your side commission rate (%)');
equal('agent default total rate', cm.text('agent-total-rate'), '6%');
equal('agent fee defaults are zero', [cm.value('referral-franchise-fee'), cm.value('transaction-fee')], ['0', '0']);
check('fee badge hidden with zero fees', cm.hidden('fee-indicator'));
cm.put({ 'referral-franchise-fee': 10 });
equal('combined fee applied to gross side before split', [cm.text('breakdown-deductions'), cm.text('commission-net')], ['−$1,350', '$8,505']);
equal('fee badge appears when fee is nonzero', cm.text('fee-indicator'), 'Fees applied');
cm.put({ 'agent-role': 'both', 'referral-franchise-fee': 0 });
equal('both sides rate label', cm.text('commission-rate-label'), 'Total commission rate (%)');
equal('both sides keeps rate transparent', [cm.text('agent-total-rate'), cm.text('commission-total')], ['3%', '$13,500']);
cm.click('copy-results');
check('agent copy has zero transaction fee and no old default', cm.clipboard().includes('Transaction fee: −$0') && !cm.clipboard().includes('$295'));
cm.click('mode-seller');
cm.put({ 'other-closing-costs': 1.5, 'mortgage-payoff': 200000 });
equal('seller payoff shown as deduction', cm.text('seller-payoff'), '−$200,000');
equal('seller result breakdown omits repeated proceeds row', read('commission-calculator/index.html').includes('Estimated remaining proceeds'), false);
cm.click('copy-results');
check('seller copy uses deduction sign and whole dollars', cm.clipboard().includes('Mortgage payoff: −$200,000') && cm.clipboard().includes('Estimated seller proceeds: $229,750'));
cm.click('print-results'); check('commission print', cm.prints() === 1 && cm.text('print-report') === cm.clipboard());
cm.click('reset-calculator');
cm.click('mode-seller');
equal('zero mortgage payoff keeps deduction sign', cm.text('seller-payoff'), '−$0');
cm.click('reset-calculator');
equal('commission reset', [cm.text('primary-result'), cm.value('sale-price'), cm.value('commission-rate')], ['$13,500', '450,000', '3']);

// ---------------------------------------------------------------------------
// 4. Frozen Financial Engine Contracts (calculator-contracts.json from w8)
// ---------------------------------------------------------------------------
const contracts = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/calculator-contracts.json'), 'utf8')).calculators;
for (const [slug, contract] of Object.entries(contracts)) {
  const html = read(`${slug}/index.html`).replaceAll('&#38;', '&amp;');
  const metadata = { title: html.match(/<title>([^<]+)<\/title>/)[1] };
  for (const m of html.matchAll(/<meta\b[^>]+>/g)) {
    const key = m[0].match(/(?:name|property)="([^"]+)"/)?.[1];
    const val = m[0].match(/content="([^"]*)"/)?.[1];
    if (key) metadata[key] = val;
  }
  metadata.canonical = html.match(/rel="canonical" href="([^"]+)"/)[1];
  equal(`${slug}: metadata parity`, metadata, contract.metadata);
  for (const [id, expected] of Object.entries(contract.inputs)) {
    const tag = [...html.matchAll(/<input\b[^>]+>/g)].find((m) => m[0].includes(`id="${id}"`))?.[0] || '';
    equal(`${slug} ${id}: bounds`, JSON.parse(JSON.stringify({ value: tag.match(/value="([^"]*)"/)?.[1], min: tag.match(/\bmin="([^"]*)"/)?.[1], max: tag.match(/\bmax="([^"]*)"/)?.[1] })), expected);
  }
  let js = read(`${slug}/calculator.js`).replaceAll('\r\n', '\n');
  if (slug === 'capital-gains-tax-calculator') js = js.replace(/^.*set\('sticky-value',[^\n]+\n/gm, '');
  if (slug === 'commission-calculator') js = js.match(/    var totalRate = rate;[\s\S]+?    var sellerNet = price - total - otherCosts - payoff;/)[0];
  equal(`${slug}: engine hash`, hash(js), slug === 'commission-calculator' ? contract.arithmeticHash : contract.engineHash);
}

// ---------------------------------------------------------------------------
// 5. Design System Guards & SEO Content Checks (w7 + w9)
// ---------------------------------------------------------------------------
const DESIGN_SLUGS = [
  'mortgage-calculator', 'commission-calculator', 'home-affordability-calculator',
  'rent-vs-buy-calculator', 'cap-rate-calculator', 'bridge-loan-calculator',
  'property-investment-calculator', 'capital-gains-tax-calculator', 'roi-calculator', 'noi-calculator',
];
const countSub = (s, sub) => s.split(sub).length - 1;
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

for (const slug of DESIGN_SLUGS) {
  const html = read(`${slug}/index.html`);
  check(`${slug}: tools.css & sticky-result`, html.includes('tools.css') && countSub(html, 'class="sticky-result"') === 1 && countSub(html, 'id="sticky-value"') === 1);
  check(`${slug}: no inline style attrs`, !html.includes('style="'));
  check(`${slug}: primary result hook`, slug === 'rent-vs-buy-calculator' ? html.includes('class="rent-verdict"') : html.includes('class="result-number"'));
  const faqCount = slug === 'commission-calculator'
    ? countSub(html, 'class="commission-faq-item"')
    : slug === 'bridge-loan-calculator'
      ? countSub(html, 'class="bridge-faq-item"')
    : (html.match(/<details\b[^>]*class="faq"/g) || []).length;
  equal(`${slug}: FAQ count`, faqCount, 6);
  equal(`${slug}: related cards count`, countSub(html, slug === 'commission-calculator' ? 'class="commission-related-card"' : slug === 'bridge-loan-calculator' ? 'class="bridge-related-card"' : 'class="related-card"'), 3);
  check(`${slug}: content guidance`, slug === 'commission-calculator'
    ? html.includes('commission-jumps') && html.includes('id="formulas"')
    : slug === 'bridge-loan-calculator'
      ? html.includes('bridge-jumps') && html.includes('id="formulas"')
    : html.includes('How to use:') || (slug === 'mortgage-calculator' && html.includes('<h2>How to Use the Mortgage Calculator</h2>')));
  if (!['mortgage-calculator', 'property-investment-calculator', 'capital-gains-tax-calculator'].includes(slug)) {
    check(`${slug}: formula box`, slug === 'commission-calculator'
      ? html.includes('class="commission-formula-card"') && html.includes('id="formulas"')
      : slug === 'bridge-loan-calculator'
        ? html.includes('bridge-formula-card') && html.includes('id="formulas"')
      : html.includes('class="formula-box"'));
  }
}

const toolsCss = read('assets/tools.css');
for (const tok of ['.calculator-layout > *', '.result-number', '.result-tiles', '.faq', '.formula-box', '.related-cards', '.sticky-result', '.tool-btn', '.breakdown-track', '.breakdown-legend', '[hidden]']) {
  check(`tools.css has ${tok}`, toolsCss.includes(tok));
}
check('tools.css mobile single-col & 3-tile & slider alignment guards', toolsCss.includes('@media (max-width: 760px)') && toolsCss.includes('grid-template-columns: minmax(0, 1fr)') && toolsCss.includes('.result-tiles.tiles-3 .result-tile > b') && toolsCss.includes('font-family: var(--font-display)') && !toolsCss.includes('@import'));
const commissionCss = read('commission-calculator/calculator.css');
check('commission guide grid prevents narrow-screen intrinsic overflow', commissionCss.includes('.commission-guide { display: grid; grid-template-columns: minmax(0, 1fr)') && commissionCss.includes('.commission-guide > * { min-width: 0; }'));
check('commission tables align labels and values by column', commissionCss.includes('.commission-rate-table th:first-child') && commissionCss.includes('.commission-comparison-table th:not(:first-child)') && commissionCss.includes('.commission-split-model-table td:nth-child(2)'));
check('desktop examples reserve seven of twelve columns for fee comparison', commissionCss.includes('@media (min-width: 1024px)') && commissionCss.includes('grid-template-columns: repeat(12, minmax(0, 1fr))') && commissionCss.includes('grid-column: span 7'));
check('commission header and footer align with main wrapper', commissionCss.includes('.commission-page .header .wrap') && commissionCss.includes('.commission-page .footer .wrap'));
check('w7 calculator narrative checks (CGT sources, Cap Rate, NOI, Bridge, Mistakes)', (() => {
  const cgtH = read('capital-gains-tax-calculator/index.html');
  const capH = read('cap-rate-calculator/index.html');
  const noiH = read('noi-calculator/index.html');
  const brH = read('bridge-loan-calculator/index.html');
  return ['irs.gov/publications/p523', 'irs.gov/taxtopics/tc409', 'irs.gov/publications/p544', 'irs.gov/publications/p946', 'net-investment-income-tax'].every((u) => cgtH.includes(u))
    && capH.includes('<h2>The cap rate formula</h2>') && capH.includes('5.66%')
    && noiH.includes('why the mortgage stays out') && noiH.includes('absorbs 37.90%')
    && brH.includes('How Bridge Loan Cost and LTV Are Calculated') && brH.includes('Total Financing Cost = Total Interest + Origination Fee + Closing Costs');
})());
const bridgePage = read('bridge-loan-calculator/index.html');
const bridgeCss = stripComments(read('bridge-loan-calculator/calculator.css'));
check('bridge Search Console copy and result deduction sign', [
  'Estimate your total bridge financing cost, monthly bridge loan payment, maximum LTV or CLTV limit, and net proceeds before requesting a lender or bridging loan quote.',
  'A bridge loan (often called a bridging loan or bridging mortgage in the UK)',
  'Resulting CLTV = (Total Debt ÷ Property Value) × 100',
  'How to Calculate Bridge Loan Payment &amp; Total Cost',
  'Current bridge loan rates run higher than conventional mortgages because terms are short',
  '−$360,000',
  '−$27,000',
].every((text) => bridgePage.includes(text)));
check('bridge final polish preserves white band, pills, accordion, table and footer alignment', [
  'background: #FFFFFF;', 'border-bottom: 1px solid #E2E8F0;',
  'background: #0F766E;', "content: '+';", "content: '\\2212';",
  '.bridge-benchmark-table th:nth-child(n+3)',
  'body.bridge-page .footer .wrap { width: min(calc(100% - 64px), 1100px); }',
].every((text) => bridgeCss.includes(text)));
check('kept CSS hooks present', read('mortgage-calculator/calculator.css').includes('.mortgage-current-term') && read('property-investment-calculator/index.html').includes('class="inv-verdict"') && read('capital-gains-tax-calculator/calculator.css').includes('.cgt-row[hidden]') && read('noi-calculator/calculator.css').includes('.panel-heading') && !read('noi-calculator/calculator.css').includes('var(--noi-') && !read('commission-calculator/calculator.css').includes('.guide-section'));
for (const [slug, dead] of Object.entries({
  'mortgage-calculator': ['.mortgage-breakdown', '.mortgage-total-row', '.mortgage-saved-row'],
  'commission-calculator': ['.commission-breakdown', '.commission-seller-row'],
  'rent-vs-buy-calculator': ['.rent-bar-track', '.afford-total-row'],
  'cap-rate-calculator': ['.cap-tiles', '.cap-bottom-bar', '.cap-note', '.cap-group', '.cap-strip', '.cap-faq'],
  'roi-calculator': ['.roi-verdict', '.roi-tiles', '.roi-row', '.roi-track'],
  'property-investment-calculator': ['.inv-tiles', '.inv-row', '.inv-track', '.inv-btn'],
  'capital-gains-tax-calculator': ['.cgt-tile', '.cgt-verdict', '.sale-bar', '.gain-bar'],
  'noi-calculator': ['.noi-verdict', '.noi-tiles', '.noi-row', '.noi-track', 'var(--noi-'],
})) {
  const css = stripComments(read(`${slug}/calculator.css`));
  for (const d of dead) check(`${slug} CSS free of dead ${d}`, !css.includes(d));
}

console.log(`PASS calculators-engines: ${passed} assertions verified across 30 tools & 10 contracts.`);
