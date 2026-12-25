// Published registry entries power the hero search bar and its sticky twin
// (shown under the header once the hero search scrolls out of view), both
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
        search.setAttribute('aria-expanded', open ? 'true' : 'false');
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

  const heroSearch = wireSearch(
    document.getElementById('home-search'),
    document.getElementById('home-search-results'),
    document.getElementById('home-search-status'),
    document.getElementById('home-search-form'),
    typeof document.querySelector === 'function' ? document.querySelector('.home-search-box') : null
  );

  wireSearch(
    document.getElementById('sticky-search'),
    document.getElementById('sticky-search-results'),
    document.getElementById('sticky-search-status'),
    document.getElementById('sticky-search-form'),
    typeof document.querySelector === 'function' ? document.querySelector('.home-sticky-inner') : null
  );

  // Sticky twin visibility: appears once the hero search scrolls out of view.
  const stickyWrap = document.getElementById('home-sticky-search');
  const heroBox = typeof document.querySelector === 'function' ? (document.querySelector('.home-search-box') || document.querySelector('.home-hero')) : null;
  if (stickyWrap && heroBox) {
    const setSticky = (show) => { stickyWrap.hidden = !show; };
    if (typeof IntersectionObserver === 'function') {
      new IntersectionObserver((entries) => {
        entries.forEach((entry) => setSticky(!entry.isIntersecting));
      }, { rootMargin: '-76px 0px 0px 0px' }).observe(heroBox);
    } else if (typeof window.addEventListener === 'function' && typeof heroBox.getBoundingClientRect === 'function') {
      const onScroll = () => setSticky(heroBox.getBoundingClientRect().bottom < 76);
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }
  }

  // Animated typewriter placeholder cycling through popular calculators when idle.
  const search = heroSearch;
  const canAnimate = search &&
    typeof window !== 'undefined' &&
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
        timer = setTimeout(tick, 55);
      } else {
        charIdx--;
        search.setAttribute('placeholder', full.slice(0, charIdx) + (charIdx > 0 ? '|' : ''));
        if (charIdx <= 0) {
          deleting = false;
          pIdx = (pIdx + 1) % prompts.length;
          timer = setTimeout(tick, 350);
          return;
        }
        timer = setTimeout(tick, 30);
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
    timer = setTimeout(tick, 700);
  }
})();

// Hero demo video: poster mock stays until the hosted mp4 can play.
// Desktop tries muted autoplay; mobile waits for the play tap.
(function () {
  var card = document.getElementById('home-video-card');
  var video = document.getElementById('home-crm-video');
  var play = document.getElementById('home-video-play');
  if (!card || !video || !play) return;
  var source = video.querySelector('source[data-video-file]');
  if (source && !source.src) source.src = source.getAttribute('data-video-file');
  function showVideo() {
    video.hidden = false;
    var p = video.play();
    if (p && p.catch) p.catch(function () { card.classList.remove('is-playing'); });
  }
  video.addEventListener('playing', function () { card.classList.add('is-playing'); });
  video.addEventListener('error', function () { video.hidden = true; card.classList.remove('is-playing'); }, true);
  play.addEventListener('click', showVideo);
  if (window.matchMedia && window.matchMedia('(min-width: 901px)').matches &&
      !(window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    video.addEventListener('canplay', showVideo, { once: true });
    video.load();
  }
})();
