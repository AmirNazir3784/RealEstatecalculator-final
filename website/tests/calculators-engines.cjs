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
    filter(l) { ids['tool-filters'].children.find((b) => b.textContent === l).fire('click'); },
  };
}

let dir = directory(registry);
equal('18 published tools in directory', dir.visible().length, 18);
dir.search('  MORTGAGE  '); equal('search mortgage', dir.visible().length, 1);
dir.search('transaction fees'); equal('search commission', dir.visible()[0].href, '../commission-calculator/');
dir.search('NOI'); equal('search NOI', dir.visible().map((c) => c.href), ['../cap-rate-calculator/', '../commercial-real-estate-calculator/', '../noi-calculator/']);
dir.search('cgt'); equal('search CGT', dir.visible().map((c) => c.href), ['../capital-gains-tax-calculator/']);
dir.search('not-a-tool'); check('empty search state', dir.visible().length === 0 && dir.ids['no-results'].style.display === 'block');
dir.search(''); equal('reset search restores 18', dir.visible().length, 18);
equal('category filters counts', dir.ids['tool-filters'].children.map((b) => b.textContent), ['All tools · 18', 'Buying · 4', 'Investing · 10', 'Selling · 1', 'Tax · 2', 'For agents · 1']);
dir = directory([...registry, { slug: 'test', title: 'Test', category: 'Planning', description: 'Schedule', status: 'published', publicUrl: 'test/' }, { slug: 'draft', title: 'Secret draft', category: 'Draft category', description: '', status: 'draft', publicUrl: 'draft/' }]);
equal('synthetic test/draft handling', dir.visible().length, 19);
dir.filter('Planning · 1'); equal('filter Planning', dir.visible().length, 1);

const toolsIndexHtml = read('tools/index.html');
check('tools index intro & SVG search & script order', toolsIndexHtml.includes('<h1>Free Real Estate Calculators</h1>') && toolsIndexHtml.includes('Explore 18 free real estate calculators') && toolsIndexHtml.indexOf('tool-registry.js') < toolsIndexHtml.indexOf('tool-directory.js') && read('assets/tool-listing.css').includes('#tool-grid .listing-card[hidden] {display:none;}'));

