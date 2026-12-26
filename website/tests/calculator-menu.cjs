// Run against the local Astro preview, with the browser-smoke dependencies.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try {
    for(const width of [1280,390,820,320,768,920,1160]){
      const mobile=width<=760;
      const p=await browser.newPage({viewport:{width,height:800},hasTouch:mobile});
      p.setDefaultTimeout(5000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      async function open(path){
        await p.goto('http://localhost:4321/'+path);
        if(mobile) await p.click('.menu-toggle');
        await p.click('#tools-menu-toggle');
        await p.waitForSelector('#find-tool');
      }
      await open('');
      const metrics=await p.evaluate(()=>[document.documentElement.scrollWidth, ...['#tools-mega-menu','#site-menu'].map(s=>{
        const el=document.querySelector(s);return [el.clientWidth,el.scrollWidth,el.clientHeight,el.scrollHeight];
      })]);
      if(process.env.MENU_SCREENSHOTS) await p.screenshot({path:require('node:path').join(process.env.MENU_SCREENSHOTS,'menu-'+width+'.png')});
      if (mobile) assert(await p.evaluate(()=>document.querySelector('.header [data-brand-name]').getBoundingClientRect().right < document.querySelector('.menu-toggle').getBoundingClientRect().left));
      assert(metrics[0]<=width && metrics[1][1]<=metrics[1][0]);
      assert.equal(await p.locator('#list-featured a:visible').count(),mobile?4:8);
      await p.click('[data-group="investing"]');
      assert.equal(await p.locator('#list-investing a:visible').count(),8);
      await p.click('#list-investing .finder-more');
      assert.equal(await p.locator('#list-investing a:visible').count(),9);
      for(const [term,slug] of [['agent fees','commission'],['how much house can i afford','home-affordability'],['MAO','mao'],['monthly payment','mortgage']]){
        await p.fill('#find-tool',term);
        assert.equal(await p.locator('#finder-results a').first().getAttribute('href'),slug+'-calculator/');
      }
      await p.fill('#find-tool','notarealtool');
      assert.match(await p.innerText('#finder-results'),/No matches/);
      await p.click('#reset-tools');
      await p.fill('#find-tool','commission');
      await p.press('#find-tool','Enter');
      await p.waitForURL('**/commission-calculator/');
      await open('tools/');
      await p.click('[data-group="recent"]');
      assert.equal(await p.locator('#list-recent a').first().getAttribute('href'),'../commission-calculator/');
      await p.click('#forget-tools');
      assert(await p.isHidden('[data-group="recent"]'));
      await p.keyboard.press('Escape');
      assert(await p.isHidden('#tools-mega-menu'));
      assert.deepEqual(errors,[]);
      await p.close();
    }
    console.log('PASS calculator menu');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
