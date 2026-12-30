// Published registry entries power the homepage calculator search
// with direct tool navigation.
(function () {
  if (!Array.isArray(window.realEstateTools) || typeof window.toolMatches !== 'function') return;
  const published = window.realEstateTools.filter(tool => tool.status === 'published');

  function node(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function wireSearch(search, results, status, form, box) {
    if (!search || !results || !status) return null;
    let currentMatches = [];

    function setExpanded(open) {
      results.hidden = !open;
      if (typeof search.setAttribute === 'function') {
        search.setAttribute('aria-describedby', 'home-search-status');
      }
    }

    function update() {
      const query = search.value.trim();
      if (!query) {
        currentMatches = [];
        results.replaceChildren();
        setExpanded(false);
        status.textContent = published.length ? `${published.length} tools available` : 'No tools are published yet.';
        return;
      }
      currentMatches = published.filter(tool => window.toolMatches(tool, query));
      const links = currentMatches.slice(0, 8).map(tool => {
        const link = node('a', 'home-search-item');
        link.setAttribute('data-home-tool', tool.slug);
        link.href = tool.publicUrl;
        const icon = node('span', 'card-ico', tool.icon || '+');
        icon.setAttribute('aria-hidden', 'true');
        const copy = node('span', 'home-search-copy');
        copy.append(node('strong', '', tool.title), node('small', '', tool.description));
        const arrow = node('span', 'home-search-go', 'Open →');
        arrow.setAttribute('aria-hidden', 'true');
        link.append(icon, copy, arrow);
        return link;
      });
      if (!links.length) {
        links.push(node('p', 'home-search-empty', published.length ? 'No matching tools. Try another search.' : 'No tools are published yet.'));
      }
      results.replaceChildren(...links);
      setExpanded(true);
      status.textContent = currentMatches.length + (currentMatches.length === 1 ? ' tool found' : ' tools found');
    }

    function goToTopMatch(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      const query = search.value.trim();
      if (!query) {
        search.focus();
        return;
      }
      const matches = published.filter(tool => window.toolMatches(tool, query));
      if (matches.length && typeof window !== 'undefined' && window.location && typeof window.location.assign === 'function') {
        window.location.assign(matches[0].publicUrl);
      } else {
        update();
      }
    }

    if (form) form.addEventListener('submit', goToTopMatch);
    search.addEventListener('input', update);
    search.addEventListener('focus', () => {
      if (search.value.trim()) update();
    });
    if (typeof document.addEventListener === 'function') {
      document.addEventListener('click', (event) => {
        if (box && event.target && !box.contains(event.target)) {
          setExpanded(false);
        }
      });
    }
    update();
    return search;
  }

  const calculatorSearch = wireSearch(
    document.getElementById('home-search'),
    document.getElementById('home-search-results'),
    document.getElementById('home-search-status'),
    document.getElementById('home-search-form'),
    typeof document.querySelector === 'function' ? document.querySelector('.home-search-box') : null
  );

  const form = document.getElementById('home-search-form');
  if (calculatorSearch && form) {
    form.hidden = false;
    calculatorSearch.addEventListener('keydown', event => {
      if (event.key === 'Escape') document.getElementById('home-search-results').hidden = true;
    });
  }
})();

(function () {
  const tour = document.getElementById('tour');
  if (!tour) return;
  const error = document.getElementById('tour-error');
  function track(event, placement) {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({event, placement});
  }
  function failed() {
    if (!error.hidden) return;
    error.hidden = false;
    track('crm_demo_error', 'hero');
  }
  tour.querySelector('source').addEventListener('error', failed);
  tour.addEventListener('error', () => { if (error.hidden) failed(); });
  tour.addEventListener('playing', () => {
    error.hidden = true;
    track('crm_demo_start', 'hero');
  }, {once: true});
  // Looping video skips the ended event. Count the first pass only.
  function checkProgress() {
    if (tour.currentTime >= tour.duration - 0.3) {
      track('crm_demo_complete', 'hero');
      tour.removeEventListener('timeupdate', checkProgress);
    }
  }
  tour.addEventListener('timeupdate', checkProgress);
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && !navigator.connection?.saveData) {
    tour.muted = true;
    // Native controls remain available if the browser blocks autoplay.
    tour.play().catch(() => { if (tour.error) failed(); });
  }
  document.querySelectorAll('main [data-crm-link="signup"]').forEach(link => {
    link.addEventListener('click', () => track('crm_signup_click', link.closest('.hero') ? 'hero' : 'closing'));
  });
})();

(function () {
  const row = document.getElementById('agent-stories');
  if (!row) return;
  const controls = row.nextElementSibling;
  const [prev, next] = controls.querySelectorAll('button');
  function update() {
    prev.disabled = row.scrollLeft < 1;
    next.disabled = row.scrollLeft + row.clientWidth >= row.scrollWidth - 1;
  }
  function move(direction) {
    const step = row.children[1].offsetLeft - row.children[0].offsetLeft;
    row.scrollBy({left: direction * step, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  }
  prev.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  row.addEventListener('scroll', update, {passive:true});
  window.addEventListener('resize', update);
  controls.hidden = false;
  update();
})();
