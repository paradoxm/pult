// Widgets on each other, pinned, conditional, and windows: node shot.mjs out.png 1400 900 places.mjs
export default async (page, panel) => {
  const ok = (name, pass, more = '') => console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : more);
  const ws = message => page.evaluate(m => document.querySelector('home-assistant').hass.callWS(m), message);
  const call = (service, id) => page.evaluate(([s, i]) => document.querySelector('home-assistant').hass.callService('homeassistant', s, {entity_id: i}), [service, id]);
  const at = id => panel.locator(`[data-id=${id}]`);
  const tap = id => at(id).frameLocator('iframe').frameLocator('iframe').getByRole('button').first().click({timeout: 3000});
  const wait = (ms = 900) => page.waitForTimeout(ms);
  const window_ = panel.locator('.window');
  const start = (await ws({type: 'pult/get'})).current.layout;
  const light = start.pages[0].widgets[2].bind.light;
  await call('turn_off', light);
  const button = (id, place, open, title = '') => ({id, module: 'button', place, options: {open, title}});
  const layout = structuredClone(start);
  layout.pages[0].widgets = [
    ...start.pages[0].widgets.slice(0, 4),
    button('over', {on: 'w3', at: 'top-right', size: [64, 64]}, 'more'),
    {id: 'spot', module: 'clock', w: 4, h: 1, place: {x: 9, y: 7}},
    {id: 'when', module: 'clock', w: 3, h: 1, look: {fg: '#ff0000'}, show: {entity: light, state: 'on'}},
  ];
  layout.pages.push({id: 'secret', title: 'Secret', hidden: true, widgets: [{id: 's1', module: 'clock', w: 12, h: 3}]});
  layout.windows = [
    {id: 'more', title: 'Ещё', w: 6, widgets: [{id: 'm1', module: 'clock', w: 6, h: 1}, {id: 'm2', module: 'button', w: 3, h: 1, options: {open: 'secret', title: 'Дальше'}}]},
    {id: 'bell', title: 'Звонок', w: 4, show: {entity: light, state: 'on'}, widgets: [{id: 'b1', module: 'clock', w: 4, h: 1}]},
  ];
  layout.pinned = [button('stay', {pin: 'bottom', size: [240, 64]}, 'more', 'Окно')];
  const save = async made => ws({type: 'pult/save', layout: made, base: (await ws({type: 'pult/get'})).revision}).then(() => '', error => error.message);
  ok('the layout is accepted', !await save(layout), await save(layout));
  await at('over').waitFor();
  await wait(1500);

  const host = await at('w3').boundingBox(), over = await at('over').boundingBox();
  ok('a button sits in the corner of another widget', Math.abs(over.x + over.width - host.x - host.width) < 2 && Math.abs(over.y - host.y) < 2, JSON.stringify([host, over]));
  const {theme} = await page.evaluate(async () => (await document.querySelector('home-assistant').hass.callWS({type: 'pult/get'})).current);
  await panel.evaluate(node => { node.view.theme = {...node.view.theme, surface: '#112233', edge: '2px solid red', pad: '16px'}; node.draw(); });
  const box = id => at(id).evaluate(node => { const css = getComputedStyle(node); return [css.backgroundColor, css.borderTopWidth, css.paddingTop].join('|'); });
  ok('a common look leaves a small button on another alone', await box('w3') === 'rgb(17, 34, 51)|2px|16px' && await box('over') === 'rgba(0, 0, 0, 0)|0px|0px', [await box('w3'), await box('over')].join(' '));
  await panel.evaluate((node, theme) => { node.view.theme = theme; node.draw(); }, theme);
  const main = await panel.locator('main').boundingBox(), spot = await at('spot').boundingBox();
  ok('a placed widget stands in its column', Math.abs(spot.x + spot.width - (main.x + main.width - 20)) < 20, JSON.stringify([main, spot]));
  ok('a condition keeps a widget off the screen', !await at('when').isVisible());
  ok('a hidden page has no tab', await panel.locator('nav').getByText('Secret').count() === 0);
  await page.screenshot({path: '/tmp/p1.png'});

  await tap('over'); await wait();
  ok('the button opens a window', await window_.isVisible() && await at('m1').isVisible());
  await page.screenshot({path: '/tmp/p2.png'});
  await page.keyboard.press('Escape'); await wait(400);
  ok('Escape closes it', !await window_.isVisible());
  ok('and the focus goes back', await panel.evaluate(node => node.shadowRoot.activeElement?.closest('[data-id=over]') !== null));
  await tap('stay'); await wait();
  ok('a pinned button opens it too', await window_.isVisible());
  await panel.locator('.layer').click({position: {x: 5, y: 5}}); await wait(400);
  ok('a touch beside it closes it', !await window_.isVisible());
  await tap('stay'); await wait();
  await at('m1').frameLocator('iframe').frameLocator('iframe').locator('body').click(); await page.keyboard.press('Escape'); await wait(400);
  ok('Escape works from inside a widget', !await window_.isVisible());
  await tap('stay'); await wait();
  ok('the page behind is out of reach', await panel.locator('main').evaluate(node => node.inert));
  await call('turn_on', light); await wait(1300);
  ok('a second window comes over the first', await at('b1').isVisible());
  await call('turn_off', light); await wait(1300);
  ok('and gives the first one back', await at('m1').isVisible());
  await tap('m2'); await wait();
  ok('a button in a window leads to a hidden page', !await window_.isVisible() && await at('s1').isVisible() && await at('stay').isVisible());
  await panel.locator('nav button').nth(1).click(); await wait();

  const kept = await at('w3').locator(':scope > iframe').elementHandle();
  await call('turn_on', light); await wait(1500);
  ok('a window opens by itself', await window_.isVisible() && await at('b1').isVisible());
  ok('and the widget appears, in its own colour', await at('when').isVisible() && await at('when').frameLocator('iframe').frameLocator('iframe').locator('body').evaluate(node => getComputedStyle(node).color) === 'rgb(255, 0, 0)');
  ok('while the others are not redrawn', await kept.evaluate(node => node.isConnected));
  await panel.locator('.window').getByRole('button', {name: 'Закрыть'}).click(); await wait(400);
  await page.evaluate(([i]) => document.querySelector('home-assistant').hass.callService('light', 'turn_on', {entity_id: i, brightness: 90}), [light]); await wait(1200);
  ok('closed by hand, it stays closed', !await window_.isVisible());
  await call('turn_off', light); await wait(1200);
  await call('turn_on', light); await wait(1200);
  await call('turn_off', light); await wait(1200);
  ok('and closes by itself', !await window_.isVisible() && !await at('when').isVisible());

  layout.windows[1].show.stay = 4;
  await save(layout); await wait();
  await call('turn_on', light); await wait(700);
  await call('turn_off', light); await wait(1500);
  ok('a short signal keeps the window for a while', await window_.isVisible());
  await wait(4000);
  ok('and then lets it go', !await window_.isVisible());
  delete layout.windows[1].show.stay;

  await panel.getByRole('button', {name: 'Правка'}).click(); await wait();
  ok('editing shows what is hidden', await at('when').isVisible());
  await at('spot').locator('.pick').click();
  await at('spot').getByRole('button', {name: 'Влево'}).click(); await wait();
  await at('w3').locator(':scope > .cover .pick').click({position: {x: 60, y: 200}});
  await page.screenshot({path: '/tmp/p3.png'});
  await at('w3').locator(':scope > .cover').getByRole('button', {name: 'Убрать'}).click(); await wait();
  const spots = async () => { const {w, h, place} = (await ws({type: 'pult/get'})).current.layout.pages[0].widgets.find(it => it.id === 'spot'); return [w, h, place.x, place.y].join(); };
  const spotted = await spots(), moves = [];
  await at('spot').locator('.pick').click();
  for (const name of ['Вправо', 'Вверх', 'Вниз', 'Вниз', 'Уже', 'Шире', 'Выше', 'Ниже']) {
    await at('spot').getByRole('button', {name, exact: true}).click(); await wait(350);
    moves.push(await spots());
  }
  ok('and every way and size', spotted === '4,1,8,7' && moves.join(' ') === '4,1,9,7 4,1,9,6 4,1,9,7 4,1,9,8 3,1,9,8 4,1,9,8 4,2,9,8 4,1,9,8', [spotted, ...moves].join(' '));
  ok('but not off the edge', await at('spot').getByRole('button', {name: 'Вправо'}).isDisabled() && await at('spot').getByRole('button', {name: 'Шире'}).isDisabled());
  await at('when').locator('.pick').click();
  await at('when').getByRole('button', {name: 'Раньше'}).click(); await wait();
  const order = (await ws({type: 'pult/get'})).current.layout.pages[0].widgets.map(w => w.id);
  ok('a widget in the row steps over a placed one', order.indexOf('when') < order.indexOf('w4') && order.indexOf('when') < order.indexOf('spot'), order.join());
  const edited = (await ws({type: 'pult/get'})).current.layout.pages[0].widgets;
  ok('a placed widget moves by hand', edited.find(w => w.id === 'spot').place.x === 9);
  ok('what sat on a removed widget goes with it', !edited.some(w => ['w3', 'over'].includes(w.id)));
  await panel.getByRole('button', {name: 'Готово'}).click(); await wait(400);

  await page.setViewportSize({width: 390, height: 800});
  await save(layout); await wait(1500);
  const wide = await panel.locator('main').evaluate(node => node.scrollWidth - node.clientWidth);
  ok('a phone has no sideways scroll', wide <= 0, wide);
  await tap('stay'); await wait();
  await page.screenshot({path: '/tmp/p4.png'});
  await page.keyboard.press('Escape'); await wait(300);
  await page.setViewportSize({width: 1400, height: 900});

  await save({...layout, tabs: 'left', ai: 'left'}); await wait();
  await page.screenshot({path: '/tmp/p5.png'});
  await save({...layout, tabs: 'bottom'}); await wait();
  await page.screenshot({path: '/tmp/p6.png'});
  await save({...layout, tabs: 'none'}); await wait();
  await panel.locator('.spark').click(); await wait(400);
  ok('with no tabs the AI window has the buttons', !await panel.locator('nav').isVisible() && await panel.locator('.tools').getByRole('button', {name: 'Правка'}).isVisible() && await panel.locator('.tools button').count() < 3);
  await page.screenshot({path: '/tmp/p7.png'});
  const toggled = page.evaluate(() => new Promise(done => addEventListener('hass-toggle-menu', () => done(true), {once: true})));
  await panel.evaluate(node => node.toggleAttribute('narrow', true)); await panel.evaluate(node => node.draw());
  await panel.locator('.tools').getByRole('button', {name: 'Меню'}).click();
  ok('and the menu where the sidebar is hidden', await toggled);
  await panel.evaluate(node => { node.toggleAttribute('narrow', false); node.draw(); });
  await panel.locator('.tools').getByRole('button', {name: 'Правка'}).click();
  ok('and the way out of editing', await panel.locator('.tools').getByRole('button', {name: 'Готово'}).isVisible());
  await panel.locator('.tools').getByRole('button', {name: 'Готово'}).click();
  ok('and no names of pages', !(await panel.locator('section').innerText()).includes('Secret'));
  await page.keyboard.press('Escape');

  const plan = {
    pages: [
      {id: 'plan', title: 'План', behind: {camera: 'camera.demo_camera'}, widgets: [
        {id: 'map', module: 'picture', w: 8, h: 5, screen: 'wide', behind: {image: '/local/plan.svg', fit: 'fill'}, options: {title: 'Дом'}},
        {id: 'lamp', module: 'room', bind: {light}, place: {on: 'map', spot: [25, 50], size: [100, 100]}},
        {id: 'one', module: 'button', place: {on: 'map', at: 'top-right', size: [64, 64]}, options: {open: 'plan'}},
        {id: 'two', module: 'button', place: {on: 'map', at: 'top-right', size: [64, 64], offset: [-72, 0]}, options: {open: 'plan'}},
        {id: 'shy', module: 'picture', w: 4, h: 3, behind: {camera: 'camera.demo_camera'}, show: {entity: light, state: 'nothing'}},
        {id: 'far', module: 'picture', place: {on: 'shy', at: 'top', size: [64, 64]}, behind: {camera: 'camera.demo_camera'}},
        {id: 'live', module: 'picture', w: 4, h: 3, bind: {it: 'camera.demo_camera'}, behind: {camera: 'camera.demo_camera'}, options: {title: 'Двор'}},
      ]},
      {id: 'small', title: 'Телефон', screen: 'phone', widgets: [{id: 'tiny', module: 'clock', w: 4, h: 1}]},
    ],
  };
  ok('a plan is accepted', !await save(plan), await save(plan));
  await at('lamp').waitFor(); await wait(3000);
  const map = await at('map').boundingBox(), lamp = await at('lamp').boundingBox(), one = await at('one').boundingBox(), two = await at('two').boundingBox();
  ok('a lamp stands on its spot of the plan', Math.abs(lamp.x + 50 - map.x - map.width / 4) < 1 && Math.abs(lamp.y + 50 - map.y - map.height / 2) < 1, JSON.stringify([map, lamp]));
  ok('two buttons share a corner', Math.abs(one.x - two.x - 72) < 1 && one.y === two.y, JSON.stringify([one, two]));
  ok('the picture is there', await at('map').locator(':scope > .behind img').evaluate(img => img.naturalWidth > 0));
  ok('a camera plays under a widget and a page', await at('live').locator(':scope > .behind ha-camera-stream').count() === 1 && await panel.locator('.stage > .behind ha-camera-stream').count() === 1);
  ok('and not under a hidden one or what sits on it', await at('shy').locator('ha-camera-stream').count() === 0 && await at('far').locator('ha-camera-stream').count() === 0);
  await panel.evaluate(node => node.open('small'));
  ok('a page of the other screen does not open', await at('map').isVisible());
  ok('a broken module over a picture tells why', await panel.evaluate(node => {
    const widget = node.widgets.find(({spec}) => spec.id === 'live');
    widget.fail('no moon');
    const box = widget.node.querySelector('.broken'), {left, top, width, height} = box.getBoundingClientRect();
    return box.contains(node.shadowRoot.elementFromPoint(left + width / 2, top + height / 2)) && getComputedStyle(box).position === 'relative';
  }));
  ok('a page for the phone has no tab here', await panel.locator('nav').getByText('Телефон').count() === 0);
  await page.screenshot({path: '/tmp/p9.png'});
  await page.setViewportSize({width: 390, height: 800}); await wait(1500);
  ok('on a phone it has one, and the plan is gone', await panel.locator('nav').getByText('Телефон').isVisible() && await at('map').count() === 0 && await at('lamp').count() === 0);
  await page.setViewportSize({width: 1400, height: 900}); await wait(1500);
  ok('and back', await at('lamp').isVisible());
  await save(start);
};
