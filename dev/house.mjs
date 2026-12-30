// Automations as a person meets them: node shot.mjs out.png 1280 900 house.mjs
export default async (page, panel) => {
  const ok = (name, pass, more = '') => console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : JSON.stringify(more));
  const wait = (ms = 600) => page.waitForTimeout(ms);
  const asked = [];
  let answer = true;
  page.on('dialog', dialog => { asked.push(dialog.message()); return answer ? dialog.accept() : dialog.dismiss(); });
  const log = panel.locator('.log'), input = panel.locator('form input:not([type=file])');
  const get = () => panel.evaluate(node => node.hass.callWS({type: 'pult/get'}));
  const state = id => panel.evaluate((node, id) => node.hass.states[id]?.state, id);
  const call = async (service, id) => {
    await panel.evaluate((node, [service, id]) => node.hass.callService(...service.split('.'), {entity_id: id}), [service, id]);
    if (service.startsWith('switch.')) await until(async () => service.endsWith(await state(id)));
    await wait(400);
  };
  const text = () => log.evaluate(node => node.innerText.replace(/\s+/g, ' '));
  const press = name => panel.locator('section').getByRole('button', {name, exact: true}).click().then(() => wait());
  const until = async right => { for (let i = 0; i < 60 && !await right(); i++) await wait(250); return right(); };
  const ask = async words => {
    if (!await panel.locator('section').isVisible()) await panel.locator('.spark').click();
    await input.fill(words);
    await input.press('Enter');
    await wait();
    await until(async () => !(await get()).busy);
    await wait(500);
  };
  const gates = panel.locator('[data-id=gates] > iframe').contentFrame().locator('iframe').contentFrame();
  const button = name => gates.getByText(name).click();
  const says = async (name, ...parts) => { const said = await text(); ok(name, parts.every(part => said.includes(part)), said); };

  await ask('gates');
  await says('what a button does is told in words', 'Открыть ворота новое', 'Сделает Открыть: Garage Door Включить: Bed Light, Яркость: 60 Подождать 30 с Закрыть: Garage Door', 'Нажмите кнопку на виджете');
  await button('Открыть ворота');
  await until(async () => /Устройство подтвердило.*● Подождать/.test(await text()));
  ok('a button of a proposed widget works at once and asks nothing', asked.length === 0 && ['open', 'opening'].includes(await state('cover.garage_door')) && await state('script.gates_open') === undefined);
  await says('each step tells what the device said', 'выполняется', '✓ Открыть: Garage Door', 'Устройство подтвердило', '○ Закрыть');
  const before = await log.locator('[data-since]').innerText();
  await wait(2200);
  ok('the pause counts its seconds', parseInt(await log.locator('[data-since]').innerText()) > parseInt(before), before);
  await page.screenshot({path: '/tmp/house1.png'});
  await press('Стоп');
  await until(async () => (await text()).includes('Остановлено'));
  await says('Stop is there and stops', 'Остановлено', '– Закрыть: Garage Door Не выполнено');
  ok('and the gates stay as they are', await state('cover.garage_door') === 'open');
  await button('Открыть ворота');
  await until(async () => (await gates.locator('button').first().innerText()).endsWith('…'));
  await button('Открыть ворота');
  ok('the button of a widget stops it too', await until(async () => { const [run] = (await get()).runs.slice(-1); return run.stopped && !run.going; }));
  await button('Только калитка');
  await until(async () => (await text()).includes('ответа нет'));
  await says('a lock that did not answer is named', 'Выполнено не всё', '! Запереть: Poorly Installed Door', 'Команда отправлена, ответа нет: Poorly Installed Door');
  await press('Оставить');
  ok('Keep makes it a script of Home Assistant', await until(async () => await state('script.gates_open') === 'off'));
  await button('Открыть ворота');
  ok('a kept button moves the gates at a touch and asks nothing', await until(async () => await state('script.gates_open') === 'on') && asked.length === 0, asked);
  await call('script.turn_off', 'script.gates_open');
  await panel.evaluate(node => { node.widgets.find(widget => widget.spec.module === 'gates').spec.confirm = true; });
  answer = false;
  await button('Открыть ворота');
  await wait();
  ok('one that is told to ask does, and No is no', asked.join() === 'Открыть ворота. Выполнить?' && await state('script.gates_open') === 'off', asked);
  answer = true;
  await button('Открыть ворота');
  ok('and Yes is yes', await until(async () => await state('script.gates_open') === 'on') && asked.length === 2, asked);
  await call('script.turn_off', 'script.gates_open');
  await page.keyboard.press('Escape');
  await panel.getByRole('button', {name: 'Отменить', exact: true}).click();
  ok('Undo takes away the widget and the script', await until(async () => await state('script.gates_open') === undefined) && !(await get()).current.modules.gates);

  await panel.evaluate(node => node.hass.callApi('POST', 'config/automation/config/old_one', {alias: 'Старая', triggers: [{trigger: 'state', entity_id: 'switch.decorative_lights', to: 'off'}], conditions: [], actions: [{action: 'light.turn_on', target: {entity_id: 'light.ceiling_lights'}}]}));
  await call('switch.turn_on', 'switch.ac');
  await call('switch.turn_on', 'switch.decorative_lights');
  await call('light.turn_on', 'light.kitchen_lights');
  await ask('window, change the old one');
  await until(async () => (await text()).includes('сейчас нет'));
  await says('an automation is told as when, if, does', 'Окно и отопление новое Когда Decorative Lights: Выключено Если AC: Выключено сейчас нет Сделает Выключить: Kitchen Lights', 'Старая, поправленная была «Старая»');
  await press('Попробовать');
  await says('while it is tried, the old one is off', 'Пробуем: выключить', 'Пока пробуете, старая выключена');
  await call('switch.turn_off', 'switch.decorative_lights');
  await until(async () => (await text()).includes('Дальше не пошла'));
  await says('and it tells why nothing happened', 'Окно и отопление Дальше не пошла: условие не выполнено');
  await call('switch.turn_off', 'switch.ac');
  ok('the answer to the condition follows the home', await until(async () => (await text()).includes('сейчас да')), await text());
  await call('switch.turn_on', 'switch.decorative_lights');
  await call('switch.turn_off', 'switch.decorative_lights');
  ok('the event really starts it', await until(async () => await state('light.kitchen_lights') === 'off'));
  await page.screenshot({path: '/tmp/house2.png'});
  await call('light.turn_on', 'light.kitchen_lights');
  await log.locator('.house', {hasText: 'Окно и отопление'}).getByRole('button', {name: '▶ Выполнить сейчас'}).click();
  ok('it can be run with no event', await until(async () => await state('light.kitchen_lights') === 'off'));
  await press('Пробуем: выключить');
  ok('a try can be ended without a decision', !(await get()).listening && !!(await get()).proposal);
  await press('Вернуть');
  ok('Put back leaves the old one as it was', await panel.evaluate(node => Object.values(node.hass.states).some(one => one.attributes.id === 'old_one' && one.state === 'on' && one.attributes.friendly_name === 'Старая')));
  await panel.evaluate(node => { const id = Object.values(node.hass.states).find(one => one.attributes.id === 'old_one').entity_id; return node.hass.callService('automation', 'turn_off', {entity_id: id}); });
  await ask('change the old one');
  await says('one that is turned off is told to stay off', 'Сейчас выключена в Home Assistant и останется выключенной');
  await press('Вернуть');
  await ask('drop the old one');
  await says('a removal is told before it is done', 'Старая Будет удалена');
  await press('Вернуть');

  const lamp = {entity_id: 'light.bed_light'}, dark = {condition: 'state', entity_id: 'switch.ac', state: 'off'};
  await ask(`with a button, exactly ${JSON.stringify({automations: {evening: {
    alias: 'Вечер', trigger: [{platform: 'state', entity_id: 'switch.decorative_lights', id: 'lamp'}, {platform: 'webhook', webhook_id: 'evening'}], condition: dark,
    action: [{if: [{condition: 'trigger', id: 'lamp'}], then: {service: 'light.turn_off', target: lamp}, else: [{service: 'light.turn_on', target: lamp}]}, {event: 'evening'}]}}})}`);
  await says('an old and branched one is told whole', 'Decorative Lights: меняется', '"webhook_id": "evening"', 'Если началось с: Decorative Lights: меняется, то Выключить: Bed Light иначе Включить: Bed Light', '"event": "evening"');
  await button('Вечер');
  ok('a widget of an automation turns its try on', await until(async () => (await get()).listening));
  await until(async () => (await gates.locator('button').innerText()).endsWith('…'));
  await button('Вечер');
  ok('and off', await until(async () => !(await get()).listening));
  await press('Вернуть');

  await ask(`with a button, exactly ${JSON.stringify({scripts: {only_if: {alias: 'Если темно', sequence: [{delay: 1}, {condition: 'state', entity_id: 'switch.ac', state: 'on'}, {action: 'light.turn_on', target: lamp}]}}})}`);
  await call('switch.turn_off', 'switch.ac');
  await button('Если темно');
  await until(async () => (await text()).includes('Закончено раньше'));
  await says('a script that ended at its condition is not called done', 'Закончено раньше', '✓ Подождать 1 с 1 с – Дальше, только если AC: Включено Не выполнено', '– Включить: Bed Light Не выполнено');
  await press('Вернуть');
  await ask(`exactly ${JSON.stringify({automations: {hall: {alias: 'Свет в коридоре', use_blueprint: {path: 'homeassistant/motion_light.yaml', input: {motion_entity: 'binary_sensor.movement_backyard', light_target: lamp}}}}})}`);
  await says('one made from a blueprint shows what it is made from', 'Свет в коридоре новое', 'homeassistant/motion_light.yaml', 'light.bed_light');
  await press('Вернуть');

  await ask(`exactly ${JSON.stringify({automations: {hall: {alias: 'Свет в коридоре', variables: {dark: true, door: 'cover.garage_door'}, triggers: [{trigger: 'state', entity_id: 'switch.decorative_lights', id: 'lamp'}],
    conditions: [{condition: 'trigger', id: 'lamp'}, '{{ dark }}', {condition: 'state', entity_id: 'switch.ac', state: 'off'}], actions: Array(12).fill({delay: 1})}}})}`);
  await until(async () => (await text()).includes('сейчас да'));
  ok('only what can be known before the event is marked', (await log.locator('.house small.yes, .house small.no').count()) === 1, await text());
  await says('its variables are told, with the names of devices', 'Где dark: true door: Garage Door');
  await log.evaluate(node => { node.scrollTop = 0; });
  await call('switch.turn_on', 'switch.ac');
  await until(async () => (await text()).includes('сейчас нет'));
  ok('news does not carry off somebody reading above', await log.evaluate(node => node.scrollTop === 0 && node.scrollHeight > node.clientHeight + 100));
  await press('Оставить');
  await panel.evaluate(node => node.hass.callApi('POST', 'config/automation/config/hall', {alias: 'Мой свет', triggers: [], conditions: [], actions: []}));
  await wait();
  await panel.locator('nav').getByRole('button', {name: 'Отменить', exact: true}).click();
  await until(async () => (await text()).includes('Отменено. Осталось'));
  await says('Undo names what it left to the person', 'Отменено. Осталось, потому что вы это меняли: Свет в коридоре');

  const told = lang => panel.evaluate(async (node, lang) => {
    const url = performance.getEntriesByType('resource').map(({name}) => name).find(name => name.includes('/describe.js'));
    const {describe} = await import(url);
    const hass = {...node.hass, areas: {hall: {name: 'Hall'}}, floors: {one: {name: 'First'}}, devices: {d1: {name: 'Box'}, d2: {name: 'x', name_by_user: 'My box'}}};
    const t = describe(hass, lang, undefined, [{trigger: 'state', entity_id: 'sensor.outside_temperature', id: 'rain'}, {trigger: 'time', at: '07:00:00'}]);
    const flat = part => (part.raw ? 'RAW' : [part.text, ...(part.steps || []).map(flat), ...part.others ? [part.other, ...part.others.map(flat)] : []].filter(Boolean).join(' | '));
    const door = 'binary_sensor.movement_backyard', heat = 'sensor.outside_temperature', on = {action: 'light.turn_on', target: {entity_id: 'light.bed_light'}};
    const has = {condition: 'state', entity_id: door, state: 'on'};
    return {
      triggers: [
        {trigger: 'state', entity_id: door}, {trigger: 'state', entity_id: door, from: 'off', to: 'on', for: {minutes: 2}}, {trigger: 'state', entity_id: door, attribute: 'x'},
        {trigger: 'numeric_state', entity_id: heat, above: 5, below: 10, for: '00:01:30'}, {trigger: 'time', at: ['07:30:00', 'input_datetime.wake']}, {trigger: 'time', at: {entity_id: 'x.y', offset: '1'}},
        {trigger: 'sun', event: 'sunset', offset: '-00:30:00'}, {trigger: 'sun', event: 'sunrise', offset: 90}, {trigger: 'zone', entity_id: 'person.x', zone: 'zone.home', event: 'leave'},
        {trigger: 'zone', entity_id: 'person.x', zone: 'zone.home', event: 'enter'}, {trigger: 'homeassistant', event: 'start'}, {trigger: 'webhook', webhook_id: 'x'}, {trigger: 'time_pattern', minutes: '/5'}, {trigger: 'time_pattern', hours: '/3', minutes: 0}, {trigger: 'time_pattern', minutes: 5}, {trigger: 'time_pattern', hours: 1, seconds: 2},
        {trigger: 'device', device_id: 'd1'}, {trigger: 'template', value_template: '{{ x }}', for: 5}, {trigger: 'event', event_type: 'bell', event_data: {a: 1}}, {trigger: 'state', entity_id: door, not_from: 'unavailable', to: 'on', not_to: 'x'},
      ].map(one => flat(t.trigger(one))),
      conditions: [
        '{{ x }}', {or: [has, {condition: 'numeric_state', entity_id: heat, below: 'sensor.x'}]}, {condition: 'not', conditions: [has, has]}, {and: [has]}, {and: [{condition: 'template', value_template: 'x'}]},
        {condition: 'time', after: '22:00:00', before: 'input_datetime.wake', weekday: ['mon', 'sun']}, {condition: 'sun', after: 'sunset'}, {condition: 'sun', after: 'sunrise', after_offset: '01:00:00', before: 'sunset'}, {condition: 'trigger', id: 'rain'}, {condition: 'trigger', id: '1'}, {condition: 'trigger', id: 'nobody'}, {condition: 'device', device_id: 'd1'}, {condition: 'sun', before: 'sunrise', before_offset: '-00:10:00'}, {condition: 'sun', before: 'sunset'}, {...has, attribute: 'level', state: ['a', 'b']}, {condition: 'zone', entity_id: 'person.x', zone: ['zone.home', 'zone.work']}, {...has, for: 60}, {...has, enabled: false},
      ].map(one => flat(t.condition(one))),
      actions: [
        '{{ x }}', {action: 'light.toggle', target: {area_id: 'hall', floor_id: 'one', device_id: ['d1', 'd2', 'd3'], label_id: 'x'}}, {action: 'nobody.knows', data: {list: [1]}}, {action: 'switch.turn_on', entity_id: 'switch.ac'}, {...on, response_variable: 'x'},
        {delay: '{{ x }}'}, {delay: {seconds: '{{ x }}'}}, {delay: 0}, {delay: 3700}, {wait_for_trigger: [{trigger: 'state', entity_id: door, to: 'on'}], timeout: 60}, {wait_for_trigger: {trigger: 'mqtt'}}, {wait_template: '{{ x }}', continue_on_timeout: false}, has, {condition: 'template', value_template: 'x'},
        {if: has, then: on, else: [on]}, {if: has, then: on}, {if: '{{ x }}', then: on}, {if: {condition: 'device'}, then: on}, {condition: 'device', device_id: 'd1'}, {action: 'light.turn_on', target: {area_id: 'x', floor_id: 'y'}}, {action: 'light.turn_on', target: {entity_id: '{{ lamp }}'}}, {condition: 'state', entity_id: 'light.gone', state: 'on'}, {choose: [{conditions: has, sequence: on}], default: on}, {choose: [{conditions: has, sequence: on}, {conditions: has, sequence: on}]}, {repeat: {count: 3, sequence: on}}, {repeat: {while: has, sequence: on}}, {repeat: {until: has, sequence: on}}, {repeat: {for_each: ['a'], sequence: on}}, {wait_template: '{{ x }}', timeout: 5}, {variables: {a: 1, b: '{{ x }}'}}, {action: 'weather.get_forecasts', response_variable: 'sky'},
        {parallel: [on, on]}, {sequence: [on]}, {scene: 'scene.evening'}, {stop: 'enough'}, {stop: ''}, {event: 'x'},
      ].map(one => flat(t.action(one))),
    };
  }, lang);
  const en = await told('en'), ru = await told('ru');
  const same = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), got);
  same('every kind of beginning has right words', en.triggers, [
    'Movement Backyard: changes',
    'Movement Backyard: Не обнаружено → Обнаружено for 2 min',
    'RAW',
    'Outside Temperature above 5 and below 10 for 1 min 30 s',
    'At 07:30, input_datetime.wake',
    'RAW',
    'The sun sets, 30 min earlier',
    'The sun rises, 1 min 30 s later',
    'person.x leaves Test',
    'person.x comes to Test',
    'Home Assistant starts',
    'RAW',
    'Every 5 min',
    'Every 3 h',
    'Every hour at :05',
    'RAW',
    'RAW',
    '{{ x }} for 5 s',
    'Event bell {"a":1}',
    'Movement Backyard: … (except Недоступно) → Обнаружено (except x)',
  ]);
  same('every kind of condition', en.conditions, [
    '{{ x }}',
    '(Movement Backyard: Обнаружено or Outside Temperature below sensor.x)',
    'not (Movement Backyard: Обнаружено or Movement Backyard: Обнаружено)',
    'Movement Backyard: Обнаружено',
    'x',
    'after 22:00 before input_datetime.wake Mon, Sun',
    'After sunset',
    'After sunrise, 1 h later and before sunset',
    'it began with: Outside Temperature: changes',
    'it began with: At 07:00',
    'RAW',
    'RAW',
    'before sunrise, 10 min earlier',
    'before sunset',
    'Movement Backyard, level: a or b',
    'person.x: Test or zone.work',
    'Movement Backyard: Обнаружено for 1 min',
    '(turned off) Movement Backyard: Обнаружено',
  ]);
  same('every kind of action', en.actions, [
    'RAW',
    'Toggle: Hall, First, Box, My box, d3, x',
    'nobody.knows: list: [1]',
    'Turn on: AC',
    'Turn on: Bed Light, the answer is kept as x',
    'Wait {{ x }}',
    'Wait {{ x }} s',
    'Wait 0 s',
    'Wait 1 h 1 min 40 s',
    'Wait until Movement Backyard: Обнаружено, at most 1 min',
    'RAW',
    'Wait until {{ x }}, and go no further without it',
    'Go on only if Movement Backyard: Обнаружено',
    'Go on only if x',
    'If Movement Backyard: Обнаружено, then | Turn on: Bed Light | otherwise | Turn on: Bed Light',
    'If Movement Backyard: Обнаружено, then | Turn on: Bed Light',
    'If {{ x }}, then | Turn on: Bed Light',
    'RAW',
    'RAW',
    'Turn on: x, y',
    'Turn on: {{ lamp }}',
    'Go on only if light.gone: on',
    'If Movement Backyard: Обнаружено, then | Turn on: Bed Light | otherwise | Turn on: Bed Light',
    'If Movement Backyard: Обнаружено, then | Turn on: Bed Light | Otherwise, if Movement Backyard: Обнаружено, then | Turn on: Bed Light',
    'Repeat 3 times | Turn on: Bed Light',
    'Repeat while Movement Backyard: Обнаружено | Turn on: Bed Light',
    'Repeat until Movement Backyard: Обнаружено | Turn on: Bed Light',
    'Repeat for each of ["a"] | Turn on: Bed Light',
    'Wait until {{ x }}, at most 5 s',
    'Remember: a = 1; b = {{ x }}',
    'weather.get_forecasts, the answer is kept as sky',
    'At the same time | Turn on: Bed Light | Turn on: Bed Light',
    'Turn on: Bed Light',
    'Scene: scene.evening',
    'Finish: enough',
    'Finish',
    'RAW',
  ]);
  same('and in Russian', [ru.triggers[1], ru.triggers[6], ru.conditions[1], ru.conditions[5], ru.actions[14]], [
    'Movement Backyard: Не обнаружено → Обнаружено в течение 2 мин',
    'Солнце садится, 30 мин раньше',
    '(Movement Backyard: Обнаружено или Outside Temperature ниже sensor.x)',
    'после 22:00 до input_datetime.wake пн, вс',
    'Если Movement Backyard: Обнаружено, то | Включить: Bed Light | иначе | Включить: Bed Light',
  ]);
};
