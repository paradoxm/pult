// Runs inside the sandboxed frame of one module. Everything outside is reached by messages.
const pult = (() => {
  // The policy of the frame stops requests but not calls, and a call reaches any address.
  for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'XSLTProcessor', 'customElements']) delete window[name];
  // Nor may a module open a frame of its own, where all that would be back. It shares this page and
  // can replace any method, so the ones used here are taken before it comes.
  const {call} = Function.prototype, {apply} = Reflect;
  const has = call.bind(String.prototype.includes), low = call.bind(String.prototype.toLowerCase);
  const html = (text, type, sink) => {
    if (has(low(text), 'srcdoc') || has(low(sink), 'srcdoc') || has(text, '<!ENTITY') || has(low(text), '<link') || has(low(text), ':link')) throw new Error('a module cannot open a frame or a link');
    return text;
  };
  window.trustedTypes?.createPolicy('default', {createHTML: html, createScript: text => text});
  // A browser fetches a page ahead for a link element, and no policy stops it.
  const guard = (owner, name, at) => {
    const real = owner[name];
    const value = function (...args) {
      args[at] = `${args[at]}`;
      if (has(low(args[at]), 'link')) throw new Error('a module cannot make a link element');
      return apply(real, this, args);
    };
    Object.defineProperty(owner, name, {value, writable: false, configurable: false});
  };
  guard(Document.prototype, 'createElement', 0);
  guard(Document.prototype, 'createElementNS', 1);
  guard(DOMImplementation.prototype, 'createDocument', 1);
  // These make elements past the policy above.
  for (const owner of [Document, Document.prototype, Element.prototype, ShadowRoot.prototype]) {
    for (const name of Object.getOwnPropertyNames(owner)) {
      if (/^write|html/i.test(name) && !['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'getHTML'].includes(name)) delete owner[name];
    }
  }
  let update, latest, setupDone = false, spec;
  let asked = 0;
  const waiting = new Map();
  const send = message => parent.postMessage(message, '*');
  let down = 0, touched = 0;
  const fail = error => send({type: 'error', message: String(error?.message || error).slice(0, 300)});
  addEventListener('error', event => fail(event.error || event.message));
  addEventListener('unhandledrejection', event => fail(event.reason));

  const question = (type, more) => new Promise(resolve => {
    waiting.set(++asked, resolve);
    send({type, ...more, ask: asked});
  });

  const api = {
    call: (slot, service, data = {}, index = 0) => send({type: 'call', slot, service, data, index, touched: Date.now() - touched < 1000 || Date.now() - down < 10000}),
    more: (slot, index = 0) => send({type: 'more', slot, index}),
    // A touch in any frame wakes the panel, so whether it was in this one is only known here.
    open: id => { if (navigator.userActivation?.isActive !== false) send({type: 'open', id}); },
    close: () => send({type: 'close'}),
    history: (slot, hours = 24, index = 0) => question('history', {slot, hours, index}),
    states: (slot, hours = 24, index = 0) => question('history', {slot, hours, index, text: true}),
    statistics: (slot, days = 30, period = 'day', index = 0) => question('statistics', {slot, days, period, index}),
    ask: (slot, what, data = {}, index = 0) => question('ask', {slot, what, data, index}),
    image: (slot, index = 0) => question('image', {slot, index}),
  };

  // The largest size at which the text of a node fits its width, from max down to min.
  api.fit = (node, max, min = 16) => {
    node.style.fontSize = `${max}px`;
    // Dots at the end would be measured in place of the text they hide.
    node.style.textOverflow = 'clip';
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect().width, room = node.clientWidth - 3;
    if (text > room) node.style.fontSize = `${Math.max(min, Math.floor(max * room / text))}px`;
    node.style.textOverflow = '';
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

  // How much of the drawing is cut off at the bottom, told when it changes.
  let over = 0, later;
  const measure = () => {
    clearTimeout(later);
    later = setTimeout(() => {
      const {scrollHeight, clientHeight} = document.getElementById('root');
      const cut = scrollHeight - clientHeight;
      if (!clientHeight || cut === over) return;
      over = cut;
      send({type: 'over', px: over});
    }, 400);
  };

  addEventListener('message', ({source, data}) => {
    if (source !== parent) return;
    if (data.type === 'state') { latest = data; draw(); }
    if (data.type === 'module') {
      const script = document.createElement('script');
      script.textContent = data.source;
      document.body.append(script);
    }
    if (data.type === 'theme') document.getElementById('theme').textContent = data.css;
    if (data.type === 'answer') { waiting.get(data.ask)?.(data.value); waiting.delete(data.ask); }
  });
  addEventListener('resize', draw);
  addEventListener('click', () => send({type: 'click'}), true);
  for (const kind of ['pointerdown', 'pointerup', 'pointercancel', 'keydown', 'click', 'change']) {
    addEventListener(kind, event => {
      if (!event.isTrusted) return;
      down = kind === 'pointerdown' ? Date.now() : 0;
      // A finger that scrolls the page has touched nothing here.
      touched = kind === 'pointercancel' ? 0 : Date.now();
    }, true);
  }
  // Keys pressed in a frame never reach the panel by themselves.
  addEventListener('keydown', event => { if (event.key === 'Escape') send({type: 'close'}); });

  return {
    module(definition) {
      spec = definition;
      const style = document.createElement('style');
      style.textContent = definition.css || '';
      document.head.append(style);
      new MutationObserver(measure).observe(document.getElementById('root'), {subtree: true, childList: true, characterData: true, attributes: true});
      addEventListener('resize', measure);
      // Sizes are measured from the text, so the first drawing waits for the font.
      const font = getComputedStyle(document.body).fontFamily;
      const faces = ['', 'italic '].map(slant => document.fonts.load(`${slant}16px ${font}`, 'aя'));
      Promise.allSettled(faces).then(() => send({type: 'ready'}));
    },
  };
})();
