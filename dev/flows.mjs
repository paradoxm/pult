// Every road a person can take, against the stand-in AI. Prints one line for each check.
export default async (page, panel) => {
  const questions = [];
  page.on('dialog', dialog => { questions.push(dialog.message()); return questions.length === 1 ? dialog.dismiss() : dialog.accept(); });
  const ok = (name, pass, more = '') => console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : more);
  const get = () => page.evaluate(() => document.querySelector('home-assistant').hass.callWS({type: 'pult/get'}));
  const ws = message => page.evaluate(message => document.querySelector('home-assistant').hass.callWS(message), message);
  const state = id => page.evaluate(id => document.querySelector('home-assistant').hass.states[id], id);
  const ask = async text => {
    if (!await panel.locator('section').isVisible()) await panel.locator('.spark').click();
    await panel.locator('form input:not([type=file])').fill(text);
    await panel.locator('form input:not([type=file])').press('Enter');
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
  const lamp = light.locator('iframe').contentFrame().locator('iframe').contentFrame().locator('svg').first(), ring = () => lamp.evaluate(node => getComputedStyle(node).outlineStyle);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * .6);
  await page.waitForTimeout(300);
  ok('a press with the mouse leaves no ring', await lamp.evaluate(node => node.matches(':focus')) && await ring() === 'none');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  ok('and the keyboard shows one', await ring() !== 'none');
  await page.screenshot({path: '/tmp/f1.png'});
  await panel.locator('.spark').click();
  const paste = (width, height) => panel.locator('form input:not([type=file])').evaluate(async (node, [width, height]) => {
    const canvas = Object.assign(document.createElement('canvas'), {width, height}), pen = canvas.getContext('2d');
    // Noise is the hardest picture to make small.
    const dots = pen.createImageData(width, height);
    for (let i = 0; i < dots.data.length; i++) dots.data[i] = i % 4 === 3 ? 255 : Math.random() * 255;
    pen.putImageData(dots, 0, 0);
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([await new Promise(done => canvas.toBlob(done))], 'shot.png', {type: 'image/png'}));
    node.dispatchEvent(new ClipboardEvent('paste', {clipboardData, bubbles: true, composed: true, cancelable: true}));
  }, [width, height]);
  const shots = panel.locator('.shots button');
  await paste(2400, 1600);
  await shots.first().waitFor();
  await panel.locator('input[type=file]').setInputFiles([{name: 'a.png', mimeType: 'image/png', buffer: await page.screenshot()}, {name: 'b.png', mimeType: 'image/png', buffer: Buffer.from('no')}]);
  await shots.nth(1).waitFor();
  await page.waitForTimeout(500);
  ok('pictures come by Ctrl+V and as files, and a bad file is named', await shots.count() === 2 && await panel.locator('.log .error').innerText() === 'Этот файл не открывается как картинка');
  await page.screenshot({path: '/tmp/f0.png'});
  const text = panel.locator('form input:not([type=file])'), chat = panel.locator('section');
  await text.fill('half a wish');
  await panel.locator('main').click({position: {x: 4, y: 4}});
  ok('a click beside the conversation closes it', !await chat.isVisible());
  await panel.locator('.spark').click();
  ok('and the draft waits', await text.inputValue() === 'half a wish' && await shots.count() === 2);
  await panel.locator('[data-id=w1]').click();
  await page.waitForTimeout(300);
  ok('so does a click on a widget', !await chat.isVisible());
  await panel.locator('.spark').click();
  // Until the window is painted, a press still goes to the widget under it.
  await page.waitForTimeout(300);
  const log = await panel.locator('.log').boundingBox();
  await page.mouse.move(log.x + 60, log.y + 20);
  await page.mouse.down();
  await page.mouse.move(log.x - 200, log.y + 20, {steps: 4});
  await page.mouse.up();
  ok('selecting its text past the edge does not', await chat.isVisible());
  await panel.getByRole('button', {name: 'Закрыть', exact: true}).click();
  await page.reload();
  await panel.locator('.widget').first().waitFor();
  await panel.locator('.spark').click();
  ok('the draft outlives a reload', await text.inputValue() === 'half a wish' && await shots.count() === 2);
  await panel.evaluate(node => {
    node.real = node.hass.callWS;
    node.hass.callWS = () => Promise.reject({type: 'result', success: false, error: {code: 3, message: 'Connection lost'}});
  });
  await text.press('Enter');
  await page.waitForTimeout(400);
  ok('what could not be sent comes back', await text.inputValue() === 'half a wish' && await shots.count() === 2 && await panel.locator('.log .error').innerText() === 'Не отправлено: нет связи с Home Assistant');
  await panel.evaluate(node => { node.hass.callWS = node.real; });
  await shots.nth(1).click();
  await paste(1568, 1568);
  await paste(1568, 1568);
  await shots.nth(2).waitFor();
  await ask('look');
  const seen = (await get()).talk.slice(-2);
  ok('three heavy pictures reach the AI', seen[0].pictures?.length === 3 && seen[1].text.match(/pictures\//g)?.length === 6 && await shots.count() === 0, JSON.stringify(seen));
  await page.screenshot({path: '/tmp/f00.png'});
  await panel.locator('.spark').click();
  const before = ids((await get()).current);

  await ask('add a moon');
  let data = await get();
  ok('a request becomes a proposal', !!data.proposal && !ids(data.current).includes('moon'), data.error);
  await page.screenshot({path: '/tmp/f2.png'});
  const spots = () => panel.evaluate(node => node.widgets.map(({node: it}) => { const {x, y, width, height} = it.getBoundingClientRect(); return [x, y, width, height].join(); }).join(' '));
  const marked = await spots();
  await panel.evaluate(node => node.widgets.forEach(({node: it}) => it.classList.remove('proposed')));
  ok('the mark of a change moves nothing', marked === await spots(), marked);
  ok('and covers nothing: it is in the gap around', await panel.evaluate(node => {
    const [it] = node.widgets.filter(widget => widget.proposed).map(widget => widget.node);
    it.classList.add('proposed');
    const mark = getComputedStyle(it, '::after');
    return ['top', 'right', 'bottom', 'left'].every(side => parseFloat(mark[side]) + parseFloat(mark.borderTopWidth) <= 0) && mark.backgroundImage === 'none' && mark.pointerEvents === 'none';
  }));
  await panel.evaluate(node => node.widgets.forEach(({node: it, proposed}) => it.classList.toggle('proposed', proposed)));
  ok('what is in view already is not scrolled to', await panel.evaluate(async node => {
    const main = node.shadowRoot.querySelector('main'), first = node.widgets.find(({node: it}) => it.parentNode === main).node, last = node.widgets.filter(({node: it}) => it.parentNode === main).at(-1).node;
    const rest = node.shadowRoot.querySelector('section').hidden;
    node.shadowRoot.querySelector('section').hidden = true;
    main.scrollTop = 0;
    node.stage.style.maxHeight = `${first.getBoundingClientRect().bottom - node.stage.getBoundingClientRect().top + 5}px`;
    node.reveal(first);
    const calm = main.scrollTop;
    node.reveal(last);
    const far = main.scrollTop;
    node.stage.style.maxHeight = '';
    main.scrollTop = 0;
    node.shadowRoot.querySelector('section').hidden = rest;
    return calm === 0 && far > 0;
  }));
  await panel.locator('[data-id=w3] > iframe').click({timeout: 4000, position: {x: 120, y: 250}});
  await page.waitForTimeout(600);
  ok('while a change waits, the other widgets still work', (await state(bound)).state === 'off');
  await ask('narrow the light');
  await panel.locator('[data-id=w3] > iframe').click({timeout: 4000, position: {x: 120, y: 250}});
  await page.waitForTimeout(600);
  ok('and so does a proposed one, to be tried', (await state(bound)).state === 'on');
  await ask('by itself');
  await page.waitForTimeout(1500);
  ok('but only under a finger, never by itself', (await state(bound)).state === 'on' && (await get()).proposal.modules.eager);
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
  await page.waitForTimeout(500);
  data = await get();
  ok('undo asks first, and no is no', questions.length === 1 && ids(data.current).includes('moon') && data.versions === 1, questions);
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

  await ask('slow, old add-on');
  await ask('and one more');
  ok('a message sent meanwhile waits in sight', await panel.locator('.log').innerText().then(all => all.endsWith('and one more\n\nВозьмётся следующим') || all.endsWith('and one more\nВозьмётся следующим')), await panel.locator('.log').innerText());
  await page.screenshot({path: '/tmp/f9.png'});
  await page.waitForTimeout(5000);
  data = await get();
  ok('and is done after', !data.busy && !data.queued.length && data.talk.at(-2).text === 'and one more');
  if (data.proposal) await press('Вернуть');

  await ask('refused once');
  data = await get();
  ok('an impossible layout goes back to the AI once', !!data.proposal && ids(data.proposal).includes('moon'), data.error);
  await press('Вернуть');
  await ask('over the limit');
  ok('an error is in the language of the person', /^Лимит подписки на ИИ исчерпан\. Попробуйте после 2 января/.test(await panel.locator('.log .error').last().innerText()), await panel.locator('.log').innerText());
  await page.screenshot({path: '/tmp/f_error.png'});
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
      await panel.saving;
      const after = await size();
      for (let step = 0; step < 3; step++) { touch('Ниже'); if (pause) await nap(pause); }
      await panel.saving;
      return [before, after === before + 3 ? await size() : after];
    }, pause);
    ok(`quick touches all count, ${pause} ms apart`, before === after, `${before} ${after}`);
  }
  await press('Готово');
  await press('Отменить');
  ok('and can be undone at once', ids((await get()).current) === before);
  // There and back, undone in the middle of an edit: the next touch still has something to go back to.
  const layout = async () => JSON.stringify((await get()).current.layout), kept = await layout();
  const touch = async label => { await panel.evaluate((node, label) => node.shadowRoot.querySelector(`[data-id=w3] .cover [aria-label="${label}"]`).click(), label); await page.waitForTimeout(700); };
  await press('Правка');
  await panel.locator('[data-id=w3] .pick').click();
  await touch('Выше');
  await touch('Ниже');
  await press('Отменить');
  await touch('Выше');
  await press('Отменить');
  ok('an undo within an edit loses no version', await layout() === kept);
};
