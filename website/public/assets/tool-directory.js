(function () {
  'use strict';
  const grid = document.getElementById('tool-grid');
  if (!grid) return;
  const search = document.getElementById('tool-search');
  const filters = document.getElementById('tool-filters');
  const message = document.getElementById('no-results');
  const summary = document.getElementById('tool-count');
  if (!Array.isArray(window.realEstateTools) || typeof window.toolMatches !== 'function') {
    message.textContent = 'Tools could not be loaded. Please reload this page.';
    message.style.display = 'block';
    search.disabled = true;
    return;
  }
  const tools = window.realEstateTools.filter(tool => tool.status === 'published');
  // Presentation data only (registry stays the source of truth for
  // title, description, URL and order): display category, "You get" line,
  // and whether the tool carries the New badge.
  const DISPLAY = {
    'commission-calculator': { category: 'For agents', youGet: 'Net earnings · Split breakdown', isNew: false },
    'mortgage-calculator': { category: 'Buying', youGet: 'Monthly payment · Total interest', isNew: false },
    'down-payment-calculator': { category: 'Buying', youGet: 'Cash to close · PMI by tier', isNew: true },
    'home-affordability-calculator': { category: 'Buying', youGet: 'Max price · Payment breakdown', isNew: false },
    'rent-vs-buy-calculator': { category: 'Buying', youGet: 'Breakeven year · Total cost', isNew: false },
    'cap-rate-calculator': { category: 'Investing', youGet: 'Cap rate · NOI', isNew: false },
    'rental-yield-calculator': { category: 'Investing', youGet: 'Gross yield · Net yield', isNew: true },
    'cash-flow-calculator': { category: 'Investing', youGet: 'Monthly cash flow · Cash-on-cash', isNew: true },
    'commercial-real-estate-calculator': { category: 'Investing', youGet: 'DSCR · Cash-on-cash', isNew: true },
    'irr-calculator': { category: 'Investing', youGet: 'IRR · Equity multiple', isNew: true },
    'depreciation-calculator': { category: 'Tax', youGet: 'Annual deduction · Full schedule', isNew: true },
    'wholesale-calculator': { category: 'Investing', youGet: 'Max offer · 70% rule', isNew: true },
    'arv-calculator': { category: 'Investing', youGet: 'After repair value · Max offer', isNew: true },
    'bridge-loan-calculator': { category: 'Selling', youGet: 'Max loan · Cash left after sale', isNew: false },
    'property-investment-calculator': { category: 'Investing', youGet: 'Cash flow · Cash-on-cash', isNew: false },
    'capital-gains-tax-calculator': { category: 'Tax', youGet: 'Tax due · Net proceeds', isNew: true },
    'roi-calculator': { category: 'Investing', youGet: 'Annualized ROI · Total return', isNew: true },
    'noi-calculator': { category: 'Investing', youGet: 'Annual NOI · Monthly NOI', isNew: true },
    'rental-property-calculator': { category: 'Investing', youGet: 'Cash flow · Cap rate · Cash-on-cash', isNew: true },
    'commercial-loan-calculator': { category: 'Investing', youGet: 'Payment · Balloon · DSCR', isNew: true },
    'cost-segregation-calculator': { category: 'Tax', youGet: 'Year-one saving · Net benefit', isNew: true },
    'cma-calculator': { category: 'Selling', youGet: 'Adjusted value · Range', isNew: true },
    'fair-market-value-calculator': { category: 'Selling', youGet: 'Estimated value · Range', isNew: true },
    'absorption-rate-calculator': { category: 'Selling', youGet: 'Absorption % · Months of supply', isNew: true },
    '1-percent-rule-calculator': { category: 'Investing', youGet: 'Rent-to-price % · Max price', isNew: true },
    'carrying-costs-calculator': { category: 'Investing', youGet: 'Monthly cost · Daily cost', isNew: true },
    'mao-calculator': { category: 'Investing', youGet: 'Maximum offer · % of ARV', isNew: true },
    'buy-and-hold-calculator': { category: 'Investing', youGet: 'Total profit · Annualised return', isNew: true },
    'avm-calculator': { category: 'Selling', youGet: 'Comp estimate · Value range', isNew: true },
    'value-add-calculator': { category: 'Investing', youGet: 'Value created · Yield on cost', isNew: true }
  };
  const KNOWN_ORDER = ['Buying', 'Investing', 'Selling', 'Tax', 'For agents'];
  function displayCategory(tool) { return (DISPLAY[tool.slug] && DISPLAY[tool.slug].category) || tool.category; }
  function display(tool) { return DISPLAY[tool.slug] || { category: tool.category, youGet: '', isNew: false }; }
  let category = null;
  const buttons = [];
  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  const cards = tools.map(tool => {
    const meta = display(tool);
    const card = element('a', 'listing-card');
    card.href = '../' + tool.publicUrl;
    const top = element('div', 'card-top');
    const icon = element('span', 'listing-ico', tool.icon || '+');
    icon.setAttribute('aria-hidden', 'true');
    const tags = element('div', 'card-tags');
    tags.append(element('span', 'tag', displayCategory(tool)));
    if (meta.isNew) tags.append(element('span', 'tag new', 'New'));
    top.append(icon, tags);
    const get = element('div', 'get', 'You get: ');
    if (meta.youGet) get.append(element('b', '', meta.youGet));
    const foot = element('div', 'foot');
    foot.append(element('span', 'open', 'Open tool \u2192'));
    card.append(top, element('h3', '', tool.title), element('p', '', tool.description), get, foot);
    grid.append(card);
    return { tool, card, extra: `${displayCategory(tool)} ${meta.youGet}` };
  });
  function update() {
    const query = search.value.trim();
    let count = 0;
    cards.forEach(({ tool, card, extra }) => {
      const visible = (category === null || displayCategory(tool) === category) && (!query || window.toolMatches(tool, query, extra));
      card.hidden = !visible;
      if (visible) count++;
    });
    buttons.forEach(({ button, value }) => {
      button.classList.toggle('active', category === value);
      button.setAttribute('aria-pressed', String(category === value));
    });
    summary.textContent = `${count} ${count === 1 ? 'tool' : 'tools'} found \u00b7 Sort: Newest first`;
    message.style.display = count ? 'none' : 'block';
    message.textContent = tools.length ? 'No matching tools yet. Try another search.' : 'No tools are published yet.';
  }
  const counts = {};
  tools.forEach(tool => { const c = displayCategory(tool); counts[c] = (counts[c] || 0) + 1; });
  const ordered = KNOWN_ORDER.filter(c => counts[c]);
  Object.keys(counts).forEach(c => { if (!ordered.includes(c)) ordered.push(c); });
  [null, ...ordered].forEach(value => {
    const categoryName = value === null ? 'All tools' : value;
    const count = value === null ? tools.length : counts[value];
    const label = `${categoryName} \u00b7 ${count}`;
    const button = element('button', 'pill');
    button.append(element('span', 'pill-name', categoryName), element('span', 'pill-count', ` \u00b7 ${count}`));
    button.setAttribute('aria-label', label);
    button.type = 'button';
    button.addEventListener('click', () => { category = value; update(); });
    buttons.push({ button, value });
    filters.append(button);
  });
  search.addEventListener('input', update);
  // Arriving from the 404 page search (/tools/?q=...) pre-fills the query.
  try {
    const initialQuery = new URLSearchParams(window.location.search).get('q');
    if (initialQuery) search.value = initialQuery;
  } catch (e) { /* older browser: start with an empty search */ }
  update();

  // Animated typewriter placeholder cycling through popular calculators when idle.
  const canAnimate = typeof window !== 'undefined' &&
    typeof setTimeout === 'function' &&
    typeof search.setAttribute === 'function' &&
    !(typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (canAnimate && typeof document.hasFocus === 'function') {
    const prompts = [
      'Search Mortgage Calculator...',
      'Search Commission Calculator...',
      'Search Down Payment Calculator...',
      'Search Cap Rate Calculator...',
      'Search Home Affordability Calculator...'
    ];
    const staticPlaceholder = search.getAttribute('placeholder') || 'Search 30 calculators...';
    let pIdx = 0;
    let charIdx = 0;
    let deleting = false;
    let timer = null;

    function tick() {
      if (document.activeElement === search || search.value.trim()) {
        search.setAttribute('placeholder', staticPlaceholder);
        return;
      }
      const full = prompts[pIdx];
      if (!deleting) {
        charIdx++;
        search.setAttribute('placeholder', full.slice(0, charIdx) + (charIdx < full.length ? '|' : ''));
        if (charIdx >= full.length) {
          deleting = true;
          timer = setTimeout(tick, 1700);
          return;
        }
        timer = setTimeout(tick, 70);
      } else {
        charIdx--;
        search.setAttribute('placeholder', full.slice(0, charIdx) + (charIdx > 0 ? '|' : ''));
        if (charIdx <= 0) {
          deleting = false;
          pIdx = (pIdx + 1) % prompts.length;
          timer = setTimeout(tick, 350);
          return;
        }
        timer = setTimeout(tick, 38);
      }
    }

    search.addEventListener('focus', () => {
      if (timer) clearTimeout(timer);
      search.setAttribute('placeholder', staticPlaceholder);
    });
    search.addEventListener('blur', () => {
      if (!search.value.trim()) {
        charIdx = 0;
        deleting = false;
        timer = setTimeout(tick, 500);
      }
    });

    timer = setTimeout(tick, 600);
  }
})();
