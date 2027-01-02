// Consolidated website shell, SEO, navigation, branding, homepage & editorial guards.
// Covers checks previously split across h1, w4, w5a, w6, w7 (site-wide),
// w8 (menus/headers/SEO/site.js), brand-accessibility, and about-editorial.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { distRoot, readDist, htmlPages, loadRegistry, Element } = require('./helpers/site-helpers.cjs');

const root = distRoot();
const read = (file) => readDist(root, file);
const hash = (text) => crypto.createHash('sha256').update(text).digest('hex');

let passed = 0;
function check(name, value) { assert(value, name); passed++; }
function equal(name, actual, expected) { assert.deepEqual(actual, expected, name); passed++; }

const registry = loadRegistry(root);
const published = registry.filter((t) => t.status === 'published');

// ---------------------------------------------------------------------------
// 1. Homepage: registry alignment, search/filter, sections, FAQ & home CSS
// ---------------------------------------------------------------------------
const homeHtml = read('index.html');
const homeCss = read('assets/home.css');
for (const [page, expected] of [['index.html',0], ['real-estate-crm/index.html',5], ['about/index.html',1]]) {
  const images = read(page).match(/<img [^>]*fetchpriority="low"[^>]*>/g) || [];
  equal(page+' responsive product images',images.length,expected);
  for (const img of images) {
    check('deferred product image',img.includes('loading="lazy"') && img.includes('sizes="'));
    for (const candidate of img.match(/srcset="([^"]+)"/)[1].split(', ')) {
      const [src] = candidate.split(' ');
      check('image candidate '+src,fs.existsSync(path.resolve(root,path.dirname(page),src)));
    }
  }
}
check('homepage prioritizes demo poster without preloading the unused serif font',
  homeHtml.includes('as="image" href="video/poster.webp"') && !homeHtml.includes('source-serif-4-latin.woff2'));
check('directory retains its serif font preload',read('tools/index.html').includes('source-serif-4-latin.woff2'));
check('homepage solo agent positioning', homeHtml.includes('real estate CRM for solo agents') && homeHtml.includes('follow up with') && homeHtml.includes('Get free early access'));
check('homepage has no sticky search bar', !homeHtml.includes('id="sticky-search-form"') && !homeHtml.includes('home-sticky-search') && homeHtml.includes('href="mortgage-calculator/"'));

function renderHomeSearch(tools) {
  const ids = { 'home-search': new Element(), 'home-search-results': new Element(), 'home-search-status': new Element(), 'home-search-form': new Element() };
  let assignedUrl = null;
  const ctx = {
    window: { realEstateTools: tools, location: { assign: (u) => { assignedUrl = u; } } },
    document: { getElementById: (id) => ids[id], createElement: () => new Element() },
  };
  vm.runInNewContext(read('assets/tool-search.js'), ctx);
  vm.runInNewContext(read('assets/home.js'), ctx);
  return { ids, getAssignedUrl: () => assignedUrl };
}

equal('homepage search collapsed when empty', renderHomeSearch([...registry, { slug: 'draft', status: 'draft', publicUrl: 'draft/' }]).ids['home-search-results'].hidden, true);
equal('homepage empty registry', renderHomeSearch([]).ids['home-search-status'].textContent, 'No tools are published yet.');
equal('homepage undefined registry', renderHomeSearch(undefined).ids['home-search-results'].children.length, 0);

