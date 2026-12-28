// Every road a person can take, against the stand-in AI. Prints one line for each check.
export default async (page, panel) => {
  const ok = (name, pass, more = '') => console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : more);
  const get = () => page.evaluate(() => document.querySelector('home-assistant').hass.callWS({type: 'pult/get'}));
  const ws = message => page.evaluate(message => document.querySelector('home-assistant').hass.callWS(message), message);
  const state = id => page.evaluate(id => document.querySelector('home-assistant').hass.states[id], id);
  const ask = async text => {
    if (!await panel.locator('section').isVisible()) await panel.locator('.spark').click();
    await panel.locator('form input').fill(text);
    await panel.locator('form input').press('Enter');
    await page.waitForTimeout(1500);
  };
  const press = async name => { await panel.getByRole('button', {name, exact: true}).click(); await page.waitForTimeout(900); };
  const ids = data => data.layout.pages[0].widgets.map(w => w.id).join();

  const light = panel.locator('[data-id=w3]'), bound = (await get()).current.layout.pages[0].widgets[2].bind.light;
  const box = await light.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 24);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + 34, {steps: 5});
  await page.mouse.up();
  await page.waitForTimeout(1200);
  const lit = await state(bound);
  ok('dragging the arc sets brightness', lit.state === 'on' && Math.abs(lit.attributes.brightness / 2.55 - 57) < 8, JSON.stringify([lit.state, lit.attributes.brightness]));
  await page.screenshot({path: '/tmp/f1.png'});
  const before = ids((await get()).current);

  await ask('add a moon');
  let data = await get();
  ok('a request becomes a proposal', !!data.proposal && !ids(data.current).includes('moon'), data.error);
  await page.screenshot({path: '/tmp/f2.png'});
  await panel.locator('[data-id=w3] > iframe').click({timeout: 4000});
  await page.waitForTimeout(600);
  ok('while a change waits, the other widgets still work', (await state(bound)).state === 'off');
  await ask('narrow the light');
  await panel.locator('[data-id=w3] > iframe').click({timeout: 4000});
  await page.waitForTimeout(600);
  ok('and a proposed one controls nothing', (await state(bound)).state === 'off');
  await page.reload();
  await panel.locator('.spark.waiting').waitFor();
  ok('after a reload the window is closed and the button says a decision waits', !await panel.locator('section').isVisible());
  await panel.locator('.spark').click();
  await press('Вернуть');
  data = await get();
  ok('putting back leaves no trace', !data.proposal && ids(data.current) === before && data.versions === 0);

  await ask('add a moon');
  await press('Оставить');
  data = await get();
  ok('keeping saves it, with a version to go back to', ids(data.current).includes('moon') && data.versions === 1);
  await press('Отменить');
  data = await get();
  ok('undo brings the old one back', ids(data.current) === before && !data.current.modules.moon);

  await ask('make light blue');
  await ask('swap the big ones');
  data = await get();
  ok('a second request builds on the first', data.proposal.theme.light === '#3aa0ff' && ids(data.proposal) !== before && data.proposal.note.asked.length === 2);
  await press('Вернуть');

  await ask('tall');
  await page.waitForTimeout(1200);
  ok('a widget that does not fit says so', /«Tall» не помещается: снизу срезано \d+ px/.test(await panel.locator('.log').innerText()), await panel.locator('.log').innerText());
  await press('Попросить ИИ починить');
  await page.waitForTimeout(800);
  ok('and the AI is asked', (await get()).talk.some(line => line.who === 'user' && line.text.includes('(moon, ')));
  await press('Вернуть');

  await ask('thick');
  await page.waitForTimeout(1500);
  ok('a look that cuts widgets off says so too', (await panel.locator('.log').innerText()).includes('не помещается'));
  await press('Вернуть');

  await ask('round');
  const box3 = await panel.locator('[data-id=w3]').evaluate(node => { const {backgroundColor, borderTopWidth, borderRadius, paddingTop} = getComputedStyle(node); return [backgroundColor, borderTopWidth, borderRadius, paddingTop].join('|'); });
  ok('one look for every widget', box3 === 'rgb(17, 34, 51)|2px|20px|10px', box3);
  await page.screenshot({path: '/tmp/f5.png'});
  await press('Вернуть');

  await ask('refused once');
  data = await get();
  ok('an impossible layout goes back to the AI once', !!data.proposal && ids(data.proposal).includes('moon'), data.error);
  await press('Вернуть');

  await ask('broken please');
  ok('a broken module goes dark alone', await panel.locator('.broken').count() === 1 && await panel.locator('.widget').count() > 5);
  await page.screenshot({path: '/tmp/f3.png'});
  await press('Вернуть');
  ok('and the way back still works', await panel.locator('.broken').count() === 0);

  await ask('escape');
  await panel.locator('.broken').waitFor({timeout: 4000}).catch(() => {});
  ok('a module that opens another page is shut', await panel.locator('.broken').count() === 1);
  await press('Вернуть');

  for (let again = 0; again < 3; again++) {
    await ask('rush');
    await panel.locator('.broken').waitFor({timeout: 4000}).catch(() => {});
    ok('nor can it leave before anybody looks', await panel.locator('.broken').count() === 1);
    await press('Вернуть');
  }

  const said = await panel.locator('.log').innerText();
  ok('the window keeps the conversation', ['add a moon', 'Оставлено', 'escape'].every(text => said.includes(text)), said);
  await panel.getByRole('button', {name: 'Закрыть'}).click();
  ok('and closes', !await panel.locator('section').isVisible());
  await press('Правка');
  await panel.locator('[data-id=w3] .pick').click();
  await panel.getByRole('button', {name: 'Позже'}).click();
  await page.waitForTimeout(900);
  await page.screenshot({path: '/tmp/f4.png'});
  data = await get();
  ok('editing by hand moves a widget', data.current.layout.pages[0].widgets[3].id === 'w3', ids(data.current));
  // Touches faster than an answer of the server, at every distance from it.
  for (const pause of [0, 15, 40, 90]) {
    const [before, after] = await panel.evaluate(async (panel, pause) => {
      const nap = ms => new Promise(done => setTimeout(done, ms));
      const size = async () => (await panel.hass.callWS({type: 'pult/get'})).current.layout.pages[0].widgets[3].h;
      const touch = label => panel.shadowRoot.querySelector(`[data-id=w3] .cover [aria-label="${label}"]`).click();
      const before = await size();
      for (let step = 0; step < 3; step++) { touch('Выше'); if (pause) await nap(pause); }
      await nap(1000);
      const after = await size();
      for (let step = 0; step < 3; step++) { touch('Ниже'); if (pause) await nap(pause); }
      await nap(1000);
      return [before, after === before + 3 ? await size() : after];
    }, pause);
    ok(`quick touches all count, ${pause} ms apart`, before === after, `${before} ${after}`);
  }
  for (let step = 0; step < 24; step++) { await ws({type: 'pult/decide', what: 'undo'}); }
  await press('Готово');
  await press('Отменить');
  ok('and can be undone', ids((await get()).current) === before);
};
