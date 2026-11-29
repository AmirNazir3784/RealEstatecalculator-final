const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function distRoot() {
  const dist = path.resolve(__dirname, '..', '..', 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) {
    console.error('website/dist not found. Run "npm --prefix website run build" first (tests run against the Astro build output).');
    process.exit(1);
  }
  return dist;
}

function readDist(root, rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

function walkFiles(dir, extRegex) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walkFiles(full, extRegex);
    return !extRegex || extRegex.test(entry.name) ? [full] : [];
  });
}

function htmlPages(root) {
  function scan(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory() && !['tests', 'reference', 'dist-production'].includes(entry.name)) {
        return scan(full);
      }
      return entry.isFile() && entry.name === 'index.html' ? [full] : [];
    });
  }
  return scan(root);
}

function loadRegistry(root) {
  const ctx = { window: {} };
  vm.runInNewContext(readDist(root, 'assets/tool-registry.js'), ctx);
  return ctx.window.realEstateTools;
}

class Element {
  constructor() {
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.style = {};
    this.value = '';
    this.textContent = '';
    this.hidden = false;
    this.disabled = false;
    this.classList = {
      toggle: (name, force) => {
        const names = new Set((this.className || '').split(' ').filter(Boolean));
        const on = force === undefined ? !names.has(name) : force;
        if (on) names.add(name);
        else names.delete(name);
        this.className = [...names].join(' ');
        return on;
      },
      remove: (name) => this.classList.toggle(name, false),
    };
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...children) { this.children = children; }
  closest(selector) {
    if (!this._closestCache) this._closestCache = {};
    if (!this._closestCache[selector]) this._closestCache[selector] = new Element();
    return this._closestCache[selector];
  }
  setAttribute(key, value) { this.attributes[key] = value; }
  getAttribute(key) { return this.attributes[key] ?? null; }
  addEventListener(name, fn) {
    if (!this.listeners[name]) this.listeners[name] = [];
    this.listeners[name].push(fn);
  }
  fire(name, event = {}) {
    if (event.target === undefined) event.target = this;
    for (const fn of this.listeners[name] || []) fn(event);
    if (this._bubbleTo && this._bubbleTo !== this) {
      for (const fn of this._bubbleTo.listeners[name] || []) fn(event);
    }
  }
  focus() { this.focused = true; }
  select() { this.selected = true; }
}

module.exports = {
  distRoot,
  readDist,
  walkFiles,
  htmlPages,
  loadRegistry,
  Element,
};
