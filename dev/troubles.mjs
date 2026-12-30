// What a person sees when something goes wrong, in both languages: node shot.mjs out.png 1280 800 troubles.mjs
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

const WORDS = {
  ru: {lang: 'ru', ask: 'Что изменить?', send: 'Отправить', stop: 'Стоп', former: 'Вернуть прежнюю версию', clip: 'Прикрепить картинку', close: 'Закрыть', later: 'позже', after: 'после 2 января',
    reload: 'Не удалось загрузить дашборд. Обновите страницу', lost: 'Не удалось загрузить дашборд. Нет связи с Home Assistant', damaged: 'Возможно, повреждены файлы', nothing: 'Прежних версий нет',
    absent: 'AI Agent не подключён', noKey: 'в нём нет ключа', many: 'За раз можно не больше трёх картинок', stopped: 'Остановлено', shots: '▣ Картинок: 3', shot: '▣ Картинка', nowhere: 'Нет страницы или окна «nope»', mend: 'Модуль «clock» (виджет w1) не работает', fix: 'Попросить ИИ починить', tight: '«clock» не помещается: снизу срезано 40 px'},
  en: {lang: 'en', ask: 'What should change?', send: 'Send', stop: 'Stop', former: 'Put back the version before', clip: 'Attach a picture', close: 'Close', later: 'later', after: 'after January 2',
    reload: 'Could not load the dashboard. Reload the page', lost: 'Could not load the dashboard. No connection to Home Assistant', damaged: 'may be damaged', nothing: 'There is no earlier version',
    absent: 'AI Agent is not connected', noKey: 'has no key', many: 'Up to 3 pictures at once', stopped: 'Stopped', shots: '▣ Pictures: 3', shot: '▣ Picture', nowhere: 'There is no page or window “nope”', mend: 'The module “clock” (widget w1) does not work', fix: 'Ask AI to fix it', tight: '“clock” does not fit: 40 px are cut off at the bottom'},
};
// Every code the server can answer with, taken from the server itself.
const code = ['__init__', 'agent', 'automate'].map(name => readFileSync(new URL(`../custom_components/pult/${name}.py`, import.meta.url), 'utf8')).join('\n');
const CODES = new Set([...code.matchAll(/(?:send_error\([^,]+, |AgentError\(|"code": |_unsaved.*?send_error\([^,]+, )"(\w+)"/g), ...code.matchAll(/^    \("(\w+)", r"/gm)].map(([, name]) => name));
// The panel itself never sends an empty request.
CODES.delete('empty');

export default async (page, panel) => {
  const ok = (name, pass, more = '') => console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : JSON.stringify(more));
  const sh = command => execFileSync('docker', ['exec', '-w', '/config/pult', 'pult-test', 'sh', '-c', command]);
  const wait = (ms = 600) => page.waitForTimeout(ms);
  const main = panel.locator('main'), log = panel.locator('.log'), input = panel.locator('form input:not([type=file])');
  const ready = () => panel.locator('.widget').first().waitFor();
  // `change` rewrites what pult/get answers; `refuse` is the error for every other command of Pult.
  const pretend = async (change, refuse) => {
    await panel.evaluate((node, [change, refuse]) => {
      const {connection} = node.hass;
      connection.real ??= connection.sendMessagePromise;
      const alter = change && new Function('data', change);
      connection.sendMessagePromise = async message => {
        if (refuse && message.type.startsWith('pult/') && (refuse.all || message.type !== 'pult/get')) throw refuse;
        const answer = await connection.real.call(connection, message);
        if (alter && message.type === 'pult/get') alter(answer);
        return answer;
      };
      return node.load();
    }, [change, refuse]);
    await wait(300);
  };
  const honest = () => panel.evaluate(node => { node.hass.connection.sendMessagePromise = node.hass.connection.real; return node.load(); });
  const save = async change => panel.evaluate(async (node, change) => {
    const data = await node.hass.callWS({type: 'pult/get'});
    new Function('layout', change)(data.current.layout);
    await node.hass.callWS({type: 'pult/save', layout: data.current.layout, base: data.revision});
  }, change);
  const open = async () => { if (!await panel.locator('section').isVisible()) await panel.locator('.spark').click(); };

  for (const w of [WORDS.ru, WORDS.en]) {
    const say = (name, ...more) => ok(`${w.lang}: ${name}`, ...more);
    await page.evaluate(lang => localStorage.setItem('selectedLanguage', JSON.stringify(lang)), w.lang);
    await page.reload();
    await ready();
    await wait(1000);

    await panel.locator('.spark').click();
    say('the panel speaks the language of the person', await input.getAttribute('placeholder') === w.ask, await input.getAttribute('placeholder'));
    for (const name of [...CODES, 'home_assistant_error', 'unknown_command', 'unknown_error']) {
      await pretend('', {code: name, message: 'DETAIL'});
      await input.fill('hello');
      await input.press('Enter');
      const text = await panel.locator('.log .error').last().innerText();
      const [letters, others] = w.lang === 'ru' ? [/[а-я]{4}/, /undefined|null/] : [/[a-z]{4}/, /undefined|null|[а-я]/i];
      if (!letters.test(text) || others.test(text) || (text.includes('DETAIL') && !['failed', 'invalid', 'home', 'untried'].includes(name))) say(`the error ${name} has words`, false, text);
    }
    say(`all ${CODES.size} errors have words`, CODES.size > 12, [...CODES]);
    await pretend('', {code: 'brand_new', message: 'Said by the server'});
    await input.press('Enter');
    say('an error nobody has words for is shown as it came', await panel.locator('.log .error').last().innerText() === 'Said by the server');
    await panel.evaluate(node => { node.failure = ''; });
    await honest();
    await input.fill('');

    const limits = 'data.talk.push({who: "error", text: "x", code: "limits", at: AT})';
    await pretend(limits.replace('AT', '"2030-01-02T10:00:00+00:00"'));
    const dated = await panel.locator('.log .error').last().innerText();
    await pretend(limits.replace('AT', 'null'));
    say('a limit says when to come back, if that is known', dated.includes(w.after) && (await panel.locator('.log .error').last().innerText()).endsWith(w.later), dated);
    await pretend('Object.assign(data, {busy: true, paused: {at: "2030-01-02T10:00:00+00:00"}})');
    const pause = await panel.locator('.log .now').innerText();
    await pretend('Object.assign(data, {busy: true, paused: {at: null}})');
    say('and so does work that waits for the limit', pause.includes(w.after) && (await panel.locator('.log .now').innerText()).includes(w.later), pause);
    await pretend('data.ai = false');
    say('without the add-on it says what to install, and nothing can be typed', (await log.innerText()).includes(w.absent) && !await panel.locator('form').isVisible());
    await pretend('Object.assign(data, {ai: false, token_missing: true})');
    say('with an old add-on it says to update it', (await log.innerText()).includes(w.noKey));
    await pretend('data.talk = []; data.proposal = {...data.current, note: {asked: ["add a lamp"], said: "Lamp added."}}');
    say('after a restart a proposal still tells what it is about', /add a lamp\s+Lamp added\./.test(await log.innerText()), await log.innerText());
    await pretend('data.proposal = {...structuredClone(data.current), note: {asked: ["x"], said: "y"}}; data.proposal.layout.pages[0].widgets[0].w = 5; delete data.proposal.layout.pages[0].widgets[0].options');
    await panel.evaluate(node => node.widgets[0].receive({type: 'over', px: 40}));
    say('a widget with no title is called by its module', (await log.innerText()).includes(w.tight), await log.innerText());
    await pretend('data.talk = [{who: "user", text: "", pictures: ["1", "2", "3"]}, {who: "user", text: "this", pictures: ["1"]}]');
    say('pictures are told in words', (await log.innerText()).includes(w.shots) && (await log.innerText()).includes(`${w.shot}\nthis`), await log.innerText());
    await honest();

    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), panel.getByRole('button', {name: w.clip}).click()]);
    const shot = await page.screenshot({clip: {x: 0, y: 0, width: 80, height: 60}});
    await chooser.setFiles([1, 2, 3, 4].map(i => ({name: `${i}.png`, mimeType: 'image/png', buffer: shot})));
    await panel.locator('.log .error').waitFor();
    say('a fourth picture is left out, and it says so', await panel.locator('.shots button').count() === 3 && await panel.locator('.log .error').innerText() === w.many);
    await panel.locator('.shots button').first().click();
    say('taking one of the same pictures away leaves the others', await panel.locator('.shots button').count() === 2, await panel.locator('.shots button').count());
    while (await panel.locator('.shots button').count()) await panel.locator('.shots button').first().click();

    const before = (await panel.evaluate(node => node.hass.callWS({type: 'pult/get'}))).talk.length;
    await input.fill('   ');
    await input.press('Enter');
    await wait(400);
    say('an empty request is not sent', (await panel.evaluate(node => node.hass.callWS({type: 'pult/get'}))).talk.length === before);
    await input.fill('slow moon');
    await input.press('Enter');
    await panel.getByRole('button', {name: w.stop, exact: true}).click();
    await panel.locator('.spark:not(.busy)').waitFor();
    say('Stop stops the work', (await log.innerText()).trim().endsWith(w.stopped) && !(await panel.evaluate(node => node.data.proposal)), await log.innerText());

    await panel.locator('section').getByRole('button', {name: w.close}).click();
    await panel.locator('[data-id=w1]').click();
    await panel.evaluate(node => node.widgets.find(({spec}) => spec.id === 'w1').receive({type: 'open', id: 'nope'}));
    const broken = panel.locator('[data-id=w1] .broken');
    say('a button to nowhere names what is missing', (await broken.innerText()).includes(w.nowhere), await broken.innerText());
    await panel.evaluate(node => { node.ask = text => { node.asked = text; }; });
    await broken.getByRole('button', {name: w.fix}).click();
    say('and the AI is told which module to mend', (await panel.evaluate(node => { const {asked} = node; delete node.ask; return asked; })).startsWith(w.mend));

    await save('layout.pages[0].title = "Changed"');
    for (const [name, spoilt] of [['is not JSON', '{'], ['is not a dashboard', '{}']]) {
      sh(`cp current/layout.json /tmp/good.json; echo '${spoilt}' > current/layout.json`);
      await page.reload();
      const back = panel.getByRole('button', {name: w.former});
      await back.waitFor();
      say(`a file that ${name} is named, with a way back`, (await main.innerText()).includes(w.damaged) && !await panel.locator('.spark').isVisible());
      await back.click();
      if (spoilt === '{') {
        await ready();
        say('and the way back works', await panel.locator('.widget').count() > 5 && await panel.locator('.spark').isVisible());
      } else {
        await main.getByText(w.nothing).waitFor();
        say('and with no earlier version it says so', true);
        sh('cp /tmp/good.json current/layout.json');
      }
    }

    await page.route('**/runtime.js*', route => route.fulfill({status: 500}));
    await page.reload();
    await main.getByText(w.reload).waitFor();
    say('half a panel asks to reload the page', true);
    await page.unroute('**/runtime.js*');
    await page.reload();
    await ready();
    await wait(800);
    await pretend('', {type: 'result', success: false, error: {code: 3, message: 'Connection lost'}, all: true});
    say('a lost connection leaves the dashboard on the screen', await panel.locator('.widget').count() > 5);
    await panel.evaluate(node => { for (const {node: it} of node.widgets) it.remove(); node.widgets = []; return node.load(); });
    say('and is named when there is nothing to show', await main.innerText() === w.lost, await main.innerText());
    await honest();
  }

  await open();
  await input.press('Escape');
  ok('Escape closes the conversation and gives the focus back', !await panel.locator('section').isVisible() && await panel.evaluate(node => node.shadowRoot.activeElement === node.spark));
  await panel.evaluate(node => { node.data.current.layout.pages[0].title = 'Old news'; node.draw(); node.hass.connection.reconnect(true); });
  await panel.locator('nav').getByText('Old news').waitFor({state: 'detached'});
  ok('what was missed while the connection was lost is shown when it is back', await panel.locator('.widget').count() > 5);

  // Of what the browser keeps for the tab.
  await open();
  await panel.evaluate(node => {
    node.set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) { if (key === 'pult-pictures') throw new DOMException('full', 'QuotaExceededError'); node.set.call(this, key, value); };
  });
  await input.fill('half a wish');
  await page.reload();
  await ready();
  ok('the draft is kept when there is no room for its pictures', await input.inputValue() === 'half a wish');
  await page.evaluate(() => { sessionStorage.setItem('pult-text', '{'); sessionStorage.setItem('pult-pictures', '{'); });
  await page.reload();
  await ready();
  ok('and a spoilt draft does not stop the panel', await input.inputValue() === '' && await panel.locator('.widget').count() > 5);

  // A proposal is shown where it is.
  const propose = change => `data.proposal = {...structuredClone(data.current), note: {asked: ["x"], said: ${JSON.stringify(change)}}}; const {layout} = data.proposal; ${change}`;
  await pretend(propose('layout.pages[1].behind = {image: "/local/plan.svg"}'));
  ok('a new background opens its page', await panel.evaluate(node => node.page === node.view.layout.pages[1].id));
  const windows = 'data.current.layout.windows = [{id: "win", title: "Win", widgets: [{id: "in", module: "clock", w: 4, h: 1}]}];';
  await pretend(`${windows} ${propose('layout.windows[0].widgets[0].h = 2')}`);
  ok('a change in a window opens the window, half the screen wide by default', await panel.locator('.window').isVisible() && await panel.locator('.window').evaluate(node => node.style.getPropertyValue('--w')) === '6');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await wait(300);
  ok('Escape with nothing open does nothing', !await panel.locator('.window').isVisible() && await panel.locator('.widget').count() > 5);
  await pretend('for (const page of data.current.layout.pages) page.screen = "phone"');
  ok('a dashboard made for the phone alone still opens on a big screen', await panel.locator('.widget').count() > 5);
  await honest();

  // The player for cameras comes with the cards, which nobody may have opened yet.
  ok('a camera waits for its player and leaves the picture when it is lost', await panel.evaluate(async node => {
    const id = Object.keys(node.hass.states).find(name => name.startsWith('camera.'));
    const get = customElements.get, helpers = window.loadCardHelpers;
    let made;
    customElements.get = name => (name === 'ha-camera-stream' && !made ? undefined : get.call(customElements, name));
    window.loadCardHelpers = async () => ({createCardElement: config => { made = config; }});
    const page = node.view.layout.pages[0];
    page.behind = {camera: id};
    node.draw();
    await new Promise(done => setTimeout(done, 500));
    customElements.get = get;
    window.loadCardHelpers = helpers;
    const player = () => node.shadowRoot.querySelectorAll('.stage > .behind ha-camera-stream').length;
    const seen = [made?.entity === id, player()], live = node.hass;
    const turn = state => { node.hass = {...live, states: {...live.states, [id]: {...live.states[id], state}}}; };
    turn('streaming');
    const fresh = node.shadowRoot.querySelector('.stage > .behind ha-camera-stream').stateObj.state;
    turn('unavailable');
    seen.push(fresh, player());
    node.hass = live;
    seen.push(player());
    delete page.behind;
    node.draw();
    return seen.join();
  }) === 'true,1,streaming,0,1');
  const versions = () => panel.evaluate(async node => (await node.hass.callWS({type: 'pult/get'})).versions);
  for (const title of ['One', 'Two', 'Three']) await save(`layout.pages[0].title = '${title}'`);
  await wait(500);
  const had = await versions();
  sh('echo "pult.module({slots: {}, setup() { return () => {}; }});" > current/modules/mine.js');
  await panel.evaluate(node => { window.confirm = () => true; return node.decide('undo'); });
  ok('Undo after a file was put in by hand shows what is there', await versions() === had && await panel.evaluate(node => 'mine' in node.data.current.modules));
  await panel.evaluate(node => Promise.all([node.decide('undo'), node.decide('undo')]));
  ok('and then works, once for a double touch', await versions() === had - 1, [had, await versions()]);
  await panel.evaluate(node => node.decide('undo'));
  ok('and at once again', await versions() === had - 2, [had, await versions()]);
  let loads = 0;
  page.on('load', () => loads++);
  // Playwright itself counts as a touch.
  const touched = (isActive, ago) => panel.evaluate((node, [isActive, ago]) => {
    Object.defineProperty(navigator, 'userActivation', {value: {isActive}, configurable: true});
    node.touchedAt = Date.now() - ago;
  }, [isActive, ago]);
  await touched(false, 61e3);
  await pretend("data.version = '99.0.0'; data.runs = [{of: 'scripts/x', going: true, steps: []}]");
  await wait(1500);
  ok('a new version waits for the end of a try', loads === 0, loads);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('denied'); }; });
  await pretend("data.version = '99.0.0'");
  await wait(2500);
  ok('and a browser that remembers nothing is not made to load for ever', loads === 0, loads);
  // What has run so far is counted by a reload from here, and lost by one from the page.
  await page.reload();
  await ready();
  loads = 0;
  await touched(true, 61e3);
  await pretend("data.version = '99.0.0'");
  await wait(2500);
  ok('a new version waits while somebody is at the screen', loads === 0, loads);
  await touched(false, 61e3);
  await wait(4000);
  await ready();
  ok('and then the open page loads itself anew', loads === 1, loads);
  await touched(false, 61e3);
  await pretend("data.version = '99.0.0'");
  await wait(2500);
  ok('once, whatever comes', loads === 1, loads);
};
