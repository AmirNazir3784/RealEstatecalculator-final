/* Option 2 article layout (2026-12-12): two-column article + sticky sidebar.
   Loaded only on the 12 new tool pages via extraScripts. Builds the sidebar
   from the article's own H2 headings and the Related calculators cards.
   No article text is changed; sections are only re-parented into a grid. */
(function () {
  'use strict';
  var main = document.querySelector('.calc-page');
  if (!main || main.querySelector('.article-layout')) return;

  var sections = Array.prototype.slice.call(
    main.querySelectorAll(':scope > .section')
  ).filter(function (sec) {
    var wrap = sec.querySelector(':scope > .wrap.content, :scope > .wrap.article, :scope > .wrap.dp-editorial');
    if (!wrap) return false;
    if (wrap.querySelector('.related-cards, .calculator-layout')) return false;
    return Boolean(wrap.querySelector('h2, p'));
  });
  if (!sections.length) {
    /* Commission/Bridge guide containers (top-5 old tools, 2026-12-13) */
    var guide = main.querySelector('.commission-guide, .bridge-guide');
    if (guide) {
      sections = Array.prototype.slice.call(
        guide.querySelectorAll(':scope > section')
      ).filter(function (sec) {
        return sec.id !== 'related-calculators' && Boolean(sec.querySelector('h2'));
      });
    }
  }
  if (!sections.length) return;

  var headings = [];
  sections.forEach(function (sec) {
    Array.prototype.forEach.call(sec.querySelectorAll('h2'), function (h) {
      if (/^related (real estate )?calculators$/i.test(h.textContent.trim())) return;
      if (!h.id) {
        h.id = h.textContent.trim().toLowerCase()
          .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      }
      headings.push(h);
    });
  });
  if (headings.length < 2) return;

  var layout = document.createElement('div');
  layout.className = 'wrap article-layout';
  var article = document.createElement('div');
  article.className = 'article-main-col';
  var aside = document.createElement('aside');
  aside.className = 'article-sidebar';
  aside.setAttribute('aria-label', 'Article sidebar');
  layout.appendChild(article);
  layout.appendChild(aside);
  sections[0].parentNode.insertBefore(layout, sections[0]);
  var intro = layout.parentNode.querySelector(
    ':scope > .commission-intro, :scope > .bridge-intro');
  if (intro) article.appendChild(intro);
  sections.forEach(function (sec) { article.appendChild(sec); });

  function card(cls, title) {
    var c = document.createElement('div');
    c.className = 'sidebar-card ' + cls;
    var h = document.createElement('h3');
    h.textContent = title;
    c.appendChild(h);
    return c;
  }

  /* On this page (collapsed details on mobile via CSS + JS state) */
  var tocCard = card('sidebar-toc', 'On this page');
  var tocList = document.createElement('nav');
  tocList.setAttribute('aria-label', 'On this page');
  headings.forEach(function (h) {
    var a = document.createElement('a');
    a.href = '#' + h.id;
    a.textContent = h.textContent.trim();
    tocList.appendChild(a);
  });
  tocCard.appendChild(tocList);
  tocCard.querySelector('h3').addEventListener('click', function () {
    if (window.innerWidth < 1024) tocCard.classList.toggle('toc-open');
  });
  aside.appendChild(tocCard);

  /* Related tools mini-links from the Related calculators cards */
  var cards = main.querySelectorAll('.related-cards .related-card, .commission-related-card, .bridge-related-card');
  if (cards.length) {
    var relCard = card('sidebar-related', 'Related tools');
    Array.prototype.slice.call(cards, 0, 3).forEach(function (rc) {
      var a = document.createElement('a');
      a.href = rc.getAttribute('href');
      var name = document.createElement('span');
      name.className = 'sidebar-related-name';
      var h3 = rc.querySelector('h3');
      name.textContent = h3 ? h3.textContent.trim() : rc.textContent.trim();
      var desc = rc.querySelector('p');
      if (desc) {
        var small = document.createElement('small');
        small.textContent = desc.textContent.trim();
        name.appendChild(small);
      }
      var arrow = document.createElement('span');
      arrow.className = 'sidebar-related-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '→';
      a.appendChild(name);
      a.appendChild(arrow);
      relCard.appendChild(a);
    });
    aside.appendChild(relCard);
  }

  /* RealtorCRM card */
  var crm = card('sidebar-crm', 'RealtorCRM');
  var p = document.createElement('p');
  p.textContent = 'Tracking deals and owner follow-ups? Keep clients and deals organized in one place.';
  var btn = document.createElement('a');
  btn.className = 'sidebar-crm-btn';
  btn.href = '../real-estate-crm/';
  btn.textContent = 'Explore RealtorCRM →';
  crm.appendChild(p);
  crm.appendChild(btn);
  aside.appendChild(crm);
})();
