// Homepage "Browse all calculators" tabs.
// Accessible tab pattern: roving tabindex, Left/Right/Home/End keys,
// automatic activation. All four panels are in the HTML; inactive ones
// are hidden with the `hidden` attribute. Optional URL hash support
// (#buying, #selling, #investing, #tax) — other hashes are left alone.
(function () {
  var section = document.querySelector('.home-browse');
  if (!section) return;

  var tablist = section.querySelector('.home-browse-tabs');
  var tabs = Array.prototype.slice.call(section.querySelectorAll('[data-browse-tab]'));
  var panelsWrap = section.querySelector('.home-browse-panels');
  var panels = {};
  Array.prototype.forEach.call(section.querySelectorAll('[data-browse-panel]'), function (panel) {
    panels[panel.getAttribute('data-browse-panel')] = panel;
  });
  if (!tablist || !tabs.length) return;

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var HASH_IDS = ['buying', 'selling', 'investing', 'tax'];

  function currentId() {
    for (var i = 0; i < tabs.length; i++) {
      if (tabs[i].getAttribute('aria-selected') === 'true') return tabs[i].getAttribute('data-browse-tab');
    }
    return tabs[0].getAttribute('data-browse-tab');
  }

  function scrollTabIntoView(tab) {
    var listRect = tablist.getBoundingClientRect();
    var tabRect = tab.getBoundingClientRect();
    if (tabRect.left < listRect.left || tabRect.right > listRect.right) {
      var delta = tabRect.left - listRect.left - (listRect.width - tabRect.width) / 2;
      tablist.scrollBy({ left: delta, behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }

  function swapPanels(fromPanel, toPanel) {
    if (reducedMotion || !fromPanel || !panelsWrap) {
      if (fromPanel) fromPanel.hidden = true;
      toPanel.hidden = false;
      return;
    }
    // Animate the container height so the sections below do not jump.
    var startHeight = panelsWrap.offsetHeight;
    fromPanel.hidden = true;
    toPanel.hidden = false;
    var endHeight = panelsWrap.offsetHeight;
    if (startHeight === endHeight) return;
    panelsWrap.style.height = startHeight + 'px';
    panelsWrap.style.overflow = 'hidden';
    // Force reflow so the transition runs from the start height.
    void panelsWrap.offsetHeight;
    panelsWrap.style.transition = 'height .22s ease';
    panelsWrap.style.height = endHeight + 'px';
    var clear = function () {
      panelsWrap.style.height = '';
      panelsWrap.style.overflow = '';
      panelsWrap.style.transition = '';
      panelsWrap.removeEventListener('transitionend', clear);
    };
    panelsWrap.addEventListener('transitionend', clear);
    window.setTimeout(clear, 300);
  }

  function activate(id, options) {
    options = options || {};
    var fromId = currentId();
    if (fromId === id && !options.force) return;
    tabs.forEach(function (tab) {
      var selected = tab.getAttribute('data-browse-tab') === id;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.tabIndex = selected ? 0 : -1;
      if (selected) {
        if (options.focus) tab.focus();
        scrollTabIntoView(tab);
      }
    });
    swapPanels(panels[fromId], panels[id]);
    if (options.updateHash) {
      try {
        history.replaceState(null, '', '#' + id);
      } catch (e) {
        /* Hash is a nicety; never break tab switching over it. */
      }
    }
  }

  tabs.forEach(function (tab, index) {
    tab.addEventListener('click', function () {
      activate(tab.getAttribute('data-browse-tab'), { updateHash: true });
    });
    tab.addEventListener('keydown', function (event) {
      var target = null;
      if (event.key === 'ArrowRight') target = tabs[(index + 1) % tabs.length];
      else if (event.key === 'ArrowLeft') target = tabs[(index - 1 + tabs.length) % tabs.length];
      else if (event.key === 'Home') target = tabs[0];
      else if (event.key === 'End') target = tabs[tabs.length - 1];
      if (target) {
        event.preventDefault();
        activate(target.getAttribute('data-browse-tab'), { focus: true, updateHash: true });
      }
    });
  });

  // Open a specific tab when the page is loaded with one of its hashes.
  // Other hashes (e.g. #free-tools) are not touched.
  var initial = window.location.hash.replace('#', '');
  if (HASH_IDS.indexOf(initial) !== -1 && panels[initial]) {
    activate(initial, { force: true });
    var activeTab = section.querySelector('[data-browse-tab="' + initial + '"]');
    if (activeTab) scrollTabIntoView(activeTab);
  }
})();
