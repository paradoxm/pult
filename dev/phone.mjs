// The panel on a phone, by real touches: PHONE=1 node shot.mjs /tmp/phone.png 360 800 phone.mjs
const ok = (name, good, seen) => console.log(good ? 'ok  ' : 'FAIL', name, good ? '' : JSON.stringify(seen));
const nap = ms => new Promise(done => setTimeout(done, ms));

export default async (page, panel) => {
  const touch = await page.context().newCDPSession(page);
  const swipe = async (x, y, dx, dy) => {
    await touch.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
    for (let i = 1; i <= 12; i++) {
      await touch.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: x + dx * i / 12, y: y + dy * i / 12}]});
      await nap(16);
    }
    await touch.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    await nap(500);
  };
  // The strip under the clock and the battery, which Home Assistant keeps free above every panel.
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--safe-area-inset-top', '36px');
    document.documentElement.style.setProperty('--safe-area-inset-bottom', '20px');
  });
  await nap(300);
  const box = await panel.boundingBox(), spark = await panel.locator('.spark').boundingBox();
  ok('the panel keeps inside the free part of the screen', box.y === 36 && box.y + box.height === 780, box);
  ok('the AI button is whole', spark.y + spark.height <= 780, spark);

  await page.evaluate(async () => {
    const {hass} = document.querySelector('home-assistant');
    const {current, revision} = await hass.callWS({type: 'pult/get'});
    const more = ['Цокольный этаж', 'Участок', 'Первый этаж'].map((title, i) => ({id: `long${i}`, title, widgets: [{id: `long${i}w`, module: 'clock', w: 4, h: 1}]}));
    await hass.callWS({type: 'pult/save', layout: {...current.layout, pages: [...current.layout.pages, ...more]}, base: revision});
  });
  await panel.locator('nav button', {hasText: 'Первый этаж'}).waitFor();
  await nap(1500);
  const tabs = await panel.locator('nav button').evaluateAll(all => all.map(node => {
    const {left, right} = node.getBoundingClientRect();
    return {text: node.textContent, left, right, cut: node.scrollWidth > node.clientWidth};
  }));
  ok('names of pages do not lie over each other', tabs.every((tab, i) => !tab.cut && (!i || tab.left >= tabs[i - 1].right - 1)), tabs);

  // The handle of a light takes the touch, so it has to stand away from the fingers below.
  await panel.evaluate(node => node.hass.callService('light', 'turn_on',
    {entity_id: node.widgets.find(widget => widget.spec.module === 'light').spec.bind.light, brightness_pct: 50}));
  await nap(1000);
  const main = panel.locator('main');
  const top = () => main.evaluate(node => node.scrollTop);
  const seen = new Set();
  for (const node of await panel.locator('main > .widget').all()) {
    const module = await node.evaluate(it => it.getRootNode().host.widgets.find(widget => widget.node === it).spec.module);
    if (seen.has(module)) continue;
    seen.add(module);
    for (const [place, part] of [['middle', .5], ['left edge', .12]]) {
      await node.evaluate(it => it.scrollIntoView({block: 'center'}));
      await nap(200);
      const area = await node.boundingBox(), from = await top();
      const room = await main.evaluate(it => it.scrollHeight - it.clientHeight - it.scrollTop);
      const way = room > 100 ? -1 : 1;
      await swipe(area.x + area.width * part, area.y + area.height / 2, 0, way * 150);
      ok(`a finger on ${module}, ${place}, moves the page`, Math.abs(await top() - from) > 60, [from, await top()]);
    }
  }

  const light = panel.locator('main > .widget').filter({has: page.locator('iframe')});
  for (const node of await light.all()) {
    if (await node.evaluate(it => it.getRootNode().host.widgets.find(widget => widget.node === it).spec.module) !== 'light') continue;
    await node.evaluate(it => it.scrollIntoView({block: 'center'}));
    await nap(300);
    const slider = node.frameLocator('iframe').frameLocator('iframe').locator('svg[role=slider]');
    const knob = await slider.locator('circle').last().boundingBox();
    const before = [await slider.getAttribute('aria-valuenow'), await top()];
    const right = knob.x > 180;
    await swipe(knob.x + knob.width / 2, knob.y + knob.height / 2, right ? -40 : 40, -110);
    const after = [await slider.getAttribute('aria-valuenow'), await top()];
    ok('the handle of the light follows the finger and the page stays', before[0] !== after[0] && before[1] === after[1], [before, after]);
    break;
  }

  const last = panel.locator('nav button', {hasText: 'Первый этаж'});
  await last.tap();
  await nap(800);
  const on = await panel.locator('nav .on').boundingBox();
  ok('the chosen page stays in sight', on.x >= 0 && on.x + on.width <= 360, on);
  await panel.locator('.spark').tap();
  await nap(400);
  const chat = await panel.locator('section').boundingBox(), field = await panel.locator('form').boundingBox();
  ok('the conversation takes the width and stays inside', chat.x === 0 && chat.width === 360 && chat.y >= 36 && chat.y + chat.height <= 780.5 && field.y + field.height <= 780.5, [chat, field]);
  await panel.locator('section header button').last().tap();
  await panel.locator('nav button:not(.menu)').first().evaluate(node => node.click());
  await nap(800);
  ok('the first page brings the menu back', (await panel.locator('.menu').boundingBox()).x >= 0);
  await main.evaluate(node => { node.scrollTop = 0; });
  await nap(1200);
};
