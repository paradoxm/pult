const VERSION = new URL(import.meta.url).search;
const RUNTIME = fetch(new URL('runtime.js' + VERSION, import.meta.url)).then(r => r.text());

// The frames have no network, so the font goes in as data; the panel itself needs it in the document.
const FONT = Promise.all(['normal', 'italic'].map(async style => {
  const file = await fetch(new URL(`fonts/exo2${style === 'italic' ? '-Italic' : ''}.woff2${VERSION}`, import.meta.url));
  const reader = new FileReader();
  reader.readAsDataURL(await file.blob());
  await new Promise(resolve => { reader.onload = resolve; });
  return `@font-face{font-family:"Exo 2";font-style:${style};font-weight:100 900;src:url(${reader.result.replace(/^data:[^;]*/, 'data:font/woff2')})}`;
})).then(rules => rules.join('')).catch(() => '');

const WORDS = {
  en: {ai: 'AI', close: 'Close', hello: 'Tell me what to change: add a widget, move one, repaint, draw a new one.',
    events: {keep: 'Kept', revert: 'Put back', undo: 'Undone', stop: 'Stopped'}, ask: 'What should change?', keep: 'Keep', revert: 'Put back', undo: 'Undo', edit: 'Edit', done: 'Done',
    proposed: 'proposed', broken: 'This module does not work', fix: 'Ask AI to fix it', stop: 'Stop', send: 'Send',
    thinking: 'Drawing…', noAi: 'Install the AI Agent add-on to change the dashboard by talking',
    noToken: 'AI Agent is found, but has no key. Set api_token in its configuration and restart the add-on',
    left: 'Earlier', right: 'Later', narrower: 'Narrower', wider: 'Wider', lower: 'Lower', taller: 'Taller',
    remove: 'Remove', sure: 'Do it?', code: 'Code', menu: 'Menu', loading: 'Loading…', failed: 'Could not load the dashboard',
    decide: 'Keep it?'},
  ru: {ai: 'ИИ', close: 'Закрыть', hello: 'Скажите, что изменить: добавить виджет, переставить, перекрасить, нарисовать новый.',
    events: {keep: 'Оставлено', revert: 'Возвращено как было', undo: 'Отменено', stop: 'Остановлено'}, ask: 'Что изменить?', keep: 'Оставить', revert: 'Вернуть', undo: 'Отменить', edit: 'Правка', done: 'Готово',
    proposed: 'предложено', broken: 'Модуль не работает', fix: 'Попросить ИИ починить', stop: 'Стоп', send: 'Отправить',
    thinking: 'Рисую…', noAi: 'Чтобы менять дашборд словами, установите аддон AI Agent',
    noToken: 'AI Agent найден, но в нём нет ключа. Задайте api_token в его конфигурации и перезапустите аддон',
    left: 'Раньше', right: 'Позже', narrower: 'Уже', wider: 'Шире', lower: 'Ниже', taller: 'Выше',
    remove: 'Убрать', sure: 'Выполнить?', code: 'Код', menu: 'Меню', loading: 'Загрузка…', failed: 'Не удалось загрузить дашборд',
    decide: 'Оставить?'},
};

const SPARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 3c.7 5 2.500 7.300 8 8-5.500.7-7.300 3-8 8-.7-5-2.500-7.300-8-8 5.500-.7 7.300-3 8-8zM19 15c.3 2 1 2.700 3 3-2 .3-2.700 1-3 3-.3-2-1-2.700-3-3 2-.3 2.700-1 3-3z"/></svg>';

// A door must not open because a widget has a bug: these ask the person each time.
const CONFIRM = new Set(['lock', 'alarm_control_panel', 'cover', 'valve', 'lawn_mower', 'siren']);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const themeCss = theme =>
  `:root{${Object.entries(theme).map(([key, value]) => `--${key}:${value}`).join(';')}}`;

const frameHtml = (runtime, font, theme) => `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:">
<style id="theme">${themeCss(theme)}</style>
<style>${font}*{box-sizing:border-box;margin:0}html,body,#root{height:100%;overflow:hidden}
:root{color-scheme:dark;background:var(--bg)}body{background:transparent;color:var(--fg);font:500 16px/1.25 var(--font);-webkit-tap-highlight-color:transparent;user-select:none}
button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;min-width:44px;min-height:44px}
button:focus-visible{outline:2px solid var(--ai);outline-offset:-2px}svg{display:block;overflow:visible}[hidden]{display:none!important}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}</style></head>
<body><div id="root"></div><script>${runtime}</script></body></html>`;

