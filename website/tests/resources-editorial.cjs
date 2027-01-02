const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { distRoot, readDist } = require('./helpers/site-helpers.cjs');

const root = distRoot();
const read = (file) => readDist(root, file);
let passed = 0;
function check(name, value) { assert(value, name); passed++; }
function equal(name, actual, expected) { assert.deepEqual(actual, expected, name); passed++; }

const hub = read('resources/index.html');
const mortgage = read('mortgage-payments/index.html');
const commission = read('real-estate-commission/index.html');
const affordability = read('how-much-house-can-i-afford/index.html');
const caprate = read('what-is-a-good-cap-rate/index.html');
const rentvsbuy = read('should-i-rent-or-buy-a-house/index.html');
const wholesale = read('70-percent-rule-wholesale-real-estate/index.html');
const bridgeloan = read('bridge-loan-cost/index.html');
const howto = read('how-to-calculate-real-estate-commission/index.html');
const investment = read('how-to-analyze-an-investment-property/index.html');
const cashflow = read('how-to-calculate-cash-flow-on-a-rental-property/index.html');
const realestatetools = read('real-estate-tools/index.html');
const articles = { commission, mortgage, affordability };

// 1. Live calculator verification of the nine worked-example outputs in guide articles.
for (const name of ['commission', 'mortgage', 'home-affordability']) {
  const page = read(`${name}-calculator/index.html`);
  const nodes = {};
  for (const match of page.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    nodes[match[1]] = { value: match[0].match(/\bvalue="([^"]*)"/)?.[1] || '', textContent: '', addEventListener() {} };
  }
  const inputs = [...page.matchAll(/<input[^>]+\bid="([^"]+)"/g)].map((m) => nodes[m[1]]);
  const script = read(`${name}-calculator/calculator.js`);
  if (name === 'home-affordability') nodes['monthly-budget'].value = '2333.33';
  if (name === 'commission') {
    nodes['agent-role'].value = 'both';
    nodes['transaction-fee'].value = '295';
  }
  vm.runInNewContext(script, {
    Intl,
    document: {
      querySelector: (selector) => (selector === `#${name}-form` ? nodes[`${name}-form`] : null),
      querySelectorAll: (selector) => (selector === `#${name}-form input` ? inputs : []),
      getElementById: (id) => nodes[id],
    },
  });
  const keys = name === 'commission'
    ? ['commission-total', 'commission-agent', 'commission-net']
    : name === 'home-affordability'
      ? ['afford-price', 'afford-loan', 'afford-monthly', 'cash-to-close']
      : ['loan-amount', 'monthly-payment'];
  const article = articles[name === 'home-affordability' ? 'affordability' : name];
  for (const key of keys) {
    const displayed = article.match(new RegExp(`data-example="${key}">([^<]+)`))?.[1];
    equal(`Example matches calculator for ${name}:${key}`, displayed, nodes[key].textContent);
  }
}

