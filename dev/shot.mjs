// PW=<folder with playwright-core> node shot.mjs <out.png> [width] [height] [script run in the page]
import {readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const {chromium} = createRequire((process.env.PW || '/tmp/pw') + '/')('playwright-core');
const [out, width = 1280, height = 800, script] = process.argv.slice(2);
const browser = await chromium.launch({executablePath: '/usr/bin/google-chrome', headless: true});
// A check that fails must fail the run.
const log = console.log;
console.log = (...words) => { if (/^(FAIL|failed:|pageerror:)/.test(words[0])) process.exitCode = 1; log(...words); };
const page = await browser.newPage({colorScheme: process.env.THEME || 'dark', locale: process.env.PULT_LANG || 'ru', viewport: {width: +width, height: +height},
  ...(process.env.PHONE && {isMobile: true, hasTouch: true})});
page.on('console', m => ['error', 'warning'].includes(m.type()) && !/WebGL|dev mode/.test(m.text()) && console.log('console:', m.text().slice(0, 300)));
page.on('pageerror', e => console.log('pageerror:', String(e).slice(0, 300)));
page.setDefaultTimeout(5000);
// COVER=<folder> counts which lines of the panel ran, for coverage.mjs. A reload forgets the count, so it is taken before.
const {COVER} = process.env, ran = [], {coverage} = page;
const count = () => coverage.startJSCoverage({resetOnNavigation: false});
const take = async () => ran.push(...(await coverage.stopJSCoverage()).filter(({url}) => url.includes('/pult_static/')));
if (COVER) {
  await count();
  const reload = page.reload.bind(page);
  page.reload = async options => { await take(); await count(); return reload(options); };
}
const tokens = JSON.parse(readFileSync('/tmp/ha_tokens.json'));
await page.addInitScript(t => location.origin === 'http://127.0.0.1:8124' && window === top && localStorage.setItem('hassTokens', JSON.stringify({...t, expires: Date.now() + 1.5e6})), tokens);
try {
  await page.goto('http://127.0.0.1:8124/pult', {timeout: 15000});
  const panel = page.locator('pult-panel');
  await panel.locator('.widget').first().waitFor({timeout: 15000});
  await page.waitForTimeout(2000);
  // Its messages lie over the lower edge and take the touches.
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.textContent = 'notification-manager { display: none; }';
    document.querySelector('home-assistant').shadowRoot.append(style);
  });
  if (script) await (await import(pathToFileURL(resolve(script)))).default(page, panel);
} catch (error) { console.log('failed:', String(error).slice(0, 500)); }
await page.screenshot({path: out});
if (COVER) { await take(); writeFileSync(`${COVER}/panel.${Date.now()}.json`, JSON.stringify(ran)); }
await browser.close();