/** One module in its frame. It sees and controls the entities it is bound to and no others. */
class Widget {
  constructor(panel, spec, source, {locked, proposed}) {
    Object.assign(this, {panel, spec, source, locked, proposed, sent: null, calls: []});
    this.node = el('div', {className: 'widget' + (proposed ? ' proposed' : '')});
    this.node.dataset.id = spec.id;
    this.frame = el('iframe', {title: spec.options?.title || spec.module});
    this.frame.setAttribute('sandbox', 'allow-scripts');
    let loads = 0;
    // The module is let in only after the first load, so a second one always means it tried to leave.
    this.frame.onload = () => {
      if (++loads > 1) this.fail('it tried to open another page');
      else this.post({type: 'module', source});
    };
    this.frame.srcdoc = frameHtml(panel.runtime, panel.font, panel.view.theme);
    this.node.append(this.frame);
    if (proposed) this.node.append(el('span', {className: 'tag', textContent: panel.w.proposed}));
  }

  bound(slot, index = 0) {
    const bound = this.spec.bind?.[slot];
    return Array.isArray(bound) ? bound[index] : index === 0 ? bound : undefined;
  }

  entity(id) {
    const state = this.panel.hass.states[id];
    if (!state) return null;
    const num = parseFloat(state.state);
    // Both carry a key to the picture, and a module has no use for it: it asks the panel instead.
    const {access_token, entity_picture, ...attr} = state.attributes;
    return {
      id, name: state.attributes.friendly_name || id, state: state.state,
      num: Number.isFinite(num) ? num : null,
      on: !['off', 'unavailable', 'unknown', 'closed', 'idle', 'standby', 'paused', 'locked'].includes(state.state),
      ok: state.state !== 'unavailable' && state.state !== 'unknown',
      unit: state.attributes.unit_of_measurement || '', attr, picture: !!entity_picture, changed: Date.parse(state.last_changed),
    };
  }

  /** Sends the state when something the module can see has changed. */
  push(force) {
    if (!this.ready || this.failed) return;
    const {hass} = this.panel;
    const ids = Object.values(this.spec.bind || {}).flat();
    const now = ids.map(id => hass.states[id]);
    if (!force && this.sent && now.every((state, i) => state === this.sent[i])) return;
    this.sent = now;
    const slots = {};
    for (const [slot, bound] of Object.entries(this.spec.bind || {})) {
      slots[slot] = Array.isArray(bound) ? bound.map(id => this.entity(id)).filter(Boolean) : this.entity(bound);
    }
    this.post({type: 'state', slots, options: this.spec.options || {}, lang: this.panel.lang});
  }

  post(message) { this.frame.contentWindow?.postMessage(message, '*'); }

  async receive(data) {
    if (data.type === 'ready') { this.ready = true; this.push(true); }
    if (data.type === 'error') this.fail(data.message);
    if (data.type === 'more') {
      const entityId = this.bound(data.slot, data.index);
      if (entityId) this.panel.dispatchEvent(new CustomEvent('hass-more-info', {bubbles: true, composed: true, detail: {entityId}}));
    }
    if (data.type === 'call') this.call(data);
    if (data.type === 'history' || data.type === 'image') {
      const value = await this[data.type](data).catch(() => (data.type === 'image' ? null : []));
      this.post({type: 'answer', ask: data.ask, value});
    }
  }

  async call({slot, service, data, index}) {
    const id = this.bound(slot, index);
    // A proposed module is only looked at until somebody keeps it.
    if (this.locked || !id || !/^[a-z_]+$/.test(service)) return;
    const now = Date.now();
    this.calls = this.calls.filter(at => now - at < 10000);
    if (this.calls.length >= 20) return;
    this.calls.push(now);
    const [domain] = id.split('.');
    const {hass, w} = this.panel;
    if (CONFIRM.has(domain)) {
      const localize = await hass.loadBackendTranslation?.('services', domain).catch(() => null);
      const does = localize?.(`component.${domain}.services.${service}.name`) || service.replaceAll('_', ' ');
      if (!confirm(`${this.entity(id)?.name}: ${does}. ${w.sure}`)) return;
    }
    // The code goes from the person to Home Assistant; the module never sees it.
    const {code_format, code_arm_required} = hass.states[id]?.attributes || {};
    if (domain === 'alarm_control_panel' && code_format && (service === 'alarm_disarm' || code_arm_required)) {
      const code = prompt(w.code);
      if (!code) return;
      data = {...data, code};
    }
    const {entity_id, device_id, area_id, floor_id, label_id, ...safe} = data || {};
    hass.callService(domain, service, safe, {entity_id: id})?.catch?.(() => this.push(true));
  }