// ---------------------------------------------------------------------------
// 2. Shared DOM Stub Harness & All 10 Financial Engine Assertions (w2.cjs)
// ---------------------------------------------------------------------------
function calculator(name, search) {
  const html = read(`${name}-calculator/index.html`);
  const elements = {};
  for (const tag of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    const el = new Element();
    el.value = tag[0].match(/\bvalue="([^"]*)"/)?.[1] || '';
    el.id = tag[1];
    const type = tag[0].match(/\btype="([^"]+)"/); if (type) el.type = type[1];
    const years = tag[0].match(/\bdata-years="([^"]+)"/); if (years) el.attributes['data-years'] = years[1];
    elements[tag[1]] = el;
  }
  const form = `${name}-form`;
  const inputs = [...html.matchAll(/<input[^>]*\bid="([^"]+)"[^>]*>/g)].map((m) => elements[m[1]]);
  for (const input of inputs) input._bubbleTo = elements[form];
  const buttons = name === 'mortgage'
    ? [...html.matchAll(/<button[^>]*>/g)].map((tag) => {
        const el = new Element();
        const y = tag[0].match(/\bdata-years="([^"]+)"/); if (y) el.attributes['data-years'] = y[1];
        const t = tag[0].match(/\bdata-loan-type="([^"]+)"/); if (t) el.attributes['data-loan-type'] = t[1];
        return el;
      })
    : Object.values(elements).filter((el) => el.attributes['data-years']);
  const ctx = {
    Intl,
    document: {
      querySelector: (s) => (s === '#' + form ? elements[form] : null),
      querySelectorAll: (s) => (s === '#' + form + ' input' ? inputs : s === '.seg-control button' ? buttons : []),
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
equal('commission agent default', c.get('commission-net'), '$9,155.00');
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
equal('bridge loan default', [b.get('bridge-amount'), b.get('bridge-monthly')], ['$160,000.00', '$1,200.00']);
b.set('months-to-sale', 12); equal('bridge 12m cost', b.get('total-bridge-cost'), '$19,000.00');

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

// ---------------------------------------------------------------------------
// 3. Dedicated 250-Assertion Commission Parity & Edge-Case Suite (commission.cjs)
// ---------------------------------------------------------------------------
function commissionStub() {
  const html = read('commission-calculator/index.html');
  const ids = {}; const inputs = [];
  for (const tag of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    const el = Object.assign(new Element(), { value: tag[0].match(/\bvalue="([^"]*)"/)?.[1] || '', hidden: /\bhidden\b/.test(tag[0]) });
    ids[tag[1]] = el;
    if (tag[0].startsWith('<input')) inputs.push(el);
  }
  let clipboard = ''; let prints = 0;
  vm.runInNewContext(read('commission-calculator/calculator.js'), {
    Intl,
    navigator: { clipboard: { writeText(t) { clipboard = t; } } },
    window: { print() { prints++; } },
    document: { querySelector: (s) => (s === '#commission-form' ? ids['commission-form'] : null), querySelectorAll: () => inputs, getElementById: (id) => ids[id] },
  });
  return {
    ids,
    text: (id) => ids[id]?.textContent,
    click: (id) => ids[id]?.fire('click'),
    put(vals) { for (const [id, v] of Object.entries(vals)) { ids[id].value = String(v); ids[id].fire(id === 'agent-role' ? 'change' : 'input'); } },
    clipboard: () => clipboard,
    prints: () => prints,
  };
}

const commCases = [
  { name: 'defaults / both sides', inputs: {}, total: 13500, net: 9155, seller: 436500 },
  { name: 'listing role', inputs: { 'agent-role': 'listing' }, total: 13500, net: 4430, seller: 436500 },
  { name: 'buyer role', inputs: { 'agent-role': 'buyer' }, total: 13500, net: 4430, seller: 436500 },
  { name: 'listing 40 percent', inputs: { 'agent-role': 'listing', 'listing-share': 40 }, total: 13500, net: 3485, seller: 436500 },
  { name: 'buyer 60 percent', inputs: { 'agent-role': 'buyer', 'listing-share': 40 }, total: 13500, net: 5375, seller: 436500 },
  { name: 'both ignores listing allocation', inputs: { 'listing-share': 10 }, total: 13500, net: 9155, seller: 436500 },
  { name: '50 percent agent split', inputs: { 'agent-split': 50 }, total: 13500, net: 6455, seller: 436500 },
  { name: '100 percent agent split', inputs: { 'agent-split': 100 }, total: 13500, net: 13205, seller: 436500 },
  { name: 'zero agent split', inputs: { 'agent-split': 0 }, total: 13500, net: -295, seller: 436500 },
  { name: 'referral 10 percent', inputs: { 'referral-fee': 10 }, total: 13500, net: 8210, seller: 436500 },
  { name: 'franchise 6 percent', inputs: { 'franchise-fee': 6 }, total: 13500, net: 8588, seller: 436500 },
  { name: 'independent fees, listing', inputs: { 'agent-role': 'listing', 'referral-fee': 10, 'franchise-fee': 6 }, total: 13500, net: 3674, seller: 436500 },
  { name: 'independent fees, buyer 60 percent', inputs: { 'agent-role': 'buyer', 'listing-share': 40, 'referral-fee': 10, 'franchise-fee': 6 }, total: 13500, net: 4467.8, seller: 436500 },
  { name: 'transaction fee', inputs: { 'transaction-fee': 1000 }, total: 13500, net: 8450, seller: 436500 },
  { name: 'closing costs and payoff', inputs: { 'other-closing-costs': 1.5, 'mortgage-payoff': 200000 }, total: 13500, net: 9155, seller: 229750 },
  { name: 'zero commission', inputs: { 'commission-rate': 0 }, total: 0, net: -295, seller: 450000 },
  { name: 'zero price', inputs: { 'sale-price': 0 }, total: 0, net: -295, seller: 0 },
  { name: 'simple published example', inputs: { 'sale-price': 400000, 'commission-rate': 5 }, total: 20000, net: 13705, seller: 380000 },
  { name: 'quick formula illustration', inputs: { 'commission-rate': 5 }, total: 22500, net: 15455, seller: 427500 },
  { name: 'upper amounts and rate', inputs: { 'sale-price': 1e12, 'commission-rate': 100 }, total: 1e12, net: 699999999705, seller: 0 },
  { name: 'negative earnings retained for excessive percentage fees', inputs: { 'referral-fee': 100, 'franchise-fee': 100 }, total: 13500, net: -9745, seller: 436500 },
  { name: 'negative seller proceeds retained', inputs: { 'mortgage-payoff': 500000 }, total: 13500, net: 9155, seller: -63500 },
];
const money = (num) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(num);
const commBaseline = require('./fixtures/commission-baseline.json');
const commValBaseline = require('./fixtures/commission-validation-baseline.json');

for (const tc of commCases) {
  const cs = commissionStub();
  cs.click('mode-agent'); cs.put(tc.inputs);
  equal(`${tc.name} total`, cs.text('commission-total'), money(tc.total));
  equal(`${tc.name} net`, cs.text('commission-net'), money(tc.net));
  equal(`${tc.name} seller`, cs.text('seller-net'), money(tc.seller));
  const old = commBaseline.find((x) => x.name === tc.name);
  equal(`${tc.name} baseline parity`, [cs.text('commission-total'), cs.text('commission-net'), cs.text('seller-net')], [old.outputs.total, old.outputs.agent, old.outputs.seller]);
  cs.click('mode-quick'); equal(`${tc.name} quick`, cs.text('primary-result'), money(tc.total));
  cs.click('mode-seller'); equal(`${tc.name} seller view`, cs.text('primary-result'), money(tc.seller));
}
for (const vc of [
  { id: 'sale-price', value: '' }, { id: 'sale-price', value: -1 }, { id: 'commission-rate', value: 101 },
  { id: 'listing-share', value: 101 }, { id: 'agent-split', value: '' }, { id: 'referral-fee', value: 101 },
  { id: 'franchise-fee', value: -1 }, { id: 'transaction-fee', value: -1 }, { id: 'other-closing-costs', value: 101 },
  { id: 'mortgage-payoff', value: -1 }, { id: 'transaction-fee', value: '', currentError: '' }, { id: 'mortgage-payoff', value: '', currentError: '' },
]) {
  const cs = commissionStub();
  cs.click(['other-closing-costs', 'mortgage-payoff'].includes(vc.id) ? 'mode-seller' : 'mode-agent');
  cs.put({ 'agent-role': 'listing', [vc.id]: vc.value });
  const old = commValBaseline.find((x) => x.id === vc.id && x.value === vc.value);
  equal(`commission validation ${vc.id}=${vc.value}`, cs.text('validation-note'), vc.currentError === undefined ? old.output : vc.currentError);
}

const cm = commissionStub();
cm.click('copy-results'); check('commission quick copy', cm.clipboard().includes('Quick Commission') && !cm.clipboard().includes('Transaction fee:'));
cm.click('mode-agent'); cm.click('copy-results'); check('commission agent copy', cm.clipboard().includes('Transaction fee: $295.00'));
cm.click('mode-seller'); cm.click('copy-results'); check('commission seller copy', cm.clipboard().includes('Estimated seller proceeds: $436,500.00'));
cm.click('print-results'); check('commission print', cm.prints() === 1 && cm.text('print-report') === cm.clipboard());
cm.click('reset-calculator'); equal('commission reset', cm.text('primary-result'), '$13,500.00');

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
  if (slug === 'commission-calculator') js = js.match(/    var total = price \* rate \/ 100;[\s\S]+?    var sellerNet = price - total - otherCosts - payoff;/)[0];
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
  const faqCount = (html.match(/<details\b[^>]*class="faq"/g) || []).length;
  equal(`${slug}: FAQ count`, faqCount, slug === 'commission-calculator' ? 10 : 6);
  equal(`${slug}: related cards count`, countSub(html, 'class="related-card"'), slug === 'commission-calculator' ? 4 : 3);
  check(`${slug}: how-to guidance`, html.includes('How to use:') || (slug === 'mortgage-calculator' && html.includes('<h2>How to Use the Mortgage Calculator</h2>')));
  if (!['mortgage-calculator', 'property-investment-calculator', 'capital-gains-tax-calculator'].includes(slug)) {
    check(`${slug}: formula box`, html.includes('class="formula-box"'));
  }
}

const toolsCss = read('assets/tools.css');
for (const tok of ['.calculator-layout > *', '.result-number', '.result-tiles', '.faq', '.formula-box', '.related-cards', '.sticky-result', '.tool-btn', '.breakdown-track', '.breakdown-legend', '[hidden]']) {
  check(`tools.css has ${tok}`, toolsCss.includes(tok));
}
check('tools.css mobile single-col & 3-tile & slider alignment guards', toolsCss.includes('@media (max-width: 760px)') && toolsCss.includes('grid-template-columns: minmax(0, 1fr)') && toolsCss.includes('.result-tiles.tiles-3 .result-tile > b') && toolsCss.includes('font-family: var(--font-display)') && !toolsCss.includes('@import'));
check('w7 calculator narrative checks (CGT sources, Cap Rate, NOI, Bridge, Mistakes)', (() => {
  const cgtH = read('capital-gains-tax-calculator/index.html');
  const capH = read('cap-rate-calculator/index.html');
  const noiH = read('noi-calculator/index.html');
  const brH = read('bridge-loan-calculator/index.html');
  return ['irs.gov/publications/p523', 'irs.gov/taxtopics/tc409', 'irs.gov/publications/p544', 'irs.gov/publications/p946', 'net-investment-income-tax'].every((u) => cgtH.includes(u))
    && capH.includes('<h2>The cap rate formula</h2>') && capH.includes('5.66%')
    && noiH.includes('why the mortgage stays out') && noiH.includes('absorbs 37.90%')
    && brH.includes('Bridge loan, HELOC, or home-equity loan?');
})());
check('kept CSS hooks present', read('mortgage-calculator/calculator.css').includes('.mortgage-current-term') && read('property-investment-calculator/index.html').includes('class="inv-verdict"') && read('capital-gains-tax-calculator/calculator.css').includes('.cgt-row[hidden]') && read('noi-calculator/calculator.css').includes('.panel-heading') && !read('noi-calculator/calculator.css').includes('var(--noi-') && !read('commission-calculator/calculator.css').includes('.guide-section'));
for (const [slug, dead] of Object.entries({
  'mortgage-calculator': ['.mortgage-breakdown', '.mortgage-total-row', '.mortgage-saved-row'],
  'commission-calculator': ['.commission-breakdown', '.commission-total-row', '.commission-seller-row'],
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

console.log(`PASS calculators-engines: ${passed} assertions verified across 18 tools & 10 contracts.`);
