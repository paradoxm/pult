// What a module can and cannot do from its frame: node shot.mjs out.png 1200 800 frames.mjs
import dgram from 'node:dgram';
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
    const hass = {states, callService: async (domain, service, data, target) => { if (domain === 'lock') codes.push(`${target.entity_id} ${data.code}`); calls.push([service, String(target.entity_id)]); }};
    const {runtime, font, view, w, data} = panel;
    const stand = {hass, runtime, font, view, w, data, lang: 'ru'};
    const frames = [];
    const make = (bind, source) => {
      const widget = new Widget(stand, {id: 'x', module: 'x', bind}, source, {proposed: false, clear: false});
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
    const codes = [], prompt = window.prompt;
    const typed = ['1234', '1234', '', '4321'];
    window.prompt = () => { codes.push('asked'); return typed.shift(); };
    window.confirm = text => { if (text.startsWith('Lock')) return true; asked.push(text); return false; };
    hass.callWS = async message => (message.type === 'pult/risky' ? Promise.reject({code: 3}) : message.type === 'config/entity_registry/get' ? message.entity_id === 'lock.odd' ? Promise.reject({code: 'not_found'}) : {options: message.entity_id === 'lock.known' ? {lock: {default_code: '1'}} : {}} : message.type === 'call_service' ? message.target.entity_id === 'weather.mute' ? {response: {}} : message.target.entity_id === 'weather.off' ? Promise.reject({code: 'home_assistant_error'}) : {response: {[message.target.entity_id]: {forecast: [1]}}} : {'light.a': [{lu: 1, s: 'on'}]});
    // The names of the services do not always come, and the question is asked all the same.
    hass.loadBackendTranslation = () => Promise.reject({code: 3});
    add('weather.mute', 'sunny');
    add('weather.home', 'sunny'); add('script.unknown', 'off');
    const all = make({l: ['light.gone', 'light.a', 'light.c'], b: 'cover.blind', g: 'cover.gate', w: 'weather.home', m: 'weather.mute', s: 'script.unknown'}, run(`api.call('s', 'turn_on'); api.call('l', 'turn_off', {}, 'all'); api.call('b', 'open_cover'); api.call('g', 'open_cover');
      Promise.all([api.ask('w', 'get_forecasts', {type: 'daily'}), api.ask('l', 'turn_on', {}, 1), api.states('l', 24, 1), api.ask('m', 'get_forecasts', {type: 'daily'})]).then(answers => say(JSON.stringify(answers)));`));
    add('lock.odd', 'locked', {code_format: '^\\d{4}$', friendly_name: 'Lock C'});
    const heard = count => new Promise(done => { const timer = setInterval(() => { if (codes.length >= count) { clearInterval(timer); done(); } }, 20); setTimeout(done, 8000); });
    make({a: 'lock.a'}, run(`api.call('a', 'unlock');`));
    await heard(2);
    make({b: 'lock.known'}, run(`api.call('b', 'unlock');`));
    await heard(3);
    make({c: 'lock.odd'}, run(`api.call('c', 'unlock');`));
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
    states[picture.entity_id] = picture;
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
    hass.loadBackendTranslation = async () => key => (key.endsWith('alarm_disarm.name') ? 'Снять с охраны' : '');
    const sure = [];
    add('weather.off', 'unavailable');
    const confirmed = window.confirm;
    window.confirm = text => { if (text.startsWith('Lock alarm')) sure.push(text); return confirmed(text); };
    make({h: 'alarm_control_panel.home'}, run(`for (const what of ['alarm_disarm', 'alarm_disarm', 'alarm_arm_home']) api.call('h', what);`));
    await heard(9);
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
      all: all.said, asked, codes, rings, alerts: alerts.said[0], doors, warm, looks: JSON.parse(looks.said[0] || '[]'), asks, more, stuck: stuck.said, sure, gone: gone.failed,
      calls, direct: direct.said, nested: nested.map(widget => widget.said.join()), lamp: lamp.failed,
      numbers: ['when', 'ip', 'empty', 'number'].map(id => lamp.entity(`sensor.${id}`).num),
    };
    for (const [widget, listener] of frames) { removeEventListener('message', listener); widget.node.remove(); }
    return result;
  });
  server.close();
  const back = await panel.evaluate(async panel => {
    const place = panel.parentNode;
    panel.remove();
    await panel.hass.callService('light', 'turn_off', {}, {entity_id: 'all'});
    place.append(panel);
    await new Promise(done => setTimeout(done, 3000));
    const {ready} = panel.hass.connection.eventListeners ? {ready: panel.hass.connection.eventListeners.get('ready') || []} : {ready: []};
    return {count: panel.widgets.length, failed: panel.widgets.filter(widget => widget.failed).length, listeners: ready.filter(listener => listener === panel.again).length};
  });
  ok('a page taken out and put back works', back.count > 5 && back.failed === 0, back);
  ok('and listens once', back.listeners === 1, back);
  ok('a command goes to the entity that was touched', seen.calls.some(call => call.join() === 'toggle,light.a') && !seen.calls.some(call => call[1] === 'light.gone'), seen.calls);
  ok('one command goes to the whole list', seen.calls.some(call => call.join() === 'turn_off,light.a,light.c'), seen.calls);
  ok('a blind moves at once, a gate asks', seen.calls.some(call => call[1] === 'cover.blind') && !seen.calls.some(call => call[1] === 'cover.gate') && seen.asked.length === 2 && seen.asked.includes('cover.gate: open cover. Выполнить?'), seen.asked);
  ok('a script nobody can vouch for asks too', seen.asked.some(text => text.startsWith('script.unknown')) && !seen.calls.some(call => call[1] === 'script.unknown'), seen.asked);
  ok('a module gets a forecast and states, and no more', seen.all.join() === '[{"forecast":[1]},null,[[1000,"on"]],null]', seen.all);
  ok('up and down on a plain lamp are on and off', seen.calls.filter(call => call[1] === 'light.plain').map(call => call[0]).join() === 'turn_on,turn_off', seen);
  ok('a lock asks for its code unless Home Assistant has one', seen.codes.slice(0, 5).join() === 'asked,lock.a 1234,lock.known undefined,asked,lock.odd 1234', seen.codes);
  ok('an alarm is not touched without the code, and arming asks for none', seen.codes.slice(5).sort().join() === 'alarm_arm_home undefined,alarm_disarm 4321,asked,asked', seen.codes);
  ok('and the question names the action', seen.sure[0] === 'Lock alarm: Снять с охраны. Выполнить?' && seen.sure.at(-1) === 'Lock alarm: alarm arm home. Выполнить?', seen.sure);
  ok('a sensor that is lost for a moment changes nothing on the screen', seen.doors.join() === 'true,true,true,true,false,true,true,false', seen.doors);
  ok('a condition on a number', seen.warm.join() === 'false,true,false,true,false,false', seen.warm);
  const [heat, power, beyond, broken, weeks, days, none, shot, old, far, sky, scene] = seen.looks;
  ok('the graph of a thermostat is its temperature', JSON.stringify(heat) === '[[1000,20.5],[3000,21]]', heat);
  ok('a long graph is thinned out and keeps the last point', power?.length < 250 && power.at(-1).join() === '1000000,7' && power.every(point => typeof point[1] === 'number'), power?.length);
  ok('no more than ten days are asked for', seen.asks.some(ask => ask.entity_ids?.[0] === 'sensor.power' && Math.abs(Date.now() - Date.parse(ask.start_time) - 240 * 3600e3) < 60e3));
  ok('what cannot be answered is empty', [beyond, broken, none].every(answer => answer?.length === 0) && sky === null, [beyond, broken, none, sky]);
  ok('statistics by the week, and by the day when the period is unknown', weeks?.[0].change === 2 && weeks[0].at === 1000 && days?.length === 1 && seen.asks.filter(ask => ask.period).map(ask => ask.period).join() === 'week,day', weeks);
  ok('a module gets a picture of the home as data, and none from outside', shot === 'data:image/jpeg;base64' && old === null && far === null, [shot, old, far]);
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