const liveHome = renderHomeSearch([...registry, { slug: 'draft', title: 'Hidden draft', status: 'draft', publicUrl: 'draft/' }]);
const hSearch = liveHome.ids['home-search'];
const hResults = liveHome.ids['home-search-results'];
const hStatus = liveHome.ids['home-search-status'];
for (const [q, expectedHrefs, expectedStatus] of [
  [' MORTGAGE ', ['mortgage-calculator/'], null],
  ['transaction fees', ['commission-calculator/'], null],
  ['draft', null, '0 tools found'],
  ['', null, '31 tools available'],
  ['Finance & numbers', null, '31 tools found'],
  ['NOI', ['cap-rate-calculator/', 'commercial-real-estate-calculator/', 'noi-calculator/'], null],
  ['DTI', ['debt-to-income-calculator/'], null],
  ['cgt', ['capital-gains-tax-calculator/'], null],
  ['net operating', ['cap-rate-calculator/', 'noi-calculator/'], null],
  ['vacancy', ['cap-rate-calculator/', 'rental-yield-calculator/', 'noi-calculator/'], null],
  ['mort', ['mortgage-calculator/', 'commercial-loan-calculator/'], null],
  ['how much house', ['down-payment-calculator/', 'home-affordability-calculator/'], null],
]) {
  hSearch.value = q;
  hSearch.fire('input');
  if (expectedHrefs) equal(`homepage search "${q}"`, hResults.children.map((c) => c.href), expectedHrefs);
  if (expectedStatus) equal(`homepage status "${q}"`, hStatus.textContent, expectedStatus);
}
hSearch.value = 'cap rate';
liveHome.ids['home-search-form'].fire('submit', { preventDefault() {} });
equal('homepage search submit jumps to top match', liveHome.getAssignedUrl(), 'cap-rate-calculator/');

