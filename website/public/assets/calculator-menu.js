(() => {
  const menu = document.getElementById('tools-mega-menu');
  if (!menu) return;
  const find = selector => menu.querySelector(selector);
  const trigger = document.getElementById('tools-menu-toggle');
  const input = find('#find-tool');
  const reset = find('#reset-tools');
  const browse = find('#browse-groups');
  const results = find('#finder-results');
  const choices = [...menu.querySelectorAll('.finder-choice')];
  const mobile = matchMedia('(max-width: 760px)');
  const tools = [...menu.querySelectorAll('[data-menu-tool]')];
  const featured = tools.filter(a => a.dataset.rank).sort((a,b) => a.dataset.rank - b.dataset.rank);
  const copy = a => {
    const link = a.cloneNode(true);
    link.hidden = false;
    link.removeAttribute('data-menu-tool');
    link.removeAttribute('data-terms');
    return link;
  };
  function showFeatured() {
    find('#list-featured .finder-list').replaceChildren(...featured.slice(0,mobile.matches ? 4 : 8).map(copy));
  }
  showFeatured();
  function select(choice) {
    for (const button of choices) {
      const active = button === choice;
      button.setAttribute('aria-expanded', String(active));
      button.nextElementSibling.hidden = !active;
    }
  }
  choices.forEach(button => button.addEventListener('click', () => {
    const collapse = mobile.matches && button.getAttribute('aria-expanded') === 'true';
    select(collapse ? null : button);
    if (mobile.matches) button.scrollIntoView({block:'nearest'});
  }));
  function limit(panel, expanded) {
    const more = panel.querySelector('.finder-more');
    if (!more) return;
    const links = panel.querySelectorAll('a');
    links.forEach((link,i) => link.hidden = !expanded && i >= 8);
    more.hidden = links.length <= 8;
    more.setAttribute('aria-expanded',String(expanded));
    more.textContent = expanded ? 'Show fewer' : 'Show all ' + links.length + ' calculators';
  }
  menu.querySelectorAll('.finder-more').forEach(button => button.addEventListener('click', () => {
    const expanded = button.getAttribute('aria-expanded') !== 'true';
    limit(button.parentElement, expanded);
    if (expanded) button.parentElement.querySelectorAll('a')[8].focus();
  }));

  // Only page identifiers are remembered, never values or search terms.
  const key = 'erc.recentCalculators';
  const recent = find('[data-group="recent"]');
  function updateHistory(clear = false) {
    let ids = [];
    try {
      if (clear) localStorage.removeItem(key);
      else {
        const saved = JSON.parse(localStorage.getItem(key) || '[]');
        if (Array.isArray(saved)) ids = saved.filter(id => tools.some(a => a.dataset.menuTool === id));
        const current = tools.find(a => a.pathname === location.pathname.replace(/index\.html$/, ''));
        if (current) {
          const id = current.dataset.menuTool;
          ids = [id,...ids.filter(value=>value!==id)].slice(0,3);
          localStorage.setItem(key,JSON.stringify(ids));
        }
      }
    } catch { /* Navigation still works with browser storage disabled. */ }
    recent.parentElement.hidden = !ids.length;
    find('#list-recent .finder-list').replaceChildren(...ids.slice(0,3).map(id=>copy(tools.find(a=>a.dataset.menuTool===id))));
  }
  updateHistory();
  window.addEventListener('pageshow', event => { if (event.persisted) { select(choices[0]); updateHistory(); } });
  find('#forget-tools').addEventListener('click', () => {
    choices[0].focus();
    select(choices[0]);
    updateHistory(true);
  });

  const {normalize, matches: matchesQuery} = window.calculatorSearch;
  let index;
  function buildIndex() {
    return tools.map(link => ({
      link,
      name: normalize(link.querySelector('strong').textContent),
      text: normalize([...link.children].map(el => el.textContent).join(' ') + ' ' + link.dataset.terms)
    }));
  }
  function search() {
    const query = normalize(input.value);
    reset.hidden = !input.value;
    results.hidden = !query;
    browse.hidden = !!query;
    if (!query) return;
    if (!index) index = buildIndex();
    const words = query.split(' ');
    const matches = index.filter(item=>matchesQuery(item.text, words))
      .sort((a,b)=>Number(b.name.startsWith(query))-Number(a.name.startsWith(query)));
    results.querySelector('.finder-heading').textContent = matches.length
      ? matches.length + (matches.length===1 ? ' calculator' : ' calculators')
      : 'No matches. Try “mortgage”, “rent” or “commission”.';
    results.querySelector('.finder-list').replaceChildren(...matches.map(item=>copy(item.link)));
    limit(results,false);
  }
  input.addEventListener('input',search);
  reset.addEventListener('click',()=>{ input.focus(); input.value=''; search(); });
  find('#dismiss-tools').addEventListener('click',()=>{ trigger.click(); trigger.focus(); });
  menu.addEventListener('keydown',event=>{
    const el = event.target;
    const links = [...menu.querySelectorAll('.finder-list a')].filter(a=>!a.closest('[hidden]'));
    if (el===input && event.key==='Enter' && !results.hidden) {
      event.preventDefault();
      links[0]?.click();
      return;
    }
    if (el===input && event.key==='Escape' && input.value) {
      event.preventDefault();
      event.stopPropagation();
      input.value=''; search();
      return;
    }
    if (el===input && event.key==='ArrowDown') {
      event.preventDefault();
      (results.hidden ? choices[0] : links[0])?.focus();
      return;
    }
    const isChoice = choices.includes(el);
    if (!isChoice && !links.includes(el)) return;
    const items = isChoice ? choices.filter(b=>!b.parentElement.hidden) : links;
    const at = items.indexOf(el);
    if (isChoice && event.key==='ArrowRight') {
      event.preventDefault();
      select(el);
      el.nextElementSibling.querySelector('a')?.focus();
    } else if (event.key==='ArrowUp' || event.key==='ArrowDown') {
      event.preventDefault();
      const next = at + (event.key==='ArrowDown'?1:-1);
      (next<0 ? input : items[next] || items[0]).focus();
    } else if (!isChoice && event.key==='ArrowLeft') {
      event.preventDefault();
      (results.hidden ? find('.finder-choice[aria-expanded="true"]') : input).focus();
    }
  });
  mobile.addEventListener('change', showFeatured);
  new MutationObserver(()=>{
    if (!menu.hidden) return;
    input.value='';
    search();
    select(choices[0]);
    menu.querySelectorAll('.finder-panel').forEach(panel=>limit(panel,false));
    menu.scrollTop=0;
  }).observe(menu,{attributes:true,attributeFilter:['hidden']});
})();