  async image({slot, index}) {
    const path = this.panel.hass.states[this.bound(slot, index)]?.attributes.entity_picture;
    if (!path?.startsWith('/api/')) return null;
    const answer = await fetch(path, {cache: 'no-store'});
    if (!answer.ok) return null;
    const full = await createImageBitmap(await answer.blob());
    const size = Math.min(1, 1280 / full.width);
    const canvas = el('canvas', {width: full.width * size, height: full.height * size});
    canvas.getContext('2d').drawImage(full, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', .8);
  }

  async history({slot, hours, index}) {
    const id = this.bound(slot, index);
    if (!id) return [];
    const attribute = id.startsWith('climate.') && 'current_temperature';
    const span = Math.min(Math.max(+hours || 24, 1), 240);
    const answer = await this.panel.hass.callWS({
      type: 'history/history_during_period', entity_ids: [id], minimal_response: !attribute, no_attributes: !attribute,
      significant_changes_only: false, start_time: new Date(Date.now() - span * 3600e3).toISOString(),
    });
    const points = (answer[id] || [])
      .map(row => [(row.lu ?? row.lc) * 1000, attribute ? row.a?.[attribute] : parseFloat(row.s)])
      .filter(([, value]) => Number.isFinite(value));
    const step = Math.ceil(points.length / 240);
    return step > 1 ? points.filter((_, i) => i % step === 0 || i === points.length - 1) : points;
  }

  /** Only this widget goes dark; the rest and the buttons keep working. */
  fail(message) {
    if (this.failed) return;
    this.failed = message;
    const {w, data} = this.panel;
    const box = el('div', {className: 'broken'}, el('b', {textContent: w.broken}), el('small', {textContent: message}));
    if (data.ai && this.panel.hass.user?.is_admin) {
      box.append(el('button', {textContent: w.fix, onclick: () =>
        this.panel.ask(`The module "${this.spec.module}" (widget ${this.spec.id}) fails: ${message}. Fix it.`)}));
    }
    this.frame.replaceWith(box);
  }
}

class PultPanel extends HTMLElement {
  widgets = [];
  page = null;

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    this.lang = (hass.locale?.language || hass.language || 'en').startsWith('ru') ? 'ru' : 'en';
    this.w = WORDS[this.lang];
    if (first) this.start();
    for (const widget of this.widgets) widget.push();
  }

  get hass() { return this._hass; }
  set narrow(value) { this.toggleAttribute('narrow', value); }

  connectedCallback() {
    this.listener = event => this.widgets.find(widget => widget.frame.contentWindow === event.source)?.receive(event.data);
    addEventListener('message', this.listener);
    if (this._hass && !this.unsubscribe) this.subscribe();
  }

  disconnectedCallback() {
    removeEventListener('message', this.listener);
    this.unsubscribe?.then(stop => stop());
    this.unsubscribe = null;
  }

  async start() {
    const root = this.attachShadow({mode: 'open'});
    root.append(el('link', {rel: 'stylesheet', href: new URL('panel.css' + VERSION, import.meta.url).href}));
    this.themeStyle = el('style');
    this.nav = el('nav');
    this.grid = el('main');
    root.append(this.themeStyle, this.nav, this.grid, ...this.buildChat());
    this.grid.textContent = this.w.loading;
    [this.runtime, this.font] = await Promise.all([RUNTIME, FONT]);
    if (!document.getElementById('pult-font')) document.head.append(el('style', {id: 'pult-font', textContent: this.font}));
    await this.load();
    if (this.isConnected) this.subscribe();
  }

  subscribe() {
    this.unsubscribe = this.hass.connection.subscribeMessage(event => {
      if (event.type === 'changed') this.load();
      if (event.type === 'progress') { this.data.said = event.text; this.drawChat(); }
    }, {type: 'pult/subscribe'});
    this.unsubscribe.catch(() => { this.unsubscribe = null; });
  }

  async load() {
    try {
      this.data = await this.hass.callWS({type: 'pult/get'});
    } catch (error) {
      this.grid.textContent = `${this.w.failed}: ${error.message}`;
      return;
    }
    this.view = this.data.proposal || this.data.current;
    if (this.data.proposal) this.editing = false;
    this.draw();
  }

  source(files, name) { return files.modules[name] ?? this.data.builtin[name]; }

