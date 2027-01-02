// Consolidated real-Chromium QA for website/dist/.
// Serves website/dist/ directly in-process (no manual server required).
// Requires external playwright-core (PLAYWRIGHT_MODULE or default resolution)
// and optionally AXE_PATH + CHROME_PATH.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { distRoot, loadRegistry } = require('./helpers/site-helpers.cjs');

let chromium;
try {
  ({ chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core'));
} catch (err) {
  console.error('playwright-core is required for browser-smoke.cjs (set PLAYWRIGHT_MODULE if installed outside website/).');
  process.exit(1);
}

const root = process.argv.includes('--production') ? path.resolve(__dirname, '../dist-production') : distRoot();
const tools = loadRegistry(root).filter((t) => t.status === 'published');
const mime = {
  '.mp4': 'video/mp4', '.vtt': 'text/vtt',
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.png': 'image/png', '.json': 'application/json',
};

const server = http.createServer((req, res) => {
  const reqPath = (req.url || '/').split('?')[0];
  let target = path.join(root, reqPath.endsWith('/') ? reqPath + 'index.html' : reqPath);
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
  if (!fs.existsSync(target)) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': mime[path.extname(target)] || 'application/octet-stream' });
  fs.createReadStream(target).pipe(res);
});

const axeSource = process.env.AXE_PATH && fs.existsSync(process.env.AXE_PATH)
  ? fs.readFileSync(process.env.AXE_PATH, 'utf8')
  : null;

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/`;
  const launchOpts = { headless: true };
  if (process.env.CHROME_PATH || fs.existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')) {
    launchOpts.executablePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  }
  const browser = await chromium.launch(launchOpts);
  let checks = 0;
  const check = (label, cond) => { assert(cond, label); checks++; };

  try {
    const errors = [];
    const badHttp = [];

    // Check all published calculators at desktop and mobile sizes.
    const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    for (const context of [desktopCtx, mobileCtx]) {
      const home = await context.newPage();
      const videoRequests = [];
      home.on('request', req => { if (req.url().includes('.mp4')) videoRequests.push(req.url()); });
      home.on('pageerror', e => errors.push('homepage: ' + e.message));
      await home.goto(baseUrl);
      await home.evaluate(() => document.fonts.ready);
      check('homepage fits viewport', await home.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      check('tour waits for playback', videoRequests.length === 0 && await home.locator('#tour').evaluate(v => v.paused && v.readyState === 0));
      await home.locator('#tour').press('Space');
      await home.waitForFunction(() => document.querySelector('#tour').currentTime > 0.25, null, {timeout:10000});
      check('tour starts', await home.evaluate(() => window.dataLayer.some(item => item.event === 'crm_demo_start')));
      await home.evaluate(() => {
        const tour = document.querySelector('#tour');
        tour.pause();
        tour.textTracks[0].mode = 'showing';
      });
      await home.waitForFunction(() => document.querySelector('#tour').textTracks[0].cues?.length > 0);
      await home.fill('#home-search', 'cap rate');
      check('cap rate search', await home.locator('#home-search-results a').first().getAttribute('href') === 'cap-rate-calculator/');
      await home.close();
    }
    for (const tool of tools) {
      const url = `${baseUrl}${tool.publicUrl}`;
      const dp = await desktopCtx.newPage();
      dp.on('pageerror', (e) => errors.push(`${tool.slug}: ${e.message}`));
      dp.on('response', (r) => { if (r.status() >= 400) badHttp.push(`${tool.slug}: ${r.status()} ${r.url()}`); });

      const res = await dp.goto(url, { waitUntil: 'domcontentloaded' });
      await dp.evaluate(() => document.fonts.ready);
      check(`${tool.slug} HTTP 200`, res.status() === 200);

      const dm = await dp.evaluate(() => {
        const panel = document.querySelector('.panel')?.getBoundingClientRect();
        const result = document.querySelector('.result')?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth > window.innerWidth,
          h1Count: document.querySelectorAll('h1').length,
          hasBack: Boolean(document.querySelector('.calc-back')),
          alignedTop: panel && result ? Math.abs(panel.top - result.top) <= 2 : false,
          hasCopy: Boolean(document.querySelector('#copy-results')),
          hasPrint: Boolean(document.querySelector('#print-results')),
          brokenImg: [...document.images].filter((i) => !i.complete || !i.naturalWidth).length,
        };
      });
      check(`${tool.slug} desktop no overflow`, !dm.overflow);
      check(`${tool.slug} single H1`, dm.h1Count === 1);
      check(`${tool.slug} no eyebrow back link`, !dm.hasBack);
      check(`${tool.slug} panel & result align top`, dm.alignedTop);
      check(`${tool.slug} has copy & print controls`, dm.hasCopy && dm.hasPrint);
      check(`${tool.slug} no broken images`, dm.brokenImg === 0);

      if (axeSource) {
        await dp.addScriptTag({ content: axeSource });
        const axeRes = await dp.evaluate(async () => await axe.run());
        check(`${tool.slug} zero axe violations`, axeRes.violations.length === 0);
      }
      await dp.close();

      const mp = await mobileCtx.newPage();
      await mp.goto(url, { waitUntil: 'domcontentloaded' });
      await mp.waitForTimeout(150);
      await mp.click('.menu-toggle');
      const mm = await mp.evaluate(() => {
        const inp = document.querySelector('.panel input[type=number]');
        const nav = document.querySelector('.nav');
        return {
          overflow: document.documentElement.scrollWidth > window.innerWidth,
          fontSize: inp ? parseFloat(getComputedStyle(inp).fontSize) : 16,
          navOpen: Boolean(nav && nav.classList.contains('is-open')),
        };
      });
      check(`${tool.slug} mobile no overflow`, !mm.overflow);
      check(`${tool.slug} mobile inputs >= 16px`, mm.fontSize >= 16);
      check(`${tool.slug} mobile menu toggles open`, mm.navOpen);
      await mp.close();
    }

    // 2. Public core pages & mega-menu check.
    for (const route of ['', 'tools/', 'resources/', 'about/', 'real-estate-crm/', 'contact/']) {
      const p = await desktopCtx.newPage();
      p.on('pageerror', (e) => errors.push(`${route || 'home'}: ${e.message}`));
      const r = await p.goto(`${baseUrl}${route}`, { waitUntil: 'domcontentloaded' });
      check(`/${route} HTTP 200`, r.status() === 200);
      check(`/${route} no overflow`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
      if (route === 'resources/') {
        check('/resources/ 11 article cards', (await p.locator('.article-card').count()) === 11);
      }
      if (route === '') {
        await p.click('#tools-menu-toggle');
        check('menu contains every calculator', (await p.locator('[data-menu-tool]').count()) === tools.length);
        check('menu shows eight featured tools', (await p.locator('#list-featured .finder-list a:visible').count()) === 8);
      }
      await p.close();
    }

    check('no uncaught page errors', errors.length === 0);
    check('no HTTP >= 400 asset failures', badHttp.length === 0);

    await desktopCtx.close();
    await mobileCtx.close();
    console.log(`PASS browser-smoke: ${checks} Chromium checks across all ${tools.length} calculators and 6 public pages${axeSource ? ' (+ axe-core)' : ''}.`);
  } finally {
    await browser.close();
    server.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
