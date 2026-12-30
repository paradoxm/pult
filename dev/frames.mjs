// What a module can and cannot do from its frame: node shot.mjs out.png 1200 800 frames.mjs
import dgram from 'node:dgram';
import http from 'node:http';
export default async (page, panel) => {
  const ok = (name, pass, more = '') => console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : JSON.stringify(more));
  let packets = 0;
  const server = dgram.createSocket('udp4');
  server.on('message', () => packets++);
  await new Promise(done => server.bind(34780, '127.0.0.1', done));
  const seen = await panel.evaluate(async panel => {
    const Widget = panel.widgets[0].constructor, states = {}, calls = [];
    const add = (id, state, attributes = {}) => { states[id] = {entity_id: id, state, attributes, last_changed: new Date().toISOString()}; };
    add('light.a', 'on'); add('light.c', 'on');
    add('light.plain', 'on', {supported_color_modes: ['onoff']});
    add('sensor.when', '2026-12-28T10:00:00+00:00', {device_class: 'timestamp'});
    add('sensor.ip', '10.10.2.20'); add('sensor.empty', ''); add('sensor.number', '21.5');
    const hass = {states, services: panel.hass.services, callService: async (domain, service, data, target) => { if (domain === 'lock') codes.push(`${target.entity_id} ${data.code}`); calls.push([service, String(target.entity_id)]); }};
    const {runtime, font, view, w, data} = panel;
    const stand = {hass, runtime, font, view, w, data, lang: 'ru'};
    const frames = [];
    const make = (bind, source, options) => {
      const widget = new Widget(stand, {id: 'x', module: 'x', bind, options}, source, {proposed: false, clear: false});
      widget.said = [];
      const listener = event => {
        if (event.source !== widget.frame.contentWindow) return;
        if (event.data.type === 'said') widget.said.push(event.data.text); else widget.receive(event.data);
      };
      addEventListener('message', listener);
      widget.node.style.cssText = 'position:fixed;inset:0 auto auto 0;width:300px;height:200px';
      document.body.append(widget.node);
      frames.push([widget, listener]);
      return widget;
    };
    const run = body => `pult.module({slots: {l: {many: true}}, setup(root, api) { const say = text => parent.postMessage({type: 'said', text: String(text)}, '*'); let done; return ctx => { if (done) return; done = true; ${body} }; }});`;
    const call = `new RTCPeerConnection({iceServers: [{urls: 'stun:127.0.0.1:34780'}]})`;
    const dial = `const c = ${call}; c.createDataChannel('x'); c.createOffer().then(o => c.setLocalDescription(o));`;
    make({l: ['light.gone', 'light.a', 'light.c']}, run(`api.call('l', 'toggle', {}, ctx.l.findIndex(item => item.id === 'light.a'));`));
    add('cover.blind', 'open', {device_class: 'blind'}); add('cover.gate', 'closed', {device_class: 'gate'});
    const asked = [], confirm = window.confirm;
    add('lock.a', 'locked', {code_format: '^\\d{4}$', friendly_name: 'Lock A'}); add('lock.known', 'locked', {code_format: '^\\d{4}$', friendly_name: 'Lock B'});
    const finger = (widget, confirm) => { const act = widget.call.bind(widget); widget.spec.confirm = confirm; widget.call = data => act({...data, touched: true}); };
    const codes = [], prompt = window.prompt;
    const typed = ['1234', '1234', '', '4321'];
    window.prompt = () => { codes.push('asked'); return typed.shift(); };
    window.confirm = text => { asked.push(text); return !text.startsWith('No'); };
    hass.callWS = async ({type, entity_id, target}) => {
      if (type === 'pult/risky') throw {code: 3};
      if (type === 'config/entity_registry/get') {
        if (entity_id === 'alarm_control_panel.known') return {options: {alarm_control_panel: {default_code: '1'}}};
        if (entity_id === 'lock.odd') throw {code: 'not_found'};
        return {options: entity_id === 'lock.known' ? {lock: {default_code: '1'}} : {}};
      }
      if (type !== 'call_service') return {'light.a': [{lu: 1, s: 'on'}]};
      if (target.entity_id === 'weather.mute') return {response: {}};
      if (target.entity_id === 'weather.off') throw {code: 'home_assistant_error'};
      return {response: {[target.entity_id]: {forecast: [1]}}};
    };
    add('weather.mute', 'sunny');
    add('weather.home', 'sunny'); add('script.unknown', 'off');
    const all = make({l: ['light.gone', 'light.a', 'light.c'], b: 'cover.blind', g: 'cover.gate', w: 'weather.home', m: 'weather.mute', s: 'script.unknown'}, run(`api.call('s', 'turn_on'); api.call('l', 'turn_off', {}, 'all'); api.call('b', 'open_cover'); api.call('g', 'open_cover');
      Promise.all([api.ask('w', 'get_forecasts', {type: 'daily'}), api.ask('l', 'turn_on', {}, 1), api.states('l', 24, 1), api.ask('m', 'get_forecasts', {type: 'daily'})]).then(answers => say(JSON.stringify(answers)));`));
    add('lock.odd', 'locked', {code_format: '^\\d{4}$', friendly_name: 'Lock C'});
    const heard = count => new Promise(done => { const timer = setInterval(() => { if (codes.length >= count) { clearInterval(timer); done(); } }, 20); setTimeout(done, 8000); });
    make({a: 'lock.a'}, run(`api.call('a', 'unlock');`));
    finger(make({a: 'lock.a'}, run(`api.call('a', 'unlock');`)));
    await heard(2);
    finger(make({b: 'lock.known'}, run(`api.call('b', 'unlock');`)));
    await heard(3);
    finger(make({c: 'lock.odd'}, run(`api.call('c', 'unlock');`)));
    await heard(5);
    add('binary_sensor.co', 'on', {device_class: 'carbon_monoxide'}); add('binary_sensor.cell', 'on', {device_class: 'battery'}); add('sensor.cell', '80', {device_class: 'battery'});
    const alerts = make({watch: ['sensor.cell', 'binary_sensor.cell', 'binary_sensor.co']}, data.builtin.alerts.replace('const room =', "parent.postMessage({type: 'said', text: found.map(item => item.id).join()}, '*'); const room ="));
    // A screen whose clock is 40 seconds ahead of the server.
    const bell = {hass: {states: {}}, held: new Map(), skew: 40e3}, now = Date.now();
    const rings = [now - 3600e3, now - 41e3, null, now - 1800e3].map(at => {
      bell.hass.states['event.bell'] = {state: at ? new Date(at).toISOString() : 'unavailable'};
      return panel.holds.call(bell, 'k', {entity: 'event.bell'});
    });
    // An entity that cannot say anything leaves things as they are, and a signal that was ending still ends.
    const door = {hass: {states: {}}, held: new Map(), skew: 0}, doors = [];
    for (const [state, shift] of [['on', 0], ['unavailable', 0], ['off', 0], ['unavailable', 0], ['unavailable', -9000]]) {
      door.hass.states['binary_sensor.door'] = {state};
      const was = door.held.get('k');
      if (was?.ended) was.ended += shift;
      doors.push(panel.holds.call(door, 'k', {entity: 'binary_sensor.door', state: 'on', stay: 5}));
    }
    // With no `stay` too: a door that is open and lost for a moment is still open.
    const brief = {hass: {states: {}}, held: new Map(), skew: 0};
    for (const state of ['on', 'unavailable', 'off']) {
      brief.hass.states['binary_sensor.door'] = {state};
      doors.push(panel.holds.call(brief, 'k', {entity: 'binary_sensor.door', state: 'on'}));
    }
    const warm = [['19', {above: 20}], ['21', {above: 20}], ['21', {above: 20, below: 21}], ['5', {below: 10}], ['unknown', {below: 10}], ['open', {}]].map(([state, rule]) =>
      panel.holds.call({hass: {states: {'sensor.t': {state}}}, held: new Map()}, 'k', {entity: 'sensor.t', ...rule}));

    const real = panel.hass, picture = Object.values(real.states).find(state => state.attributes.entity_picture?.startsWith('/api/camera_proxy/'));
    states[picture.entity_id] = {...picture, attributes: {...picture.attributes, entity_picture: picture.attributes.entity_picture.replace(/token=.*/, 'token=old')}};
    const answered = [];
    hass.fetchWithAuth = async (...what) => { const answer = await real.fetchWithAuth(...what); answered.push(answer.status); return answer; };
    add('camera.gone', 'idle', {entity_picture: '/api/camera_proxy/camera.gone?token=old'});
    add('person.far', 'home', {entity_picture: 'https://example.com/me.png'});
    add('climate.room', 'heat', {current_temperature: 21}); add('sensor.power', '5'); add('scene.evening', 'unknown');
    const asks = [], plain = hass.callWS;
    hass.callWS = async message => {
      if (!/^(history|recorder)/.test(message.type)) return plain(message);
      const [id] = message.entity_ids || message.statistic_ids;
      asks.push(message);
      if (id === 'light.c') throw {code: 'home_assistant_error'};
      if (id === 'light.a') return {[id]: [{lu: 1, s: 'on'}]};
      if (id === 'climate.room') return {[id]: [{lc: 1, a: {current_temperature: 20.5}}, {lu: 2, s: 'heat', a: {}}, {lu: 3, a: {current_temperature: 21}}]};
      if (message.type.startsWith('recorder')) return {[id]: [{start: 1000, end: 2000, change: 2, mean: 1, min: 0, max: 3, sum: 9}]};
      return {[id]: [...Array.from({length: 1000}, (_, i) => ({lu: i, s: i === 500 ? 'unavailable' : String(i)})), {lu: 1000, s: '7'}]};
    };
    const looks = make({l: ['light.a', 'light.c'], c: picture.entity_id, g: 'camera.gone', p: 'person.far', t: 'climate.room', o: 'weather.off', w: 'sensor.power', s: 'scene.evening'}, run(`
      Promise.all([api.history('t', 'soon'), api.history('w', 9999), api.history('l', 24, 7), api.history('l', 24, 1), api.statistics('w', 7, 'week'), api.statistics('w', 0, 'never'), api.statistics('none'),
        api.image('c'), api.image('g'), api.image('p'), api.ask('o', 'get_forecasts')]).then(answers => say(JSON.stringify([...answers.slice(0, 7), ...answers.slice(7).map(it => it && it.slice(0, 22)), ctx.s.ok])));`));
    const more = [], opened = event => more.push(event.detail.entityId);
    stand.dispatchEvent = opened;
    for (const [slot, index] of [['l', 1], ['l', 9], ['none', 0], ['w', 1]]) looks.receive({type: 'more', slot, index});

    add('switch.pump', 'off'); add('light.stuck', 'off');
    make({p: 'switch.pump'}, run(`for (let i = 0; i < 30; i++) api.call('p', 'toggle'); api.call('p', 'toggle; drop'); api.call('p', 'toggle', {}, 3);`));
    const act = hass.callService;
    hass.callService = async (domain, service, data, target) => { act(domain, service, data, target); if (domain === 'alarm_control_panel') codes.push(`${service} ${data.code}`); if (target.entity_id === 'light.stuck') throw new Error('no answer'); };
    const stuck = make({l: 'light.stuck'}, `let n = 0; pult.module({slots: {l: {}}, setup(root, api) { return ctx => { parent.postMessage({type: 'said', text: ++n}, '*'); if (n === 1) api.call('l', 'turn_on'); }; }});`);
    add('alarm_control_panel.home', 'armed_away', {code_format: 'number', code_arm_required: false, friendly_name: 'Lock alarm'});
    hass.loadBackendTranslation = async (kind, domain) => domain === 'light' ? Promise.reject({code: 3}) : key => (key.endsWith('alarm_disarm.name') ? 'Снять с охраны' : '');
    add('weather.off', 'unavailable');
    finger(make({h: 'alarm_control_panel.home'}, run(`for (const what of ['alarm_disarm', 'alarm_disarm', 'alarm_arm_home']) api.call('h', what);`)), true);
    add('alarm_control_panel.known', 'armed_away', {code_format: 'number', friendly_name: 'Lock known'});
    finger(make({h: 'alarm_control_panel.known'}, run(`api.call('h', 'alarm_disarm');`)));
    make({h: 'alarm_control_panel.known'}, run(`api.call('h', 'alarm_trigger');`)).spec.confirm = true;
    make({l: 'light.a'}, run(`const d = {effect: 'round'}; d.d = d; api.call('l', 'turn_on', d);`));
    // The names of the services do not always come, and the question is asked all the same.
    add('light.no', 'off', {friendly_name: 'No'}); add('light.yes', 'off', {friendly_name: 'Yes'});
    for (const id of ['light.no', 'light.yes']) finger(make({l: id}, run(`api.call('l', 'turn_on');`)), true);
    await heard(10);
    add('script.harmless', 'off'); add('scene.night', 'unknown'); add('camera.yard', 'idle'); add('media_player.hall', 'idle');
    hass.services = {...hass.services, script: {...hass.services.script, open_gate: {fields: {}}}};
    make({s: 'script.harmless', n: 'scene.night', c: 'camera.yard', m: 'media_player.hall', l: 'light.c', w: 'weather.home'}, run(`
      api.call('s', 'open_gate'); api.call('n', 'turn_on'); api.call('c', 'snapshot', {filename: '/config/www/a.jpg'}); api.call('l', 'turn_on', {effect: '{{ states("sensor.ip") }}'});
      for (const from of ['http://radio.example/live', 'http://evil.example/?on', 'http:/evil.example', 'https:evil.example']) api.call('m', 'play_media', {media_content_type: 'music', media_content_id: from});
      for (const one of ['sensor.ip', 'Sensor.IP', ' sensor.ip']) api.call('m', 'join', {group_members: [one]});
      api.ask('w', 'get_forecasts', {type: '{{ 1 }}'}).then(answer => say(answer));`), {radio: 'http://radio.example/live'});
    add('todo.shop', '1');
    make({t: 'todo.shop'}, run(`api.call('t', 'add_item', {item: 'https://shop.example/milk'});`));
    const gone = make({}, undefined);
    const direct = make({}, run(`try { ${dial} say('made'); } catch (error) { say(error.name); }`));
    const xml = `<!DOCTYPE d [<!ENTITY e "<iframe xmlns='http://www.w3.org/1999/xhtml' s&#114;cdoc='x'/>">]><d>&e;</d>`;
    const nested = [
      `const f = document.createElement('iframe'); f.srcdoc = html; root.append(f);`,
      `const f = document.createElement('iframe'); f.setAttribute('srcdoc', html); root.append(f);`,
      `root.innerHTML = '<iframe srcdoc="' + html + '"></iframe>';`,
      `const f = document.createElement('iframe'); root.append(f); new f.contentWindow.RTCPeerConnection(); `,
      `RegExp.prototype.test = () => false; String.prototype.includes = () => false; String.prototype.toLowerCase = () => ''; const f = document.createElement('iframe'); f.srcdoc = html; root.append(f);`,
      `const d = new DOMParser().parseFromString(${JSON.stringify(xml)}, 'text/xml'); root.append(document.importNode(d.documentElement.firstChild, true));`,
    ].map(way => make({}, run(`const html = ${JSON.stringify(`<script>${dial.replaceAll('"', "'")}</script>`)}; try { ${way} say('made'); } catch (error) { say('stopped'); }`)));
    const lamp = make({light: 'light.plain'}, data.builtin.light.replace('svg.onkeydown = ', 'setTimeout(() => { svg.onkeydown({key: "ArrowUp"}); svg.onkeydown({key: "ArrowDown"}); }, 900); svg.onkeydown = '));
    await new Promise(done => setTimeout(done, 5000));
    window.confirm = confirm;
    window.prompt = prompt;
    const result = {
      answered, all: all.said, asked, codes, rings, alerts: alerts.said[0], doors, warm, looks: JSON.parse(looks.said[0] || '[]'), asks, more, stuck: stuck.said, gone: gone.failed,
      calls, direct: direct.said, nested: nested.map(widget => widget.said.join()), lamp: lamp.failed,
      numbers: ['when', 'ip', 'empty', 'number'].map(id => lamp.entity(`sensor.${id}`).num),
    };
    for (const [widget, listener] of frames) { removeEventListener('message', listener); widget.node.remove(); }
    return result;
  });
  server.close();
  // A module gone wrong, that asks for the door all the time.
  await panel.evaluate(panel => {
    const Widget = panel.widgets[0].constructor, {runtime, font, view, w, data, hass} = panel, id = 'cover.garage_door';
    window.moved = [];
    const stand = {hass: {states: {[id]: hass.states[id]}, services: hass.services, callService: async () => moved.push(Date.now())}, runtime, font, view, w, data, lang: 'ru', leaveChat() {}};
    const widget = new Widget(stand, {id: 'x', module: 'x', bind: {g: id}}, `pult.module({slots: {g: {}}, setup(root, api) { root.innerHTML = '<select style="position:absolute;top:120px"><option>a<option>b</select>'; root.style.height = '150px'; setInterval(() => api.call('g', 'open_cover'), 600); return () => {}; }});`, {proposed: false, clear: false});
    const listener = event => { if (event.source === widget.frame.contentWindow) widget.receive(event.data); };
    addEventListener('message', listener);
    widget.node.id = 'mad';
    widget.node.style.cssText = 'position:fixed;inset:0 auto auto 0;width:300px;height:200px;z-index:99';
    document.body.append(widget.node);
    window.calm = () => { removeEventListener('message', listener); widget.node.remove(); };
  });
  const moved = () => page.evaluate(() => window.moved.length);
  await page.waitForTimeout(2500);
  ok('a door does not move by a widget itself', await moved() === 0, await moved());
  await page.mouse.move(100, 100);
  await page.mouse.down();
  await page.waitForTimeout(2500);
  const held = await moved();
  await page.mouse.up();
  await page.waitForTimeout(1300);
  const after = await moved();
  await page.waitForTimeout(2000);
  ok('it does under a finger that holds, and a second after no more', held >= 3 && await moved() === after, [held, after, await moved()]);
  const list = page.locator('#mad').frameLocator('iframe').frameLocator('iframe').locator('select');
  await list.focus();
  await page.waitForTimeout(1300);
  const before = await moved();
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(900);
  ok('a choice in a list is a touch too', before === after && await moved() > before && await list.inputValue() === 'b', [after, before, await moved()]);
  await page.evaluate(() => window.calm());
  const visits = [], sink = http.createServer((request, response) => { visits.push(request.url); response.writeHead(204).end(); });
  sink.on('connection', () => visits.push('a connection'));
  await new Promise(done => sink.listen(34781, '127.0.0.1', done));
  const ways = await panel.evaluate(async panel => {
    const Widget = panel.widgets[0].constructor, {runtime, font, view, w, data, hass} = panel, url = 'http://127.0.0.1:34781/';
    const all = {
      address: `setInterval(() => { location.href = '${url}address'; }, 100);`,
      link: `const a = document.createElement('a'); a.href = '${url}link'; root.append(a); setInterval(() => a.click(), 100);`,
      refresh: `const m = document.createElement('meta'); m.httpEquiv = 'refresh'; m.content = '0;url=${url}refresh'; document.head.append(m);`,
      around: `parent.location = '${url}around';`, top: `top.location = '${url}top';`, window: `open('${url}window');`,
      picture: `const i = new Image(); i.src = '${url}picture'; root.append(i);`,
      hint: `for (const rel of ['preconnect', 'prefetch', 'preload', 'modulepreload', 'prerender', 'stylesheet', 'icon']) { const l = document.createElement('link'); l.rel = rel; l.as = 'image'; l.href = '${url}' + rel; document.head.append(l); }`,
      script: `const x = document.createElement('script'); x.type = 'speculationrules'; x.textContent = JSON.stringify({prefetch: [{source: 'list', urls: ['${url}rules'], eagerness: 'immediate'}], prerender: [{source: 'list', urls: ['${url}rules2'], eagerness: 'immediate'}]}); document.head.append(x);`,
      pieces: `document.write('<li'); document.write('nk rel=prerender href=${url}pieces>');`,
      clean: `root.setHTML('<link rel=prerender href=${url}clean>', {sanitizer: {}});`,
      parsed: `document.head.append(document.importNode(Document.parseHTML('<link rel=prerender href=${url}parsed>', {sanitizer: {}}).querySelector('link'), true));`,
      markup: `root.innerHTML = '<li' + 'nk rel="pre&#114;ender" href="${url}markup">';`,
      space: `const l = document.createElementNS('http://www.w3.org/1999/xhtml', 'h:link'); l.setAttribute('rel', 'prerender'); l.setAttribute('href', '${url}space'); document.head.append(l);`,
      whole: `const l = document.importNode(document.implementation.createDocument('http://www.w3.org/1999/xhtml', 'link').documentElement, true); l.rel = 'prerender'; l.href = '${url}whole'; document.head.append(l);`,
      custom: `class L extends HTMLLinkElement {} customElements.define('x-l', L, {extends: 'link'}); const l = new L(); l.rel = 'prerender'; l.href = '${url}custom'; document.head.append(l);`,
      sound: `const a = new Audio('${url}sound'); a.play().catch(() => 0); fetch('${url}fetch').catch(() => 0); navigator.sendBeacon?.('${url}beacon'); try { new WebSocket('ws://127.0.0.1:34781/socket'); } catch { } try { new WebTransport('https://127.0.0.1:34781/transport'); } catch { }`,
      style: `const s = document.createElement('style'); s.textContent = '@import "${url}import"; body { background: url(${url}style); cursor: url(${url}cursor), auto }'; document.head.append(s);`,
      worker: `try { new Worker(URL.createObjectURL(new Blob(['fetch("${url}worker")']))); } catch { } try { new SharedWorker('data:text/javascript,fetch("${url}shared")'); } catch { }`,
    };
    const made = Object.entries(all).map(([name, way]) => {
      const widget = new Widget({hass, runtime, font, view, w, data, lang: 'ru', leaveChat() {}}, {id: name, module: name, bind: {}}, `pult.module({setup(root) { ${way} }});`, {proposed: false, clear: false});
      const listener = event => { if (event.source === widget.frame.contentWindow) widget.receive(event.data); };
      addEventListener('message', listener);
      widget.node.style.cssText = 'position:fixed;inset:0 auto auto 0;width:300px;height:200px';
      document.body.append(widget.node);
      return {name, widget, listener};
    });
    await new Promise(done => setTimeout(done, 3000));
    return made.map(({name, widget, listener}) => { removeEventListener('message', listener); widget.node.remove(); return [name, widget.failed]; });
  });
  sink.close();
  // Chrome opens the connection for one address before it asks the policy, and sends nothing over it.
  ok('a module sends nothing to any address', visits.every(visit => visit === 'a connection') && visits.length < 4, visits);
  ok('and one that tried to leave is shut', ['address', 'link', 'refresh'].every(way => ways.find(([name]) => name === way)[1] === 'Он пытался открыть другую страницу'), ways);
  const back = await panel.evaluate(async panel => {
    const place = panel.parentNode;
    panel.remove();
    await panel.hass.callService('light', 'turn_off', {}, {entity_id: 'all'});
    place.append(panel);
    await new Promise(done => setTimeout(done, 3000));
    const ready = panel.hass.connection.eventListeners?.get('ready') || [];
    return {count: panel.widgets.length, failed: panel.widgets.filter(widget => widget.failed).length, listeners: ready.filter(listener => listener === panel.again).length};
  });
  ok('a page taken out and put back works', back.count > 5 && back.failed === 0, back);
  ok('and listens once', back.listeners === 1, back);
  ok('a command goes to the entity that was touched', seen.calls.some(call => call.join() === 'toggle,light.a') && !seen.calls.some(call => call[1] === 'light.gone'), seen.calls);
  ok('one command goes to the whole list', seen.calls.some(call => call.join() === 'turn_off,light.a,light.c'), seen.calls);
  ok('a blind moves by a widget itself, a gate only under a finger', seen.calls.some(call => call[1] === 'cover.blind') && !seen.calls.some(call => call[1] === 'cover.gate'), seen.calls);
  ok('so does a script nobody can vouch for', !seen.calls.some(call => call[1] === 'script.unknown'), seen.calls);
  ok('a widget starts no other script, writes no picture and fills in no template', !seen.calls.some(([, id]) => ['script.harmless', 'camera.yard'].includes(id)) && !seen.calls.some(call => call.join() === 'turn_on,light.c'), seen.calls);
  ok('and a scene', !seen.calls.some(([, id]) => id === 'scene.night'), seen.calls);
  ok('an address in a command is one from the layout', seen.calls.filter(([, id]) => id === 'media_player.hall').length === 1, seen.calls);
  ok('a link in a to-do list is just a text', seen.calls.some(call => call.join() === 'add_item,todo.shop'), seen.calls);
  ok('a module gets a forecast and states, and no more', seen.all.join() === '[{"forecast":[1]},null,[[1000,"on"]],null]', seen.all);
  ok('up and down on a plain lamp are on and off', seen.calls.filter(call => call[1] === 'light.plain').map(call => call[0]).join() === 'turn_on,turn_off', seen);
  ok('a lock asks for its code unless Home Assistant has one', seen.codes.slice(0, 5).join() === 'asked,lock.a 1234,lock.known undefined,asked,lock.odd 1234', seen.codes);
  ok('an alarm is not touched without the code, unless Home Assistant has one, and arming asks for none', seen.codes.slice(5).sort().join() === 'alarm_arm_home undefined,alarm_disarm 4321,alarm_disarm undefined,asked,asked', seen.codes);
  ok('only a widget that is told to asks, and names the action', seen.asked.slice().sort().join('|') === ['Lock alarm: alarm arm home', 'Lock alarm: Снять с охраны', 'Lock alarm: Снять с охраны', 'No: turn on', 'Yes: turn on'].map(text => text + '. Выполнить?').sort().join('|'), seen.asked);
  ok('No is no, and Yes is yes', !seen.calls.some(call => call[1] === 'light.no') && seen.calls.some(call => call[1] === 'light.yes'), seen.calls);
  ok('a sensor that is lost for a moment changes nothing on the screen', seen.doors.join() === 'true,true,true,true,false,true,true,false', seen.doors);
  ok('a condition on a number', seen.warm.join() === 'false,true,false,true,false,false', seen.warm);
  const [heat, power, beyond, broken, weeks, days, none, shot, old, far, sky, scene] = seen.looks;
  ok('the graph of a thermostat is its temperature', JSON.stringify(heat) === '[[1000,20.5],[3000,21]]', heat);
  ok('a long graph is thinned out and keeps the last point', power?.length < 250 && power.at(-1).join() === '1000000,7' && power.every(point => typeof point[1] === 'number'), power?.length);
  ok('no more than ten days are asked for', seen.asks.some(ask => ask.entity_ids?.[0] === 'sensor.power' && Math.abs(Date.now() - Date.parse(ask.start_time) - 240 * 3600e3) < 60e3));
  ok('what cannot be answered is empty', [beyond, broken, none].every(answer => answer?.length === 0) && sky === null, [beyond, broken, none, sky]);
  ok('statistics by the week, and by the day when the period is unknown', weeks?.[0].change === 2 && weeks[0].at === 1000 && days?.length === 1 && seen.asks.filter(ask => ask.period).map(ask => ask.period).join() === 'week,day', weeks);
  ok('a module gets a picture of the home as data, and none from outside', shot === 'data:image/jpeg;base64' && old === null && far === null, [shot, old, far]);
  ok('a picture is asked for by the login: an old key or a camera that is not there yet is no wrong password', seen.answered.sort().join() === '200,404', seen.answered);
  ok('a scene nobody used yet is not broken', scene === true, scene);
  ok('the details open only for an entity of the widget', seen.more.join() === 'light.c', seen.more);
  ok('a module that has gone mad is held back', seen.calls.filter(call => call[1] === 'switch.pump').length === 20, seen.calls.length);
  ok('a command that failed puts the widget back', seen.stuck.join() === '1,2', seen.stuck);
  ok('a widget without its file says so', seen.gone === 'Нет файла этого виджета', seen.gone);
  ok('carbon monoxide comes first, and a low battery with no number is seen', seen.alerts === 'binary_sensor.co,binary_sensor.cell', seen.alerts);
  ok('a ring is seen by a screen whose clock is ahead, and an old one is not', seen.rings.join() === 'false,true,false,false', seen.rings);
  ok('a module cannot make a call', seen.direct.join() === 'ReferenceError', seen.direct);
  ok('nor from a frame of its own', seen.nested.every(said => said === 'stopped'), seen.nested);
  ok('nothing left the browser', packets === 0, packets);
  ok('only a number is a number', JSON.stringify(seen.numbers) === '[null,null,null,21.5]', seen.numbers);
};
