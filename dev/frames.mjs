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
    window.prompt = () => { codes.push('asked'); return '1234'; };
    window.confirm = text => { if (text.startsWith('Lock')) return true; asked.push(text); return false; };
    hass.callWS = async message => (message.type === 'config/entity_registry/get' ? {options: message.entity_id === 'lock.known' ? {lock: {default_code: '1'}} : {}} : message.type === 'call_service' ? {response: {[message.target.entity_id]: {forecast: [1]}}} : {'light.a': [{lu: 1, s: 'on'}]});
    add('weather.home', 'sunny');
    const all = make({l: ['light.gone', 'light.a', 'light.c'], b: 'cover.blind', g: 'cover.gate', w: 'weather.home'}, run(`api.call('l', 'turn_off', {}, 'all'); api.call('b', 'open_cover'); api.call('g', 'open_cover');
      Promise.all([api.ask('w', 'get_forecasts', {type: 'daily'}), api.ask('l', 'turn_on', {}, 1), api.states('l', 24, 1)]).then(answers => say(JSON.stringify(answers)));`));
    make({a: 'lock.a', b: 'lock.known'}, run(`api.call('a', 'unlock'); setTimeout(() => api.call('b', 'unlock'), 300);`));
    add('binary_sensor.co', 'on', {device_class: 'carbon_monoxide'}); add('binary_sensor.cell', 'on', {device_class: 'battery'}); add('sensor.cell', '80', {device_class: 'battery'});
    const alerts = make({watch: ['sensor.cell', 'binary_sensor.cell', 'binary_sensor.co']}, data.builtin.alerts.replace('const room =', "parent.postMessage({type: 'said', text: found.map(item => item.id).join()}, '*'); const room ="));
    // A screen whose clock is 40 seconds ahead of the server.
    const bell = {hass: {states: {}}, held: new Map(), skew: 40e3}, now = Date.now();
    const rings = [now - 3600e3, now - 41e3, null, now - 1800e3].map(at => {
      bell.hass.states['event.bell'] = {state: at ? new Date(at).toISOString() : 'unavailable'};
      return panel.holds.call(bell, 'k', {entity: 'event.bell'});
    });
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
    await new Promise(done => setTimeout(done, 4000));
    window.confirm = confirm;
    window.prompt = prompt;
    const result = {
      all: all.said, asked, codes, rings, alerts: alerts.said[0],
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
  ok('a blind moves at once, a gate asks', seen.calls.some(call => call[1] === 'cover.blind') && !seen.calls.some(call => call[1] === 'cover.gate') && seen.asked.length === 1, seen.asked);
  ok('a module gets a forecast and states, and no more', seen.all.join() === '[{"forecast":[1]},null,[[1000,"on"]]]', seen.all);
  ok('up and down on a plain lamp are on and off', seen.calls.filter(call => call[1] === 'light.plain').map(call => call[0]).join() === 'turn_on,turn_off', seen);
  ok('a lock asks for its code unless Home Assistant has one', seen.codes.join() === 'asked,lock.a 1234,lock.known undefined', seen.codes);
  ok('carbon monoxide comes first, and a low battery with no number is seen', seen.alerts === 'binary_sensor.co,binary_sensor.cell', seen.alerts);
  ok('a ring is seen by a screen whose clock is ahead, and an old one is not', seen.rings.join() === 'false,true,false,false', seen.rings);
  ok('a module cannot make a call', seen.direct.join() === 'ReferenceError', seen.direct);
  ok('nor from a frame of its own', seen.nested.every(said => said === 'stopped'), seen.nested);
  ok('nothing left the browser', packets === 0, packets);
  ok('only a number is a number', JSON.stringify(seen.numbers) === '[null,null,null,21.5]', seen.numbers);
};