// 2. Resources hub checks.
check('hub H1', hub.includes('<h1>Real Estate Resources</h1>'));
check('hub no eyebrow', !hub.includes('<span class="eyebrow">Resources</span>'));
check('hub intro copy', hub.includes('Practical guides to buying, selling, financing and investing in real estate.'));
check('hub no pre-launch notice', !/No standalone guides|Before launch|Working name|Static demonstration/.test(hub));
equal('exactly eleven article cards', (hub.match(/class="article-card"/g) || []).length, 11);
check('real estate tools card', hub.includes('<h2 id="real-estate-tools-title">Real Estate Tools: Which Calculator to Use</h2>') && hub.includes('href="../real-estate-tools/"'));
check('mortgage card', hub.includes('<h2 id="mortgage-title">Understanding Mortgage Payments</h2>') && hub.includes('href="../mortgage-payments/"'));
check('commission card', hub.includes('<h2 id="commission-title">Understanding Real Estate Commission</h2>') && hub.includes('href="../real-estate-commission/"'));
check('affordability card', hub.includes('<h2 id="affordability-title">How Much House Can I Afford?</h2>') && hub.includes('href="../how-much-house-can-i-afford/"'));
check('cap rate card', hub.includes('<h2 id="cap-rate-title">What Is a Good Cap Rate?</h2>') && hub.includes('href="../what-is-a-good-cap-rate/"'));
check('rent vs buy card', hub.includes('<h2 id="rent-vs-buy-title">Should I Rent or Buy a House?</h2>') && hub.includes('href="../should-i-rent-or-buy-a-house/"'));
check('wholesale card', hub.includes('<h2 id="wholesale-title">The 70% Rule in Wholesale Real Estate</h2>') && hub.includes('href="../70-percent-rule-wholesale-real-estate/"'));
check('bridge loan card', hub.includes('<h2 id="bridge-loan-title">How Much Does a Bridge Loan Cost?</h2>') && hub.includes('href="../bridge-loan-cost/"'));
check('no dates on cards', !hub.includes('card-date') && !/<time[\s>]/.test(hub));
check('no search/filter/newsletter on hub', !/article-search|category-filter|newsletter/.test(hub));

for (const [name, id] of [
  ['investment', 'investment-analysis-guide'],
  ['mortgage', 'mortgage-guide'],
  ['commission', 'commission-guide'],
  ['affordability', 'affordability-guide'],
  ['cap rate', 'cap-rate-guide'],
  ['rent vs buy', 'rent-vs-buy-guide'],
  ['wholesale', 'wholesale-guide'],
  ['bridge loan', 'bridge-loan-guide'],
]) {
  const card = hub.match(new RegExp(`<article class="article-card" id="${id}">[\\s\\S]*?</article>`))[0];
  const desc = card.match(/<p class="article-card-desc">([\s\S]*?)<\/p>/)[1].replace(/<[^>]+>/g, '');
  const words = desc.trim().split(/\s+/).length;
  check(`${name} card description 25-40 words (${words})`, words >= 25 && words <= 40);
  check(`${name} card single link`, (card.match(/<a\s/g) || []).length === 1);
}

for (const id of [
  'mortgage-guide', 'commission-guide', 'affordability-guide', 'cap-rate-guide',
  'rent-vs-buy-guide', 'available-title', 'mortgage-title',
  'commission-title', 'affordability-title', 'cap-rate-title', 'rent-vs-buy-title',
]) {
  check(`hub anchor #${id}`, hub.includes(`id="${id}"`));
}

const footer = hub.match(/<footer[\s\S]*?<\/footer>/)[0];
check('hub footer brand', footer.includes('data-brand-name') && footer.includes('href="../about/"'));

