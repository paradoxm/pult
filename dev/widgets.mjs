// One module in several sizes and states, side by side: node shot.mjs out.png 1280 800 widgets.mjs, MODULES=folder of new modules
import {readdirSync, readFileSync} from 'node:fs';
export default async (page, panel) => {
  const folder = process.env.MODULES;
  const extra = folder ? Object.fromEntries(readdirSync(folder).filter(f => f.endsWith('.js')).map(f => [f.slice(0, -3), readFileSync(`${folder}/${f}`, 'utf8')])) : {};
  const {widgets, states} = JSON.parse(process.env.SHOW);
  await page.evaluate(({extra, widgets, states}) => {
    const panel = (function find(root) {
      for (const node of root.querySelectorAll('*')) {
        if (node.localName === 'pult-panel') return node;
        const inside = node.shadowRoot && find(node.shadowRoot);
        if (inside) return inside;
      }
    })(document);
    const live = panel.hass;
    const now = new Date().toISOString();
    const made = Object.fromEntries(Object.entries(states).map(([id, [state, attributes]]) => [id, {entity_id: id, state, attributes, last_changed: now, last_updated: now}]));
    window.calls = [];
    const fake = Object.assign(Object.create(live), {states: {...live.states, ...made}, callService: async (...a) => { window.calls.push(a); }});
    // The home keeps sending its own state; the picture must stay ours.
    Object.defineProperty(panel, 'hass', {get: () => fake, set() {}, configurable: true});
    panel._hass = fake;
    panel.view = {...panel.view, modules: extra, layout: {pages: [{id: 'home', title: 'Test', widgets: widgets.map((w, i) => ({id: `t${i}`, bind: {}, ...w}))}]}};
    panel.data = {...panel.data, proposal: null, current: panel.view};
    panel.draw();
  }, {extra, widgets, states});
  await page.waitForTimeout(3500);
  if (process.env.TAP) {
    page.on('dialog', async d => { console.log('dialog:', d.type(), d.message()); await d.accept('1234'); });
    for (const tap of JSON.parse(process.env.TAP)) {
      await panel.locator('.widget').nth(tap[0]).frameLocator('iframe').getByRole('button').nth(tap[1]).click({timeout: 3000}).catch(e => console.log('tap failed', tap, String(e).slice(0, 120)));
      await page.waitForTimeout(700);
    }
    console.log(JSON.stringify(await page.evaluate(() => window.calls)));
  }
};
