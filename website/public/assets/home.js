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

// Interactive workspace card: sheen, count-up, expandable deals, tasks.
// Draft button modal is Phase 3; demo button opens the video modal below.
(function () {
  var card = document.getElementById('home-video-card');
  if (!card) return;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var raf = null;
  card.addEventListener('pointermove', function (e) {
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = null;
      var r = card.getBoundingClientRect();
      card.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100) + '%');
      card.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100) + '%');
    });
  });
  var count = document.getElementById('ws-deals-count');
  if (count && !reduced) {
    var target = parseInt(count.getAttribute('data-count'), 10) || 0;
    var start = null;
    count.textContent = '0';
    setTimeout(function () {
      function step(ts) {
        if (!start) start = ts;
        var t = Math.min((ts - start) / 900, 1);
        count.textContent = String(Math.round(target * (1 - Math.pow(1 - t, 3))));
        if (t < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }, 180);
  }
  var moreBtn = document.getElementById('ws-more-btn');
  var more = document.getElementById('ws-more-deals');
  if (moreBtn && more) moreBtn.addEventListener('click', function () {
    var open = more.classList.toggle('open');
    moreBtn.setAttribute('aria-expanded', String(open));
    moreBtn.innerHTML = open ? 'Show fewer &uarr;' : '+ 3 more deals &rarr;';
  });
  var left = document.getElementById('ws-left');
  var tasks = card.querySelectorAll('[data-task]');
  function updateLeft() {
    var remaining = 0;
    tasks.forEach(function (t) { if (!t.classList.contains('is-done')) remaining++; });
    if (!left) return;
    left.textContent = remaining === 0 ? 'All caught up \u2713' : remaining + ' left';
    left.classList.toggle('done', remaining === 0);
  }
  tasks.forEach(function (task) {
    var btn = task.querySelector('[data-check]');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var done = task.classList.toggle('is-done');
      btn.setAttribute('aria-pressed', String(done));
      if (btn.classList.contains('ws-avatar')) btn.innerHTML = done ? '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 13 4 4L19 7"/></svg>' : 'SJ';
      updateLeft();
    });
  });
})();

// Hero demo video modal: lazy-loads the Hostinger-hosted MP4 only on open.
(function () {
  var btn = document.getElementById('ws-demo-btn');
  var modal = document.getElementById('ws-video-modal');
  var video = document.getElementById('ws-video-el');
  if (!btn || !modal || !video) return;
  var lastFocus = null;
  function open() {
    lastFocus = document.activeElement;
    if (!video.getAttribute('src')) video.setAttribute('src', '/video/realtorcrm-demo.mp4');
    modal.hidden = false;
    document.body.classList.add('ws-video-lock');
    var p = video.play();
    if (p && p.catch) p.catch(function () {});
    var x = modal.querySelector('.ws-video-x');
    if (x) x.focus();
  }
  function close() {
    video.pause();
    modal.hidden = true;
    document.body.classList.remove('ws-video-lock');
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  btn.addEventListener('click', open);
  modal.querySelectorAll('[data-video-close]').forEach(function (el) {
    el.addEventListener('click', close);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !modal.hidden) close();
  });
})();