// 3. Standalone articles: identity, SEO, CSP, educational limitations & cross-links.
for (const [name, page, slug, title] of [
  ['investment', investment, 'how-to-analyze-an-investment-property', 'How to Analyze an Investment Property Before Buying'],
  ['mortgage', mortgage, 'mortgage-payments', 'Understanding Mortgage Payments'],
  ['commission', commission, 'real-estate-commission', 'Understanding Real Estate Commission'],
  ['affordability', affordability, 'how-much-house-can-i-afford', 'How Much House Can I Afford?'],
  ['cap rate', caprate, 'what-is-a-good-cap-rate', 'What Is a Good Cap Rate for a Rental Property?'],
  ['rent vs buy', rentvsbuy, 'should-i-rent-or-buy-a-house', 'Should I Rent or Buy a House?'],
  ['wholesale', wholesale, '70-percent-rule-wholesale-real-estate', 'The 70% Rule in Wholesale Real Estate: Formula, Example, and Maximum Allowable Offer'],
  ['bridge loan', bridgeloan, 'bridge-loan-cost', 'How Much Does a Bridge Loan Cost?'],
  ['commission how-to', howto, 'how-to-calculate-real-estate-commission', 'How to Calculate Real Estate Commission'],
  ['cash flow how-to', cashflow, 'how-to-calculate-cash-flow-on-a-rental-property', 'How to Calculate Cash Flow on a Rental Property: Formula & Example'],
  ['real estate tools', realestatetools, 'real-estate-tools', 'Real Estate Tools: Which Calculator to Use for Buying, Investing and Selling'],
]) {
  equal(`${name} exactly one H1`, (page.match(/<h1>/g) || []).length, 1);
  check(`${name} H1 text`, page.includes(`<h1>${title}</h1>`));
  check(`${name} canonical`, page.includes(`rel="canonical" href="https://everyrealestatecalculator.com/${slug}/"`));
  check(`${name} shared stylesheet`, page.includes('href="../assets/resources.css"'));
  check(`${name} no breadcrumbs/metadata`, !/class="(?:breadcrumbs|article-meta|article-readtime|chip)"/.test(page));
  check(`${name} no inline scripts`, !/<script(?![^>]*\bsrc=)(?![^>]*\btype=["']application\/ld\+json["'])/i.test(page));
  check(`${name} no inline handlers`, !/<[^>]*\son[a-z]+\s*=/i.test(page));
  check(`${name} no invented date`, !/<time[\s>]/.test(page) && !page.includes('Last updated'));
}

for (const slug of ['property-investment','rental-property','mortgage','cap-rate','cash-flow','roi','noi']) {
  check('Investment guide links to ' + slug, investment.includes('href="../' + slug + '-calculator/"'));
}
for (const [label, page] of [['property tool', read('property-investment-calculator/index.html')], ['cash flow', cashflow], ['cap rate', caprate], ['bridge loan', bridgeloan]]) {
  check(label + ' links to investment analysis', page.includes('href="../how-to-analyze-an-investment-property/'));
}
for (const schema of ['Article','BreadcrumbList']) check('Investment guide schema ' + schema, investment.includes('"@type":"' + schema + '"'));
check('mortgage article limitations & formula', mortgage.includes('At 0% interest') && mortgage.includes('HOA dues') && mortgage.includes('<summary>See the payment formula</summary>'));
check('commission article limitations', commission.includes('taxes, referral payments'));
check('mortgage article links its calculator', mortgage.includes('href="../mortgage-calculator/"'));
check('commission article links its calculator', commission.includes('href="../commission-calculator/"'));
check('affordability article links its calculator', affordability.includes('href="../home-affordability-calculator/"'));
check('cap rate article links its calculator', caprate.includes('href="../cap-rate-calculator/"'));
check('rent vs buy article links its calculator', rentvsbuy.includes('href="../rent-vs-buy-calculator/"'));
check('wholesale article links its calculator', wholesale.includes('href="../wholesale-calculator/"'));
check('bridge loan article links its calculator', bridgeloan.includes('href="../bridge-loan-calculator/"'));
check('commission how-to article links its calculator', howto.includes('href="../commission-calculator/"'));
check('cash flow how-to article links its calculator', cashflow.includes('href="../cash-flow-calculator/"'));
check('real estate tools links weak pages', ['commercial-loan-calculator','cash-flow-calculator','down-payment-calculator','buy-and-hold-calculator','value-add-calculator','absorption-rate-calculator','mao-calculator','avm-calculator','bridge-loan-calculator','commission-calculator'].every((slug) => realestatetools.includes(`href="../${slug}/"`)));
check('real estate tools FAQ schema', realestatetools.includes('FAQPage'));
check('rent vs buy links affordability guide', rentvsbuy.includes('href="../how-much-house-can-i-afford/"'));
check('cap rate links affordability guide', caprate.includes('href="../how-much-house-can-i-afford/"'));
check('articles cross-link', mortgage.includes('href="../how-much-house-can-i-afford/"') && commission.includes('href="../mortgage-payments/"'));
check('affordability links mortgage guide', affordability.includes('href="../mortgage-payments/"'));
check('mortgage fix: added when entered', mortgage.includes('plus property tax, homeowner insurance, HOA dues and PMI whenever you enter them'));
check('mortgage fix: old exclusion removed', !mortgage.includes('The result excludes property taxes') && !mortgage.includes('It does not model rate changes, extra payments'));
check('commission mode/role accuracy', commission.includes('the entered rate describes your selected side unless you choose Both sides') && commission.includes('Your percentage of the applicable side after the referral / franchise fee.'));

for (const title of [
  'How to Analyze an Investment Property Before Buying',
  'Understanding Mortgage Payments', 'Understanding Real Estate Commission',
  'How Much House Can I Afford?', 'What Is a Good Cap Rate?',
  'Should I Rent or Buy a House?', 'The 70% Rule in Wholesale Real Estate',
  'How Much Does a Bridge Loan Cost?', 'How to Calculate Real Estate Commission',
  'How to Calculate Cash Flow on a Rental Property', 'Real Estate Tools: Which Calculator to Use',
]) {
  check(`${title} distinct aria-label`, hub.includes(`aria-label="Read article: ${title}"`));
}

for (const [id, category, minutes] of [
  ['mortgage-guide', 'Mortgage', '3'], ['commission-guide', 'For agents', '2'],
  ['affordability-guide', 'Buying', '8'], ['cap-rate-guide', 'Investing', '10'],
  ['rent-vs-buy-guide', 'Buying', '15'], ['wholesale-guide', 'Investing', '9'],
  ['bridge-loan-guide', 'Buying', '7'], ['calculate-commission-guide', 'For agents', '10'],
  ['investment-analysis-guide', 'Investing', '8'],
  ['cash-flow-guide', 'Investing', '9'], ['real-estate-tools-guide', 'Guides', '9'],
]) {
  const card = hub.match(new RegExp(`<article class="article-card" id="${id}">[\\s\\S]*?</article>`))[0];
  check(`${id} card badge`, card.includes(`<span class="chip">${category}</span>`));
  check(`${id} card reading time`, card.includes(`<span class="read-time">${minutes} min read</span>`));
}

// 4. Sitemap & centralized Resources CSS.
const sm = read('sitemap.xml');
equal('sitemap 50 URLs', (sm.match(/<loc>/g) || []).length, 50); // 50 content pages; custom 404 excluded
check('sitemap excludes 404', !sm.includes('/404'));
for (const urlPath of [
  'privacy-policy/', 'terms/',
  'mortgage-payments/', 'real-estate-commission/',
  'commission-calculator/',
  'bridge-loan-calculator/',
  'how-much-house-can-i-afford/', 'what-is-a-good-cap-rate/',
  'should-i-rent-or-buy-a-house/', '70-percent-rule-wholesale-real-estate/',
  'how-to-analyze-an-investment-property/', 'bridge-loan-cost/', 'how-to-calculate-real-estate-commission/',
  'cash-flow-calculator/', 'how-to-calculate-cash-flow-on-a-rental-property/', 'arv-calculator/',
  'rental-property-calculator/', 'commercial-loan-calculator/', 'cost-segregation-calculator/', 'cma-calculator/',
  'fair-market-value-calculator/', 'absorption-rate-calculator/', '1-percent-rule-calculator/', 'carrying-costs-calculator/',
  'mao-calculator/', 'buy-and-hold-calculator/', 'avm-calculator/', 'value-add-calculator/', 'real-estate-tools/',
]) {
  check(`sitemap includes ${urlPath}`, sm.includes(`<loc>https://everyrealestatecalculator.com/${urlPath}</loc>`));
}

const css = read('assets/resources.css');
check('shared resources.css in assets', fs.existsSync(path.join(root, 'assets/resources.css')));
check('page-local resources.css removed', !fs.existsSync(path.join(root, 'resources/resources.css')));
check('display font token in resources.css', css.includes('font-family:var(--font-display)'));
check('grid tokens in shared css', css.includes('grid-template-columns: repeat(3, minmax(0, 1fr))') && css.includes('border-radius: 15px'));

console.log(`PASS resources-editorial: ${passed} checks verified (9 live worked-example outputs, 11 guides, hub anchors, sitemap & shared CSS).`);