  /** Everything that is new or different in the proposal. */
  isProposed(spec) {
    if (!this.data.proposal) return false;
    const {current} = this.data;
    const before = current.layout.pages.flatMap(page => page.widgets).find(widget => widget.id === spec.id);
    return !before || !same({...before, w: 0, h: 0}, {...spec, w: 0, h: 0}) || before.w !== spec.w || before.h !== spec.h
      || this.source(current, spec.module) !== this.source(this.view, spec.module);
  }

  draw() {
    const {pages} = this.view.layout;
    if (!pages.some(page => page.id === this.page)) this.page = pages[0].id;
    // A change on another page is shown at once: otherwise it looks as if nothing happened.
    const said = this.data.proposal?.note.said;
    // Only what arrives while somebody looks: after a reload the dot on the button is enough.
    if (this.drawn && said && this.shown !== said) {
      this.reveal = true;
      const touched = page => page.widgets.some(spec => this.isProposed(spec));
      if (!touched(pages.find(page => page.id === this.page))) this.page = pages.find(touched)?.id ?? this.page;
    }
    this.shown = said;
    this.drawn = true;
    this.themeStyle.textContent = themeCss(this.view.theme).replace(':root', ':host');
    this.drawNav();
    this.drawGrid();
    this.drawChat();
    this.showProposed();
  }

  /** A new proposal is brought into view, clear of the window that covers a corner. */
  showProposed() {
    if (!this.reveal) return;
    this.reveal = false;
    this.widgets.find(widget => widget.proposed)?.node.scrollIntoView({block: 'start'});
  }

  drawNav() {
    const admin = this.hass.user?.is_admin;
    this.nav.replaceChildren(
      el('button', {className: 'menu', textContent: '≡', ariaLabel: this.w.menu,
        onclick: () => this.dispatchEvent(new CustomEvent('hass-toggle-menu', {bubbles: true, composed: true}))}),
      ...this.view.layout.pages.map(page => el('button', {
        className: page.id === this.page ? 'on' : '', textContent: page.title, ariaCurrent: page.id === this.page ? 'page' : null,
        onclick: () => { this.page = page.id; this.selected = null; this.draw(); },
      })),
      el('span', {className: 'gap'}),
      ...(admin && this.data.versions && !this.data.proposal
        ? [el('button', {textContent: this.w.undo, onclick: () => this.decide('undo')})] : []),
      ...(admin && !this.data.proposal && !this.data.busy ? [el('button', {textContent: this.editing ? this.w.done : this.w.edit,
        onclick: () => { this.editing = !this.editing; this.selected = null; this.draw(); }})] : []),
    );
  }

  drawGrid() {
    const page = this.view.layout.pages.find(item => item.id === this.page);
    const css = themeCss(this.view.theme);
    const old = new Map(this.widgets.map(widget => [widget.spec.id, widget]));
    this.widgets = page.widgets.map(spec => {
      const source = this.source(this.view, spec.module);
      const proposed = this.isProposed(spec);
      const was = old.get(spec.id);
      // Redrawing a frame blinks, so one that is still right is kept and only told the news.
      if (was && !was.failed && was.source === source && was.proposed === proposed
        && was.locked === !!this.data.proposal && was.spec.module === spec.module && was.node.isConnected) {
        was.spec = spec;
        was.post({type: 'theme', css});
        was.push(true);
        return was;
      }
      return new Widget(this, spec, source, {locked: !!this.data.proposal, proposed});
    });
    this.grid.classList.toggle('editing', !!this.editing);
    // Moving a frame in the document reloads it, so order is told by CSS and nodes stay put.
    const nodes = new Set(this.widgets.map(widget => widget.node));
    for (const child of [...this.grid.childNodes]) if (!nodes.has(child)) child.remove();
    this.widgets.forEach((widget, order) => {
      const {node, spec} = widget;
      node.style.cssText = `--w:${spec.w};--h:${spec.h};--p:${spec.w <= 3 ? 2 : 4};order:${order}`;
      node.classList.toggle('selected', this.selected === spec.id);
      node.querySelector('.cover')?.remove();
      if (this.editing) node.append(this.cover(spec, order, page.widgets));
      if (!node.isConnected) this.grid.append(node);
    });
  }

