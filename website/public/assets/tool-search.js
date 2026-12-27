// Shared search for the header, homepage and directory.
(function () {
  'use strict';
  const normalize = value => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const matches = (text, words) => words.every(word => text.includes(word));
  const cache = new WeakMap();
  window.calculatorSearch = { normalize, matches };
  window.toolMatches = function (tool, query, extra) {
    if (!cache.has(tool)) {
      cache.set(tool, normalize([tool.title, tool.description, tool.category, tool.slug, tool.keywords].join(' ')));
    }
    const text = cache.get(tool) + (extra ? ' ' + normalize(extra) : '');
    return matches(text, normalize(query).split(' '));
  };
})();
