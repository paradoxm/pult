// Runs inside the sandboxed frame of one module. Everything outside is reached by messages.
const pult = (() => {
  let update, latest, setupDone = false, spec;
  let asked = 0;
  const waiting = new Map();
  const send = message => parent.postMessage(message, '*');
  const fail = error => send({type: 'error', message: String(error?.message || error).slice(0, 300)});
  addEventListener('error', event => fail(event.error || event.message));
  addEventListener('unhandledrejection', event => fail(event.reason));

  const api = {
    call: (slot, service, data = {}, index = 0) => send({type: 'call', slot, service, data, index}),
    more: (slot, index = 0) => send({type: 'more', slot, index}),
    history: (slot, hours = 24, index = 0) => new Promise(resolve => {
      waiting.set(++asked, resolve);
      send({type: 'history', slot, hours, index, ask: asked});
    }),
  };

  const draw = () => {
    if (!spec || !latest) return;
    const {lang} = latest;
    const ctx = {
      ...latest.slots, options: latest.options, lang,
      width: innerWidth, height: innerHeight,
      t: (en, ru) => (lang === 'ru' && ru !== undefined ? ru : en),
      fmt: (number, digits = 1) => number === null || number === undefined || Number.isNaN(+number)
        ? '–' : (+number).toLocaleString(lang, {maximumFractionDigits: digits}),
    };
    for (const [slot, rule] of Object.entries(spec.slots || {})) ctx[slot] ??= rule.many ? [] : null;
    try {
      if (!setupDone) {
        setupDone = true;
        update = spec.setup(document.getElementById('root'), api);
      }
      update?.(ctx);
      send({type: 'drawn'});
    } catch (error) { fail(error); }
  };

  addEventListener('message', ({source, data}) => {
    if (source !== parent) return;
    if (data.type === 'state') { latest = data; draw(); }
    if (data.type === 'theme') document.getElementById('theme').textContent = data.css;
    if (data.type === 'history') { waiting.get(data.ask)?.(data.points); waiting.delete(data.ask); }
  });
  addEventListener('resize', draw);

  return {
    module(definition) {
      spec = definition;
      const style = document.createElement('style');
      style.textContent = definition.css || '';
      document.head.append(style);
      send({type: 'ready', title: definition.title, slots: definition.slots || {}});
    },
  };
})();