const main = homeHtml.split('<main id="main">')[1].split('</main>')[0];
equal('homepage sections order', [...main.matchAll(/<section class="([^"]+)"/g)].map(m=>m[1]), ['hero frame','calculators','benefits frame','testimonials','reading','questions frame','closing']);
check('fictional samples disclosed and excluded from snippets', /<section class="testimonials"[^>]*data-nosnippet/.test(main) && main.includes('These fictional examples') && !/aggregateRating|"@type":"Review"/i.test(homeHtml));
equal('consistent signup actions', (main.match(/data-crm-link="signup" href="real-estate-crm\/#access"/g)||[]).length,2);
check('CRM details and calculator directory', main.includes('href="real-estate-crm/"') && main.includes('href="tools/"'));
check('inline muted looping tour without overlay', /<video [^>]*muted loop playsinline/.test(main) && !main.includes('id="play-tour"'));
check('native demo with captions and no secondary links', /<video [^>]*controls[^>]*preload="none"/.test(main) && main.includes('kind="captions"') && main.includes('src="video/realtorcrm-tour.mp4"') && !/Video summary|Open video/.test(main) && !main.includes("crm-followup-plans.webp"));
check('tour has matching schema', homeHtml.includes('VideoObject') && homeHtml.includes('PT35S'));
check('homepage tour waits for the visitor', !/<video\b[^>]*\bautoplay\b/i.test(main)
  && !/\btour\s*\.\s*(?:play\s*\(|autoplay\s*=)/.test(read('assets/home.js')));
for (const file of ['realtorcrm-tour.mp4','tour.vtt','poster.webp','today.webp','deals.webp']) check('tour asset '+file, fs.statSync(path.join(root,'video',file)).size>100);
const guides = main.split('class="guides"')[1].split('</div>')[0];
equal('three guide previews', (guides.match(/<a /g)||[]).length,3);
for(const [,url] of guides.matchAll(/href="([^"]+)"/g)) check('guide destination '+url,fs.existsSync(path.join(root,url,'index.html')));
equal('three product features', (main.match(/<article\b/g)||[]).length,3);
const caseLinks = [...main.split('class="popular"')[1].split('</div>')[0].matchAll(/href="([^"]+)"/g)].map(m=>m[1]);
const publishedUrls = Array.from(published, t=>t.publicUrl);
equal('six distinct calculators', new Set(caseLinks).size, 6);
for (const l of caseLinks) check('published calculator '+l, publishedUrls.includes(l));
equal('FAQ count', (main.split('id="faq-title"')[1].match(/<details>/g)||[]).length,5);
check('homepage FAQ access terms', main.includes('All '+published.length+' calculators are free to use') && main.includes('free during early access'));
for (const w of [1000, 760, 540]) check(`home CSS breakpoint ${w}px`, homeCss.includes(`max-width:${w}px`));
check('home CSS touch & menu safeguards', homeCss.includes('grid-template-columns:minmax(0,1fr)') && homeCss.includes('min-height:48px') && homeCss.includes('max-height:calc(100dvh - 68px);overflow-y:auto'));
check('home script order', homeHtml.indexOf('assets/tool-registry.js') < homeHtml.indexOf('assets/home.js'));

// ---------------------------------------------------------------------------
// 2. Shared Brand, Navigation, Footer, Pre-launch Guards & Frozen Hashes
// ---------------------------------------------------------------------------
const allHtmlFiles = htmlPages(root);
equal('expected 49 website pages', allHtmlFiles.length, 49); // index pages; custom 404 builds to 404.html (50th built page)
check('custom 404 page built', fs.existsSync(path.join(root, '404.html')) && read('404.html').includes('Page Not Found'));

const BANNED_LAUNCH = [
  'Working name, brand pending', 'Before launch', 'will be finalized before public launch',
  'Connect support email, app login, pricing and approved legal policies',
  'currently published Commission and Mortgage', 'current Commission and Mortgage',
  'The mortgage estimate excludes taxes, insurance', 'free Commission and Mortgage calculators, with clear inputs',
  'Follow-up Plans',
];
const brandLabel = 'Every Real Estate Calculator, homepage';

for (const file of allHtmlFiles) {
  const html = fs.readFileSync(file, 'utf8');
  const label = path.relative(root, file);
  for (const phrase of BANNED_LAUNCH) check(`${label}: stale wording absent (${phrase.slice(0, 28)})`, !html.includes(phrase));
  const rawFooter = html.match(/<footer class="footer">[\s\S]*?<\/footer>/)?.[0] || '';
  check(`${label}: footer present`, Boolean(rawFooter));
  const footer = rawFooter.replace(/\s+/g, ' ');
  check(`${label}: approved footer copy`, footer.includes('Practical tools for everyday decisions. RealtorCRM for the relationships behind them.') && footer.includes('Tools for the work behind every property.') && footer.includes('Explore the CRM'));
  const brandLinks = Array.from(html.matchAll(/<a\b[^>]*class="brand"[^>]*>[\s\S]*?<\/a>/g), (m) => m[0]);
  equal(`${label}: 2 brand links`, brandLinks.length, 2);
  for (const link of brandLinks) {
    check(`${label}: static brand aria-label`, link.includes(`aria-label="${brandLabel}"`));
    check(`${label}: no visible tagline`, !/Tools (?:·|&middot;) Software/.test(link));
  }
}

check('roi CSS retains mobile-overflow guard', /\.calculator-layout > \* \{ min-width: 0; \}/.test(read('roi-calculator/calculator.css')));

for (const tagline of ['Tools · Software · Guides', 'Tools & Guides', '']) {
  const brandNodes = [{}, {}];
  const link = { querySelector() { return tagline ? { textContent: tagline } : null; }, setAttribute(k, v) { this[k] = v; } };
  const doc = { title: 'About | Every Real Estate Calculator', querySelectorAll: (s) => (s === '[data-brand-name]' ? brandNodes : s === '.brand[aria-label]' ? [link] : []) };
  const config = read('assets/site-config.js').replace("brandName: 'Every Real Estate Calculator'", "brandName: 'Configured Brand'");
  vm.runInNewContext(config, { window: {}, document: doc });
  check(`configured brand update (${tagline || 'empty'})`, brandNodes.every((n) => n.textContent === 'Configured Brand'));
  equal(`configured brand aria-label (${tagline || 'empty'})`, link['aria-label'], `${['Configured Brand', tagline].filter(Boolean).join(' ')}, homepage`);
  equal(`configured title (${tagline || 'empty'})`, doc.title, 'About | Configured Brand');
}

function luminance(hex) {
  const rgb = hex.match(/\w\w/g).map((c) => parseInt(c, 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return rgb.reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrast(a, b) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const themeCss = read('assets/theme.css');
const hdrHex = themeCss.match(/\.brand-name em\s*\{[^}]*color:#([a-f0-9]{6})/i)[1];
const ftrHex = themeCss.match(/\.footer-top \.brand-name em\s*\{[^}]*color:#([a-f0-9]{6})/i)[1];
check('header tagline WCAG AA >= 4.5', contrast(hdrHex, 'FFFFFF') >= 4.5);
check('footer tagline WCAG AA >= 4.5', contrast(ftrHex, '102131') >= 4.5);
for (const tok of ["--font-body:'Inter'", "--font-display:'Source Serif 4'", '--paper:#F6F5F0', '--navy:#102131', '--teal:#0F766E', '--gold:#C49B52']) {
  check(`theme token ${tok}`, themeCss.includes(tok));
}

// ---------------------------------------------------------------------------
// 3. Shared Structure, IDs, Contact Validation, Metadata, Headers & Menu JS
// ---------------------------------------------------------------------------
const CORE_16 = [
  'index.html', 'resources/index.html', 'contact/index.html', 'about/index.html',
  'real-estate-crm/index.html', 'tools/index.html',
  'commission-calculator/index.html', 'mortgage-calculator/index.html',
  'home-affordability-calculator/index.html', 'rent-vs-buy-calculator/index.html',
  'cap-rate-calculator/index.html', 'bridge-loan-calculator/index.html',
  'property-investment-calculator/index.html', 'capital-gains-tax-calculator/index.html',
  'roi-calculator/index.html', 'noi-calculator/index.html', 'cash-flow-calculator/index.html', 'arv-calculator/index.html',
];
check('no breadcrumb CSS left in shared stylesheets', !/\.crumb\b|breadcrumb|BreadcrumbList|itemListElement/i.test(read('assets/site.css') + themeCss + read('assets/tools.css')));

for (const file of CORE_16) {
  const html = read(file);
  equal(`${file}: 1 H1`, (html.match(/<h1\b/g) || []).length, 1);
  check(`${file}: no breadcrumbs`, !/<div class="crumb"|breadcrumb|BreadcrumbList|itemListElement/i.test(html));
  check(`${file}: viewport & site-config`, html.includes('name="viewport"') && html.includes('assets/site-config.js'));
  for (const tag of ['header', 'footer']) check(`${file}: ${tag} links about/`, new RegExp(`<${tag}[\\s\\S]*?href="[^"]*about/"[\\s\\S]*?</${tag}>`).test(html));
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  equal(`${file}: unique IDs`, new Set(ids).size, ids.length);
  for (const ref of html.matchAll(/(?:aria-describedby|aria-labelledby|aria-controls|for)="([^"]+)"/g)) {
    for (const id of ref[1].split(' ')) check(`${file}: valid ref #${id}`, ids.includes(id));
  }
}

const SEO_PAGES = [
  'index.html', 'tools/index.html', 'real-estate-crm/index.html', 'about/index.html',
  'resources/index.html', 'contact/index.html',
  ...published.map((t) => `${t.publicUrl}index.html`),
];
const seenTitles = new Set();
const seenDescs = new Set();
const expectedTitles = new Map([
  ['index.html', 'RealtorCRM and Free Real Estate Calculators'],
  ['real-estate-crm/index.html', 'Real Estate CRM for Solo Agents | RealtorCRM'],
  ['about/index.html', 'Free real estate calculators | Every Real Estate Calculator'],
  ['contact/index.html', 'Contact | Every Real Estate Calculator'],
  ['resources/index.html', 'Resources | Every Real Estate Calculator'],
  ['tools/index.html', 'Free Real Estate Calculators | 31 Online Tools'],
  ['arv-calculator/index.html', 'ARV Real Estate Calculator: How to Calculate After Repair Value'],
  ['bridge-loan-calculator/index.html', 'Bridge Loan Calculator | Interest, Fees and LTV'],
  ['down-payment-calculator/index.html', 'House Down Payment Calculator | PMI and Closing Costs'],
  ['rental-property-calculator/index.html', 'Rental Property Calculator: Rental Income, ROI and Investment'],
  ['commercial-loan-calculator/index.html', 'Commercial Loan Calculator: Payment and Balloon Payment'],
  ['cma-calculator/index.html', 'CMA Calculator: Comparative Market Analysis'],
  ['fair-market-value-calculator/index.html', 'Fair Market Value Calculator for Real Estate and Homes'],
  ['cost-segregation-calculator/index.html', 'Cost Segregation Calculator: Study Tax Savings'],
  ['1-percent-rule-calculator/index.html', '1% Rule Calculator: Rent to Price Ratio'],
  ['absorption-rate-calculator/index.html', 'Absorption Rate Calculator: Months of Supply Formula'],
  ['mao-calculator/index.html', 'MAO Calculator: Maximum Allowable Offer, 70% Rule'],
  ['avm-calculator/index.html', 'AVM Calculator: Automated Valuation Model vs Appraisal'],
  ['buy-and-hold-calculator/index.html', 'Buy and Hold Calculator: Real Estate ROI, Cash Flow, Strategy'],
  ['carrying-costs-calculator/index.html', 'Carrying Costs Calculator: Monthly Holding Costs in Real Estate'],
  ['value-add-calculator/index.html', 'Value-Add Calculator: Forced Appreciation and Yield on Cost'],
]);

for (const page of SEO_PAGES) {
  const html = read(page).replaceAll('&#38;', '&amp;');
  const title = [...html.matchAll(/<title>([^<]+)<\/title>/g)];
  const desc = [...html.matchAll(/<meta name="description" content="([^"]+)">/g)];
  equal(`${page}: 1 title`, title.length, 1);
  equal(`${page}: 1 description`, desc.length, 1);
  check(`${page}: unique title`, !seenTitles.has(title[0][1])); seenTitles.add(title[0][1]);
  check(`${page}: unique description`, !seenDescs.has(desc[0][1])); seenDescs.add(desc[0][1]);
  if (expectedTitles.has(page)) equal(`${page}: approved title`, title[0][1], expectedTitles.get(page));
  else check(`${page}: calculator title suffix`, / Calculator \| Every Real Estate Calculator$/.test(title[0][1]));
  for (const key of ['og:title', 'twitter:title']) check(`${page}: ${key}`, html.includes(`content="${title[0][1]}"`));
  for (const key of ['og:description', 'twitter:description']) check(`${page}: ${key}`, html.includes(`="${key}" content="${desc[0][1]}"`));
  check(`${page}: canonical & og:url & lang`, html.includes('rel="canonical" href="https://everyrealestatecalculator.com') && html.includes('property="og:url" content="https://everyrealestatecalculator.com') && html.includes('<html lang="en">') && html.includes('class="skip-link" href="#main"'));
  let prev = 0; let h1c = 0;
  for (const h of html.matchAll(/<h([1-6])\b/g)) {
    const lvl = Number(h[1]);
    check(`${page}: no skipped heading (${prev}->${lvl})`, lvl <= prev + 1);
    prev = lvl; if (lvl === 1) h1c++;
  }
  equal(`${page}: 1 heading level-1`, h1c, 1);
  for (const s of html.matchAll(/<script\b[^>]*src="[^"]+"[^>]*>/g)) check(`${page}: deferred script`, /\bdefer\b/.test(s[0]));
  const hdr = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
  const navCrm = [...hdr.matchAll(/<a [^>]*>RealtorCRM<\/a>/g)];
  equal(`${page}: header RealtorCRM nav link`, navCrm.length, 1);
  check(`${page}: RealtorCRM nav targets details page`, !navCrm[0][0].includes('data-crm-link') && /href="((?:\.\.\/)*real-estate-crm\/)"/.test(navCrm[0][0]));
  if (page === 'index.html') {
    equal('home desktop and mobile login links', (hdr.match(/data-crm-link="login"/g)||[]).length, 2);
    check('home signup link', hdr.includes('data-crm-link="signup" aria-label="Sign up for RealtorCRM"'));
  } else {
    equal(`${page}: 2 Sign in CTAs`, [...hdr.matchAll(/<a [^>]*data-crm-link="login"[^>]*>\s*Sign in to RealtorCRM/g)].length, 2);
  }
}

check('sitemap & robots present', fs.existsSync(path.join(root, 'sitemap.xml')) && fs.existsSync(path.join(root, 'robots.txt')));
check('privacy & terms published', fs.existsSync(path.join(root, 'privacy-policy', 'index.html')) && fs.existsSync(path.join(root, 'terms', 'index.html')));

// Contact page interactive validation & live support email
const contactHtml = read('contact/index.html');
check('contact live support email', contactHtml.includes('mailto:support@everyrealestatecalculator.com') && contactHtml.includes('Send us a message') && contactHtml.includes('Message summary') && !/<form[^>]*action=/.test(contactHtml) && !contactHtml.includes('onsubmit'));
const cIds = Object.fromEntries(['enquiry-form', 'prepare-enquiry', 'enquiry-draft', 'draft-output', 'enquiry-status', 'enquiry-topic', 'enquiry-name', 'enquiry-email', 'enquiry-message'].map((id) => [id, Object.assign(new Element(), { disabled: true, hidden: true })]));
let formValid = true;
cIds['enquiry-form'].reportValidity = () => formValid;
vm.runInNewContext(read('assets/contact.js'), { document: { getElementById: (id) => cIds[id] } });
equal('contact prepare-enquiry enabled by JS', cIds['prepare-enquiry'].disabled, false);
const contactSubmit = { prevented: false, preventDefault() { this.prevented = true; } };
cIds['enquiry-form'].fire('submit', contactSubmit);
check('contact submit prevented', contactSubmit.prevented);
cIds['enquiry-topic'].value = 'Tool question or issue';
cIds['enquiry-message'].value = '   ';
cIds['prepare-enquiry'].fire('click');
check('contact blanks rejected', cIds['enquiry-message'].focused && cIds['draft-output'].hidden === true);
cIds['enquiry-message'].value = 'Test <script>not executable</script>';
formValid = true;
cIds['enquiry-name'].value = 'Example';
cIds['enquiry-email'].value = 'example@example.invalid';
cIds['prepare-enquiry'].fire('click');
check('contact draft populated', cIds['draft-output'].hidden === false && cIds['enquiry-draft'].value.includes('<script>not executable</script>') && cIds['enquiry-draft'].value.includes('Reply email: example@example.invalid'));
cIds['enquiry-form'].fire('input');
check('contact draft clears on edit', cIds['enquiry-draft'].value === '' && cIds['draft-output'].hidden === true);

// RealtorCRM landing page & About editorial page
const crmHtml = read('real-estate-crm/index.html');
const productUrl = 'https://everyrealestatecalculator.com/real-estate-crm/';
const schemaFor = (html,type) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  .map(match=>JSON.parse(match[1])).find(item=>item['@type']===type);
const software = schemaFor(crmHtml,'SoftwareApplication');
const tourVideo = schemaFor(homeHtml,'VideoObject');
check('homepage links directly to tour', main.includes('href="real-estate-crm/#features"') && crmHtml.includes('id="features"'));
check('tour identifies product', tourVideo.about['@id']===software['@id'] && software.url===productUrl && tourVideo.uploadDate);
equal('software preview count', software.featureList.length, 6);
for (const [html,url] of [[homeHtml,'https://everyrealestatecalculator.com/'],[crmHtml,productUrl]]) {
  check(url+' canonical and social URL',html.includes('rel="canonical" href="'+url+'"') && html.includes('property="og:url" content="'+url+'"'));
  equal(url+' FAQ count',schemaFor(html,'FAQPage').mainEntity.length,(html.match(/<details>/g)||[]).length);
}
check('realtorcrm early access & screenshots', crmHtml.includes('Free during early access') && crmHtml.includes('RealtorCRM is free during early access') && crmHtml.includes('crm-leads-contacts.webp') && crmHtml.includes('crm-followup-plans.webp') && !crmHtml.includes('RealtorCRM Product Demo') && !crmHtml.includes('Add your product video or screenshots here'));
check('realtorcrm CTAs & structure', (crmHtml.match(/data-crm-link="signup"[^>]*>Get free early access/g)||[]).length === 2 &&
  ['how-it-works','lead-deal-management','access','faq-title'].every(id=>crmHtml.includes('id="'+id+'"')));
for (const view of ['today','contacts','deals','calendar','followups','reports']) {
  check('CRM preview '+view, crmHtml.includes('aria-controls="view-'+view+'"') && crmHtml.includes('id="view-'+view+'"'));
}

const aboutHtml = read('about/index.html');
const aboutMain = aboutHtml.match(/<main\b[\s\S]*?<\/main>/)[0];
equal('about 1 H1', aboutMain.match(/<h1\b/g).length, 1);
equal('about 6 sections', aboutMain.match(/<section\b/g).length, 6);
equal('about 4 audience rows', (aboutMain.match(/<dt>/g) || []).length, 4);
equal('about 3 photos', (aboutMain.match(/<img\b/g) || []).length, 3);
const aboutWords = aboutMain.replace(/<[^>]+>/g, ' ').replace(/&[^;]+;/g, ' ').trim().split(/\s+/).length;
check(`about word count (${aboutWords})`, aboutWords >= 225 && aboutWords <= 470);
check('about methodology & imagery', ['formulas, inputs and assumptions', 'Worked examples', 'understand and check their results', 'Every estimate has limitations', 'not as a replacement for professional financial, legal or tax advice'].every((t) => aboutHtml.includes(t)) && fs.existsSync(path.join(root, '../about/IMAGE_SOURCES.md')) && fs.readFileSync(path.join(root, '../about/IMAGE_SOURCES.md'), 'utf8').includes('https://unsplash.com/license'));
for (const name of ['property-planning.webp', 'property-planning-720.webp']) {
  check(`about asset ${name}`, fs.existsSync(path.join(root, 'about', name)));
}

// ---------------------------------------------------------------------------
// 4. Shared calculator menu & Header / Page Fingerprint Locks (from w8.cjs)
// ---------------------------------------------------------------------------
const frozenHeaders = {
  'index.html': 'd39d739899e3c2c3179abbf216588fb9b0ab28d9ec69b5a76dcf710dca881b98',
  'about/index.html': '8e96185b31b64596d2687fe917dc8720caef30104ef5981276db6a697884d99f',
  'contact/index.html': '40474a4e9bac75308e314db478772656886198aa55e15e5d297017e9419b99e9',
  'resources/index.html': '6fb295afda6b800b8df305aba732af654e787e2497aa25942433b3881bc7e7ac',
  'real-estate-crm/index.html': '7bc88424e5c4fa9e9e662e3fa1ae7862b44ff864a079a417b3aa5046a51a30cb',
  'tools/index.html': '3ea3450c7a46671a7a84a35eac6c412cfa5b728e3a57b6ff0f87c4dd8756b443',
};
const toolMenuPattern = /<div class="tools-menu" id="tools-menu">[\s\S]*?<div class="finder-footer">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/;
const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const normBrand = (h) => h.replaceAll('real-estate-crm/', 'realtorcrm/').replaceAll('aria-label="Every Real Estate Calculator Tools · Software · Guides, homepage"', 'aria-label="Every Real Estate Calculator, homepage"').replaceAll('Every Real Estate Calculator</span> <em>Tools', 'Every Real Estate Calculator</span><em>Tools');

let menuRef;
const sharedMenuPages = ['index.html', 'about/index.html', 'contact/index.html', 'resources/index.html', 'real-estate-crm/index.html', 'tools/index.html', ...published.map((t) => `${t.publicUrl}index.html`)];
for (const file of sharedMenuPages) {
  const html = read(file);
  const header = html.match(/<header\b[\s\S]*?<\/header>/)[0];
  const menu = header.match(toolMenuPattern)?.[0];
  check(`${file} mega-menu present`, Boolean(menu));
  equal(`${file} published menu links`, (menu.match(/data-menu-tool=/g) || []).length, published.length);
  check(`${file} menu initially hidden + overlay`, /id="tools-mega-menu" hidden/.test(menu) && html.includes('<div class="tools-menu-overlay" id="tools-menu-overlay" hidden aria-hidden="true"></div>'));
  const prefix = '../'.repeat(file.split('/').length - 1);
  const norm = menu.replaceAll(`href="${prefix}`, 'href="TOOLS/').replaceAll('\r\n', '\n');
  if (menuRef) equal(`${file} normalized mega-menu matches`, norm, menuRef);
  else menuRef = norm;
  for (const group of ['buying','loans','investing','deals','value','selling']) {
    const panel = menu.split('id="list-'+group+'"')[1].split('class="finder-list">')[1].split('</div>')[0];
    const ids = [...panel.matchAll(/data-menu-tool="([^"]+)"/g)].map(m=>m[1]);
    equal(file+' '+group, ids, Array.from(published.filter(t=>t.menuGroup===group),t=>t.slug));
  }
  const hHash = hash(normBrand(header).replace(toolMenuPattern, 'MENU').replace(/\s+/g, ' ').trim());
  if (frozenHeaders[file]) equal(`${file} header hash`, hHash, frozenHeaders[file]);
  else equal(`${file} header hash`, hHash, '3ea3450c7a46671a7a84a35eac6c412cfa5b728e3a57b6ff0f87c4dd8756b443');
  for (const tool of published) {
    check(`${tool.slug} no per-page menu CSS/JS`, !read(`${tool.publicUrl}calculator.css`).includes('tools-mega-menu') && !read(`${tool.publicUrl}calculator.js`).includes('tools-mega-menu'));
    const item = menu.match(new RegExp(`<a data-menu-tool="${tool.slug}"[\\s\\S]*?</a>`))?.[0] || '';
    check(`${file} ${tool.slug} menu link`, item.includes(`href="${prefix}${tool.publicUrl}"`) && item.includes(`<strong>${esc(tool.title)}</strong>`) && item.includes(esc(tool.menuHint)));
  }
}

// assets/site.js disclosure / hover / Escape / number-wheel tests
class MenuNode {
  constructor() {
    this.attributes = {}; this.events = {}; this.hidden = true; this.members = new Set(); this.classes = new Set();
    this.classList = { toggle: (n) => (this.classes.has(n) ? (this.classes.delete(n), false) : (this.classes.add(n), true)), remove: (n) => this.classes.delete(n) };
  }
  addEventListener(e, fn) { (this.events[e] ||= []).push(fn); }
  setAttribute(k, v) { this.attributes[k] = v; }
  getAttribute(k) { return this.attributes[k]; }
  contains(n) { return n === this || this.members.has(n); }
  focus() { this.focused = true; }
  fire(e, d = {}) { for (const fn of this.events[e] || []) fn({ target: this, detail: 0, ...d }); }
}
const siteScript = read('assets/site.js');
function runMenuScript({ hover = false, media = true } = {}) {
  const ids = Object.fromEntries(['.menu-toggle', '.nav', '#tools-menu', '#tools-menu-toggle', '#tools-mega-menu', '#tools-menu-overlay'].map((k) => [k, new MenuNode()]));
  const doc = new MenuNode(); doc.querySelector = (s) => ids[s]; doc.querySelectorAll = () => [];
  const timers = new Map(); let tid = 0; let onResize;
  const win = media ? { matchMedia: (q) => ({ matches: q.includes('min-width') ? hover : !hover, addEventListener: (_, fn) => { onResize = fn; } }) } : {};
  ids['#tools-menu'].members.add(ids['#tools-menu-toggle']);
  ids['#tools-menu'].members.add(ids['#tools-mega-menu']);
  vm.runInNewContext(siteScript, { window: win, document: doc, setTimeout: (fn) => (timers.set(++tid, fn), tid), clearTimeout: (id) => timers.delete(id) });
  return { ids, doc, timers, resize: () => onResize?.() };
}
let ms = runMenuScript();
ms.ids['#tools-menu-toggle'].fire('click');
equal('mega-menu click opens', ms.ids['#tools-mega-menu'].hidden, false);
ms.doc.activeElement = ms.ids['#tools-menu-toggle'];
ms.doc.fire('keydown', { key: 'Escape' });
check('mega-menu Escape closes & returns focus', ms.ids['#tools-mega-menu'].hidden === true && ms.ids['#tools-menu-toggle'].focused === true);
ms.ids['#tools-menu-toggle'].fire('click'); ms.resize();
equal('mega-menu resize closes', ms.ids['#tools-mega-menu'].hidden, true);
const numEl = { tagName: 'INPUT', type: 'number', value: '450000', blur() { this.blurred = true; } };
ms.doc.activeElement = numEl; ms.doc.fire('wheel', { target: numEl });
check('number-wheel blurs without changing value', numEl.blurred === true && numEl.value === '450000');
ms = runMenuScript({ hover: true });
ms.ids['#tools-menu'].fire('pointerenter');
equal('desktop hover opens menu', ms.ids['#tools-mega-menu'].hidden, false);
ms.ids['#tools-menu'].fire('pointerleave');
for (const fn of ms.timers.values()) fn();
equal('desktop hover leave closes menu', ms.ids['#tools-mega-menu'].hidden, true);

console.log(`PASS site-seo-nav: ${passed} checks verified across ${allHtmlFiles.length} pages.`);