  cover(spec, index, list) {
    const {w} = this;
    const cover = el('div', {className: 'cover'});
    if (this.selected !== spec.id) {
      cover.append(el('button', {className: 'pick', ariaLabel: spec.options?.title || spec.module,
        onclick: () => { this.selected = spec.id; this.drawGrid(); }}));
      return cover;
    }
    const act = (sign, label, change, off) => el('button', {textContent: sign, title: label, ariaLabel: label, disabled: off,
      onclick: () => { change(); this.save(); }});
    const move = by => () => { list.splice(index, 1); list.splice(index + by, 0, spec); };
    cover.append(
      act('←', w.left, move(-1), index === 0), act('→', w.right, move(1), index === list.length - 1),
      act('−', w.narrower, () => spec.w--, spec.w <= 1), act('+', w.wider, () => spec.w++, spec.w >= 12),
      act('▴', w.lower, () => spec.h--, spec.h <= 1), act('▾', w.taller, () => spec.h++, spec.h >= 12),
      act('✕', w.remove, () => list.splice(index, 1)));
    return cover;
  }

  /** The button in the corner and the conversation it opens. Built once, so that a draft is never lost. */
  buildChat() {
    const {w} = this;
    this.spark = el('button', {className: 'spark', innerHTML: SPARK, onclick: () => this.openChat(!this.chatOpen)});
    this.log = el('div', {className: 'log', role: 'log', tabIndex: 0});
    this.choice = el('div', {className: 'choice'},
      el('button', {className: 'keep', textContent: w.keep, onclick: () => this.decide('keep')}),
      el('button', {textContent: w.revert, onclick: () => this.decide('revert')}));
    this.input = el('input', {placeholder: w.ask, ariaLabel: w.ask, maxLength: 4000, enterKeyHint: 'send'});
    this.go = el('button', {textContent: '➤', ariaLabel: w.send});
    this.form = el('form', {onsubmit: event => {
      event.preventDefault();
      const text = this.input.value.trim();
      if (!text || this.data.busy) return;
      this.input.value = '';
      this.ask(text);
    }}, this.input, this.go);
    this.chat = el('section', {role: 'dialog', ariaLabel: w.ai, hidden: true, onkeydown: event => {
      if (event.key === 'Escape') { this.openChat(false); this.spark.focus(); }
    }}, el('header', {}, el('b', {textContent: w.ai}),
      el('button', {textContent: '✕', ariaLabel: w.close, onclick: () => { this.openChat(false); this.spark.focus(); }})),
    this.log, this.choice, this.form);
    return [this.chat, this.spark];
  }

  openChat(open) {
    this.chatOpen = open;
    this.drawChat();
    if (open) {
      this.log.scrollTop = this.log.scrollHeight;
      // On a phone the keyboard would cover the proposal somebody came to look at.
      if (!this.data.proposal) this.input.focus();
    }
  }

  drawChat() {
    const {data, w} = this;
    const admin = !!this.hass.user?.is_admin;
    const waiting = !!data.proposal && !data.busy;
    this.spark.hidden = !admin;
    this.chat.hidden = !admin || !this.chatOpen;
    this.spark.classList.toggle('busy', !!data.busy);
    this.spark.classList.toggle('waiting', waiting);
    this.spark.ariaLabel = waiting ? `${w.ai}. ${w.decide}` : w.ai;
    this.spark.ariaExpanded = String(!!this.chatOpen);
    const line = (who, text) => el('p', {className: who, textContent: text});
    const {note} = data.proposal || {};
    // After a restart the conversation is gone, and the proposal still remembers its own part.
    const talk = data.talk.length || !note ? data.talk
      : [...note.asked.map(text => ({who: 'user', text})), {who: 'ai', text: note.said}];
    const lines = talk.map(({who, text}) => line(who, who === 'event' ? w.events[text] : text));
    if (!data.ai) lines.push(line('ai', data.token_missing ? w.noToken : w.noAi));
    else if (!lines.length) lines.push(line('ai', w.hello));
    if (data.busy) {
      lines.push(line('ai now', data.said || w.thinking),
        el('button', {className: 'stop', textContent: w.stop, onclick: () => this.send({type: 'pult/stop'})}));
    }
    if (this.failure) lines.push(line('error', this.failure));
    this.log.replaceChildren(...lines);
    this.log.scrollTop = this.log.scrollHeight;
    this.choice.hidden = !waiting;
    this.form.hidden = !data.ai;
    this.go.disabled = !!data.busy;
  }

  async send(message) {
    this.failure = '';
    try {
      await this.hass.callWS(message);
    } catch (error) {
      this.failure = error.message;
      this.openChat(true);
    }
  }

  ask(text) { this.openChat(true); return this.send({type: 'pult/ask', text, page: this.page}); }
  decide(what) { return this.send({type: 'pult/decide', what}); }
  save() { this.drawGrid(); return this.send({type: 'pult/save', layout: this.view.layout}); }
}

customElements.define('pult-panel', PultPanel);
