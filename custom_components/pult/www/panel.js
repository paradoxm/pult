const VERSION = new URL(import.meta.url).search;
const RUNTIME = fetch(new URL('runtime.js' + VERSION, import.meta.url)).then(r => (r.ok ? r.text() : Promise.reject(r.status)));

const DESCRIBE = import(new URL('describe.js' + VERSION, import.meta.url).href);

// The frames have no network, so the font goes in as data; the panel itself needs it in the document.
const FONT = Promise.all(['normal', 'italic'].map(async style => {
  const file = await fetch(new URL(`fonts/exo2${style === 'italic' ? '-Italic' : ''}.woff2${VERSION}`, import.meta.url));
  const reader = new FileReader();
  reader.readAsDataURL(await file.blob());
  await new Promise(resolve => { reader.onload = resolve; });
  return `@font-face{font-family:"Exo 2";font-style:${style};font-weight:100 900;src:url(${reader.result.replace(/^data:[^;]*/, 'data:font/woff2')})}`;
})).then(rules => rules.join('')).catch(() => '');

const WORDS = {
  en: {ai: 'AI agent', close: 'Close', hello: 'Tell me what to change: add a widget, move one, repaint, draw a new one.',
    events: {keep: 'Kept', revert: 'Put back', undo: 'Undone', stop: 'Stopped'}, ask: 'What should change?', keep: 'Keep', revert: 'Put back', undo: 'Undo', edit: 'Edit', done: 'Done',
    proposed: 'proposed', broken: 'This module does not work', fix: 'Ask AI to fix it', stop: 'Stop', send: 'Send', attach: 'Attach a picture', dropShot: 'Remove the picture', shots: count => (count > 1 ? `Pictures: ${count}` : 'Picture'), badShot: 'This file is not a picture that can be read', manyShots: 'Up to 3 pictures at once',
    thinking: 'Drawing…',
    noToken: 'AI Agent is found, but has no key. Update it to 1.7.0 or newer and restart it: it makes the key by itself',
    paused: time => `The limit of the AI plan is almost used up. The work goes on by itself${time ? ` after ${time}` : ' later'}`,
    mend: (name, id, error) => `The module “${name}” (widget ${id}) does not work: ${error}. Fix it.`,
    gone: 'The file of this widget is missing', fled: 'It tried to open another page', nowhere: id => `There is no page or window “${id}”`,
    lost: 'No connection to Home Assistant', reload: 'Reload the page', former: 'Put back the version before',
    home: {when: 'When', cond: 'If', does: 'Does', vars: 'With', asleep: 'It is turned off in Home Assistant and stays off when you keep it', holds: {true: 'now yes', false: 'now no'}, run: '▶ Do it now', listen: 'Try it', quiet: 'Trying: turn off', touch: 'Touch a button of the widget: it works for real', silent: who => `The command is sent, no answer: ${who}`,
      sent: 'Sent, no way to check', asked: 'Sent, waiting for the device', already: 'It was so already, no way to check', ok: 'Confirmed by the device', skipped: 'Not done', going: 'at work', held: 'Did not go on: a condition is false', gone: 'Will be removed', changed: 'was', fresh: 'new', whole: 'Done', part: 'Not all of it', stopped: 'Stopped', halted: 'Ended early', waits: 'Trying: make it happen, or press “Do it now”', off: 'The old one is off while you try', sec: 's'},
    errors: {
      absent: 'AI Agent is not connected. Install the add-on, or enter its address in the settings of the Pult integration',
      offline: 'AI Agent does not answer. Check that the add-on is running, then ask again',
      token: 'AI Agent did not accept the key. Restart AI Agent; if you typed the key by hand, check it in the settings of the Pult integration',
      limits: (text, time) => `The limit of the AI plan is used up. Try again ${time ? `after ${time}` : 'later'}`,
      not_signed_in: 'AI Agent is not signed in to the AI. Open AI Agent, then its terminal, and sign in',
      not_installed: 'The chosen agent is not installed in AI Agent yet. Open AI Agent and update it there',
      restarted: 'AI Agent restarted in the middle of the work. Ask again',
      timeout: 'The AI did not finish in half an hour. Try a smaller request',
      refused: 'The AI made a change that cannot be shown, so the dashboard is as it was. Try to say it in other words',
      failed: text => `The AI could not finish: ${text}`,
      internal: 'It did not work. The details are in the Home Assistant log',
      unsaved: 'Could not save. Check that Home Assistant has free disk space; the details are in its log',
      unreadable: 'The files in config/pult may be damaged. Put back the version before, or restore this folder from a backup',
      nothing: 'There is no earlier version', gone: 'This is not proposed any more',
      running: 'A script of this proposal is still at work. Wait for its end or press Stop, then keep it', newer: 'You changed this automation after the AI had read it. Put the proposal back and ask again',
      home: text => `The automations are not saved: ${text}`, starting: 'Home Assistant is still starting, and automations hear nothing before that. Try in a minute', untried: text => `It could not be tried: ${text}`,
      invalid: text => `Such a dashboard cannot be saved: ${text}`,
      busy: 'The AI is changing the dashboard. Go on when it is done',
      decide: 'First decide whether to keep the proposed change',
      stale: 'The dashboard was changed on another screen. Here is what is there now, try again',
      off: 'Pult is not running. Wait a minute; if that does not help, turn it on in Settings → Devices & services',
    },
    up: 'Up', down: 'Down', toLeft: 'Left', toRight: 'Right', left: 'Earlier', right: 'Later', narrower: 'Narrower', wider: 'Wider', lower: 'Lower', taller: 'Taller',
    remove: 'Remove', sure: 'Do it?', sureUndo: 'Undo the last change? It cannot be brought back', stayed: names => `Left as it is, because you have changed it: ${names}`, code: 'Code', menu: 'Menu', loading: 'Loading…', failed: 'Could not load the dashboard',
    decide: 'Keep it?', tight: (name, over) => `“${name}” does not fit: ${over} px are cut off at the bottom`, queued: 'Will be done next', unsent: 'Not sent: no connection to Home Assistant'},
  ru: {ai: 'Агент ИИ', close: 'Закрыть', hello: 'Скажите, что изменить: добавить виджет, переставить, перекрасить, нарисовать новый.',
    events: {keep: 'Оставлено', revert: 'Возвращено как было', undo: 'Отменено', stop: 'Остановлено'}, ask: 'Что изменить?', keep: 'Оставить', revert: 'Вернуть', undo: 'Отменить', edit: 'Правка', done: 'Готово',
    proposed: 'предложено', broken: 'Модуль не работает', fix: 'Попросить ИИ починить', stop: 'Стоп', send: 'Отправить', attach: 'Прикрепить картинку', dropShot: 'Убрать картинку', shots: count => (count > 1 ? `Картинок: ${count}` : 'Картинка'), badShot: 'Этот файл не открывается как картинка', manyShots: 'За раз можно не больше трёх картинок',
    thinking: 'Рисую…',
    noToken: 'AI Agent найден, но в нём нет ключа. Обновите его до версии 1.7.0 или новее и перезапустите: ключ он создаст сам',
    paused: time => `Лимит подписки на ИИ почти исчерпан. Работа продолжится сама${time ? ` после ${time}` : ' позже'}`,
    mend: (name, id, error) => `Модуль «${name}» (виджет ${id}) не работает: ${error}. Почини его.`,
    gone: 'Нет файла этого виджета', fled: 'Он пытался открыть другую страницу', nowhere: id => `Нет страницы или окна «${id}»`,
    lost: 'Нет связи с Home Assistant', reload: 'Обновите страницу', former: 'Вернуть прежнюю версию',
    home: {when: 'Когда', cond: 'Если', does: 'Сделает', vars: 'Где', asleep: 'Сейчас выключена в Home Assistant и останется выключенной, если оставить', holds: {true: 'сейчас да', false: 'сейчас нет'}, run: '▶ Выполнить сейчас', listen: 'Попробовать', quiet: 'Пробуем: выключить', touch: 'Нажмите кнопку на виджете: всё сработает по-настоящему', silent: who => `Команда отправлена, ответа нет: ${who}`,
      sent: 'Отправлено, проверить нельзя', asked: 'Отправлено, ждём ответа устройства', already: 'Уже было так, проверить нельзя', ok: 'Устройство подтвердило', skipped: 'Не выполнено', going: 'выполняется', held: 'Дальше не пошла: условие не выполнено', gone: 'Будет удалена', changed: 'была', fresh: 'новое', whole: 'Выполнено', part: 'Выполнено не всё', stopped: 'Остановлено', halted: 'Закончено раньше', waits: 'Пробуем: вызовите событие или нажмите «Выполнить сейчас»', off: 'Пока пробуете, старая выключена', sec: 'с'},
    errors: {
      absent: 'AI Agent не подключён. Установите аддон или укажите его адрес в настройках интеграции «Пульт»',
      offline: 'AI Agent не отвечает. Проверьте, что аддон запущен, и повторите просьбу',
      token: 'AI Agent не принял ключ. Перезапустите AI Agent; если вводили ключ вручную, проверьте его в настройках интеграции «Пульт»',
      limits: (text, time) => `Лимит подписки на ИИ исчерпан. Попробуйте ${time ? `после ${time}` : 'позже'}`,
      not_signed_in: 'В AI Agent не выполнен вход в ИИ. Откройте AI Agent, затем терминал, и войдите',
      not_installed: 'Выбранный агент ещё не установлен в AI Agent. Откройте AI Agent и обновите агента там',
      restarted: 'AI Agent перезапустился во время работы. Повторите просьбу',
      timeout: 'ИИ не справился за полчаса. Попросите о чём-нибудь поменьше',
      refused: 'ИИ предложил изменение, которое нельзя показать, поэтому дашборд остался прежним. Попробуйте сказать иначе',
      failed: text => `ИИ не смог закончить: ${text}`,
      internal: 'Не получилось. Подробности в журнале Home Assistant',
      unsaved: 'Не удалось сохранить. Проверьте, есть ли место на диске Home Assistant; подробности в его журнале',
      unreadable: 'Возможно, повреждены файлы в папке config/pult. Верните прежнюю версию или восстановите эту папку из резервной копии',
      nothing: 'Прежних версий нет', gone: 'Это уже не предложено',
      running: 'Скрипт из этого предложения ещё работает. Дождитесь конца или нажмите «Стоп», потом оставьте', newer: 'Вы изменили эту автоматизацию после того, как ИИ её прочитал. Нажмите «Вернуть» и попросите ещё раз',
      home: text => `Автоматизации не сохранены: ${text}`, starting: 'Home Assistant ещё запускается, до этого автоматизации не слышат событий. Попробуйте через минуту', untried: text => `Попробовать не удалось: ${text}`,
      invalid: text => `Такой дашборд нельзя сохранить: ${text}`,
      busy: 'ИИ сейчас меняет дашборд. Продолжите, когда он закончит',
      decide: 'Сначала решите, оставить ли предложенное изменение',
      stale: 'Дашборд изменили на другом экране. Теперь показан свежий, попробуйте ещё раз',
      off: 'Пульт не запущен. Подождите минуту; если не поможет, включите его в разделе «Настройки → Устройства и службы»',
    },
    up: 'Вверх', down: 'Вниз', toLeft: 'Влево', toRight: 'Вправо', left: 'Раньше', right: 'Позже', narrower: 'Уже', wider: 'Шире', lower: 'Ниже', taller: 'Выше',
    remove: 'Убрать', sure: 'Выполнить?', sureUndo: 'Отменить последнее изменение? Вернуть его будет нельзя', stayed: names => `Осталось, потому что вы это меняли: ${names}`, code: 'Код', menu: 'Меню', loading: 'Загрузка…', failed: 'Не удалось загрузить дашборд',
    decide: 'Оставить?', tight: (name, over) => `«${name}» не помещается: снизу срезано ${over} px`, queued: 'Возьмётся следующим', unsent: 'Не отправлено: нет связи с Home Assistant'},
};
// What Home Assistant itself answers when a command fails or Pult is not there.
for (const {errors} of Object.values(WORDS)) Object.assign(errors, {home_assistant_error: errors.off, unknown_command: errors.off, unknown_error: errors.internal});

const moment = (at, lang) => {
  const date = new Date(at || NaN);
  return isNaN(date) ? '' : date.toLocaleString(lang, {day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'});
};

// The most Claude looks at without shrinking it, and what fits three times in one message of Home Assistant.
const SHOT = {side: 1568, chars: 1.15e6, count: 3};
const icon = path => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const CLIP = icon('M20 11.500l-8.300 8.300a5 5 0 0 1-7.100-7.100l8.800-8.800a3.400 3.400 0 0 1 4.800 4.800l-8.700 8.700a1.700 1.700 0 0 1-2.400-2.400l7.900-7.900');
const UNDO = icon('M9 5L4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3'), EDIT = icon('M4 20l1-4L16 5l3 3L8 19zM14 7l3 3'), DONE = icon('M5 12l5 5L19 7');
const SPARK = icon('M11 3c.7 5 2.500 7.300 8 8-5.500.7-7.300 3-8 8-.7-5-2.500-7.300-8-8 5.500-.7 7.300-3 8-8zM19 15c.3 2 1 2.700 3 3-2 .3-2.700 1-3 3-.3-2-1-2.700-3-3 2-.3 2.700-1 3-3z');

// Their state is the time of the last use, and unknown only means there was none.
const UNUSED = new Set(['scene', 'button', 'input_button', 'event']);
// They only read. Anything else goes through a call, with its questions and limits.
const ANSWERS = new Set(['weather.get_forecasts', 'calendar.get_events', 'todo.get_items']);
// They write a file wherever they are told, or play a camera to anyone.
const FILES = new Set(['camera.snapshot', 'camera.record', 'camera.play_stream']);
const ADDRESS = /\/\/|\b(https?|rtsps?|rtmp|ftp|mms|udp|tcp|rtp|smb|data):/i;
const numeric = text => (String(text).trim() ? Number(text) : NaN);
const untargeted = ({entity_id, device_id, area_id, floor_id, label_id, ...data}) => data;
/** The triggers or conditions of an automation, under the name of today or the one before it. */
const several = (config, key) => [config?.[`${key}s`] ?? config?.[key] ?? []].flat();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The library of Home Assistant wraps its own errors once more.
const lost = error => error?.error?.code === 3;

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const themeCss = theme =>
  `:root{${Object.entries(theme).map(([key, value]) => `--${key}:${value}`).join(';')}}`;

/** Everything that holds widgets: pages, windows and what stays on screen over all pages. */
const holders = layout => [...layout.pages, ...layout.windows || [], {widgets: layout.pinned || []}];

/** True or false, or null while the entity cannot say. */
const met = ({entity, state, above, below}, states) => {
  const now = states[entity]?.state;
  if (state !== undefined && [state].flat().includes(now)) return true;
  if (now === undefined || now === 'unavailable' || now === 'unknown') return null;
  if (above === undefined && below === undefined) return false;
  const number = numeric(now);
  return number > (above ?? -Infinity) && number < (below ?? Infinity);
};

const PHONE = matchMedia('(max-width: 700px)');
const fits = ({screen}) => !screen || (screen === 'phone') === PHONE.matches;

const anchored = ({pin, at, spot, size: [width, height], offset: [x, y] = [0, 0]}) => {
  if (spot) return `width:${width}px;height:${height}px;left:calc(${spot[0]}% - ${width / 2}px);top:calc(${spot[1]}% - ${height / 2}px);translate:${x}px ${y}px;`;
  at = pin || at;
  const side = (low, high, axis) => (at.includes(low) ? `${low}:0` : at.includes(high) ? `${high}:0` : `${low}:0;${high}:0;margin-${axis}:auto`);
  return `width:${width}px;height:${height}px;${side('top', 'bottom', 'block')};${side('left', 'right', 'inline')};translate:${x}px ${y}px`;
};

const frameHtml = (runtime, font, theme, clear) => `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; require-trusted-types-for 'script'; trusted-types default; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:">
<style id="theme">${themeCss(theme)}</style>
<style>${font}*{box-sizing:border-box;margin:0}:focus:not(:focus-visible){outline:none}html,body,#root{height:100%;overflow:hidden}
:root{color-scheme:dark;background:${clear ? 'transparent' : 'var(--bg)'}}body{background:transparent;color:var(--fg);font:500 16px/1.25 var(--font);-webkit-tap-highlight-color:transparent;user-select:none}
button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;min-width:44px;min-height:44px}
button:focus-visible{outline:2px solid var(--ai);outline-offset:-2px}svg{display:block;overflow:visible}[hidden]{display:none!important}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}</style></head>
<body><div id="root"></div><script>${runtime}</script></body></html>`;

// The policy of a frame does not rule where it goes itself, only that of the frame around it does.
const caseHtml = html => `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:">
<style>:root{color-scheme:dark}html,body,iframe{display:block;width:100%;height:100%;margin:0;border:0;overflow:hidden;background:transparent}</style></head>
<body><iframe sandbox="allow-scripts" srcdoc="${html.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"></iframe><script>
const frame = document.querySelector('iframe'), left = () => parent.postMessage({type: 'left'}, '*');
let loads = 0;
frame.onload = () => { if (++loads > 1) left(); };
addEventListener('securitypolicyviolation', left);
addEventListener('message', ({source, data}) => {
  if (source === parent) frame.contentWindow.postMessage(data, '*');
  else if (source === frame.contentWindow) parent.postMessage(data, '*');
});
</script></body></html>`;

// It keeps its place in a list: a module names an entity by its number there.
const missing = id => ({id, name: id, state: 'unavailable', text: '', num: null, on: false, ok: false, unit: '', attr: {}, picture: false, changed: null});

// What is typed and not sent lives as long as the tab, whatever page is opened in between.
const store = (key, value) => {
  try {
    sessionStorage.removeItem(`pult-${key}`);
    sessionStorage.setItem(`pult-${key}`, JSON.stringify(value));
  } catch { /* No room for the pictures. */ }
};
const stored = key => { try { return JSON.parse(sessionStorage.getItem(`pult-${key}`)); } catch { return null; } };

/** A picture as a JPEG data URL, small enough to send. */
const shrink = async file => {
  const picture = await createImageBitmap(file);
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d');
  for (let side = SHOT.side, quality = .9; ; side *= .8, quality = .8) {
    const scale = Math.min(1, side / Math.max(picture.width, picture.height));
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', quality);
    if (url.length <= SHOT.chars) return url;
  }
};

/** The picture under a widget or a page: Home Assistant's own player for a camera, which a module cannot have. */
class Behind {
  constructor(parent) {
    this.node = el('div', {className: 'behind'});
    parent.prepend(this.node);
  }

  show(spec, hass) {
    if (!same(spec, this.spec)) {
      this.spec = spec;
      // A drawing keeps its own proportions inside the box unless it is told not to.
      const stretch = spec?.fit === 'fill' && /\.svg$/i.test(spec.image) ? '#svgView(preserveAspectRatio(none))' : '';
      this.view = spec?.image ? el('img', {src: encodeURI(spec.image) + stretch, alt: ''}) : null;
      if (this.view) this.view.style.objectFit = spec.fit || 'cover';
      this.node.replaceChildren(...this.view ? [this.view] : []);
      this.node.hidden = !spec;
    }
    if (spec?.camera) this.play(spec, hass);
  }

  async play(spec, hass) {
    const state = hass.states[spec.camera];
    const lost = !state || state.state === 'unavailable';
    if (lost || !customElements.get('ha-camera-stream')) {
      this.node.replaceChildren();
      this.view = null;
      // The player comes with the cards, which nobody may have opened yet.
      if (!lost && !this.asked) {
        this.asked = true;
        const cards = await window.loadCardHelpers?.();
        cards?.createCardElement({type: 'picture-entity', entity: spec.camera, camera_view: 'live'});
        await customElements.whenDefined('ha-camera-stream');
        this.show(this.spec, hass);
      }
      return;
    }
    if (!this.view) {
      this.view = el('ha-camera-stream', {muted: true, controls: false, fitMode: spec.fit || 'cover'});
      this.view.hass = hass;
      this.view.stateObj = state;
      this.node.replaceChildren(this.view);
      // Its still pictures, for a camera without a stream, know nothing of the height.
      const {view} = this;
      view.updateComplete?.then(() => view.shadowRoot.append(el('style', {textContent: `img { width: 100%; height: 100%; object-fit: ${spec.fit || 'cover'}; }`})));
    } else if (this.view.stateObj !== state) this.view.stateObj = state;
  }
}

/** One module in its frame. It sees and controls the entities it is bound to and no others. */
class Widget {
  constructor(panel, spec, source, {proposed, clear}) {
    Object.assign(this, {panel, spec, source, proposed, clear, sent: null, calls: []});
    this.node = el('div', {className: 'widget' + (proposed ? ' proposed' : '')});
    this.node.dataset.id = spec.id;
    const title = spec.options?.title || spec.module;
    this.frame = el('iframe', {title: proposed ? `${title}, ${panel.w.proposed}` : title});
    this.frame.setAttribute('sandbox', 'allow-scripts');
    this.frame.onload = () => this.post({type: 'module', source});
    this.frame.srcdoc = caseHtml(frameHtml(panel.runtime, panel.font, {...panel.view.theme, ...spec.look}, clear));
    this.node.append(this.frame);
    if (source === undefined) this.fail(panel.w.gone);
  }

  bound(slot, index = 0) {
    const bound = this.spec.bind?.[slot];
    return Array.isArray(bound) ? bound[index] : index === 0 ? bound : undefined;
  }

  entity(id) {
    const draft = this.proposed && this.panel.draft(id);
    if (draft) return {...missing(id), name: draft.name, state: draft.on ? 'on' : 'off', on: draft.on, ok: true};
    const state = this.panel.hass.states[id];
    if (!state) return null;
    const num = numeric(state.state);
    // Both carry a key to the picture, and a module has no use for it: it asks the panel instead.
    const {access_token, entity_picture, ...attr} = state.attributes;
    return {
      id, name: state.attributes.friendly_name || id, state: state.state,
      text: this.panel.hass.formatEntityState?.(state) ?? state.state,
      num: Number.isFinite(num) ? num : null,
      on: !['off', 'unavailable', 'unknown', 'closed', 'idle', 'standby', 'paused', 'locked', 'not_home', 'docked', 'disarmed'].includes(state.state),
      ok: state.state !== 'unavailable' && (state.state !== 'unknown' || UNUSED.has(id.split('.')[0])),
      unit: state.attributes.unit_of_measurement || '', attr, picture: !!entity_picture, changed: Date.parse(state.last_changed),
    };
  }

  /** Sends the state when something the module can see has changed. */
  push(force) {
    if (!this.ready || this.failed) return;
    const {hass} = this.panel;
    const ids = Object.values(this.spec.bind || {}).flat();
    const now = ids.map(id => hass.states[id]);
    // The words for states come later than the states.
    if (!force && this.sent && this.format === hass.formatEntityState && now.every((state, i) => state === this.sent[i])) return;
    this.sent = now;
    this.format = hass.formatEntityState;
    const slots = {};
    for (const [slot, bound] of Object.entries(this.spec.bind || {})) {
      slots[slot] = Array.isArray(bound) ? bound.map(id => this.entity(id) || missing(id)) : this.entity(bound);
    }
    this.post({type: 'state', slots, options: this.spec.options || {}, lang: this.panel.lang});
  }

  post(message) { this.frame.contentWindow?.postMessage(message, '*'); }

  async receive(data) {
    if (data.type === 'ready') { this.ready = true; this.push(true); }
    if (data.type === 'error') this.fail(data.message);
    if (data.type === 'left') this.fail(this.panel.w.fled);
    if (data.type === 'click') this.panel.leaveChat();
    if (data.type === 'over') {
      this.over = +data.px || 0;
      if (this.panel.data?.proposal) this.panel.drawChat();
    }
    if (data.type === 'more') {
      const entityId = this.bound(data.slot, data.index);
      if (entityId) this.panel.dispatchEvent(new CustomEvent('hass-more-info', {bubbles: true, composed: true, detail: {entityId}}));
    }
    if (data.type === 'call') this.call(data);
    // Activation passes up from a frame, so a module cannot open anything that nobody touched.
    if (data.type === 'open' && navigator.userActivation?.isActive !== false && !this.panel.open(data.id)) {
      this.fail(this.panel.w.nowhere(data.id));
    }
    if (data.type === 'close' && this.panel.box.contains(this.node)) this.panel.close();
    if (['history', 'statistics', 'image', 'ask'].includes(data.type)) {
      const value = await this[data.type](data).catch(() => (['image', 'ask'].includes(data.type) ? null : []));
      this.post({type: 'answer', ask: data.ask, value});
    }
  }

  async call({slot, service, data, index, touched}) {
    const bound = index === 'all' ? [this.spec.bind?.[slot] ?? []].flat() : [this.bound(slot, index)];
    const draft = id => this.proposed && this.panel.draft(id);
    let ids = bound.filter(id => this.panel.hass.states[id] || draft(id));
    if (!ids.length || !/^[a-z_]+$/.test(service) || !this.plain(data)) return;
    // A proposed module works to be tried, but only under a finger: nobody has said yes to it yet.
    if (this.proposed && !(navigator.userActivation?.isActive !== false && this.panel.shadowRoot.activeElement === this.frame)) return;
    const now = Date.now();
    this.calls = this.calls.filter(at => now - at < 10000);
    if (this.calls.length >= 20) return;
    this.calls.push(now);
    const {hass, w} = this.panel;
    const {guarded, shades} = this.panel.data;
    if (!touched) {
      // A door must not open because a widget has a bug: it moves only under a finger, and so does what starts others,
      // since that may move it too. With no answer, any may be such a one.
      const door = id => guarded.includes(id.split('.')[0]) && !(id.startsWith('cover.') && shades.includes(hass.states[id].attributes.device_class));
      const starts = {script: service !== 'turn_off', scene: true, automation: service === 'trigger'};
      ids = ids.filter(id => !door(id));
      const others = ids.filter(id => starts[id.split('.')[0]]);
      if (!ids.length || others.length && (await hass.callWS({type: 'pult/risky', entities: others}).catch(() => others)).length) return;
    }
    if (this.spec.confirm) {
      const domain = ids[0].split('.')[0];
      const localize = await hass.loadBackendTranslation?.('services', domain).catch(() => null);
      const does = domain === 'script' ? '' : `: ${localize?.(`component.${domain}.services.${service}.name`) || service.replaceAll('_', ' ')}`;
      if (!confirm(`${ids.map(id => this.entity(id).name).join(', ')}${does}. ${w.sure}`)) return;
    }
    const drafts = ids.filter(draft), real = ids.filter(id => !drafts.includes(id));
    for (const id of drafts) this.panel.attempt(...draft(id).order[service] || []);
    for (const domain of new Set(real.map(id => id.split('.')[0]))) {
      const mine = real.filter(id => id.startsWith(`${domain}.`));
      // Without a target it is not about this entity: `script.open_gate` opens the gate whatever it is called on.
      if (!hass.services[domain]?.[service]?.target || FILES.has(`${domain}.${service}`)) continue;
      const attributes = id => hass.states[id].attributes;
      // The code goes from the person to Home Assistant; the module never sees it.
      let code;
      const locked = id => attributes(id).code_format && (domain === 'lock'
        || domain === 'alarm_control_panel' && (service === 'alarm_disarm' || attributes(id).code_arm_required));
      if ((await Promise.all(mine.map(id => locked(id) && this.codeless(id)))).some(Boolean)) {
        code = prompt(w.code);
        if (!code) continue;
      }
      const safe = untargeted(data || {});
      hass.callService(domain, service, code ? {...safe, code} : safe, {entity_id: mine.length > 1 ? mine : mine[0]})
        ?.catch?.(() => this.push(true));
    }
  }

  /** Whether Home Assistant has no code of its own for this lock or alarm. */
  async codeless(id) {
    const entry = await this.panel.hass.callWS({type: 'config/entity_registry/get', entity_id: id}).catch(() => null);
    return !entry?.options?.[id.split('.')[0]]?.default_code;
  }

  /** Home Assistant fills in templates, and they see every entity. What a player opens may only be what a person could read in the layout. */
  plain(data) {
    const texts = new Set([data ?? {}]), known = JSON.stringify(this.spec.options ?? {}), mine = Object.values(this.spec.bind || {}).flat();
    const player = mine.some(id => id.startsWith('media_player.'));
    for (const one of texts) {
      if (one && typeof one === 'object') [...Object.keys(one), ...Object.values(one)].forEach(it => texts.add(it));
      else if (typeof one === 'string' && one.split(',').map(it => it.trim().toLowerCase()).some(it => this.panel.hass.states[it] && !mine.includes(it))) return false;
      else if (typeof one === 'string' && (/{[{%#]/.test(one) || player && ADDRESS.test(one) && !known.includes(JSON.stringify(one)))) return false;
    }
    return true;
  }

  async ask({slot, index, what, data}) {
    const id = this.bound(slot, index), [domain] = (id || '').split('.');
    if (!ANSWERS.has(`${domain}.${what}`) || !this.plain(data)) return null;
    const {response} = await this.panel.hass.callWS({
      type: 'call_service', domain, service: what, service_data: untargeted(data || {}), target: {entity_id: id}, return_response: true,
    });
    return response?.[id] ?? null;
  }

  async statistics({slot, index, days, period}) {
    const id = this.bound(slot, index);
    if (!id) return [];
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - Math.min(Math.max(+days || 30, 1), 800) + 1);
    const answer = await this.panel.hass.callWS({
      type: 'recorder/statistics_during_period', statistic_ids: [id], start_time: start.toISOString(),
      period: ['hour', 'day', 'week', 'month'].includes(period) ? period : 'day', types: ['change', 'mean', 'min', 'max'],
    });
    return (answer[id] || []).map(({start, change, mean, min, max}) => ({at: start, change, mean, min, max}));
  }

  async image({slot, index}) {
    const path = this.panel.hass.states[this.bound(slot, index)]?.attributes.entity_picture;
    if (!path?.startsWith('/api/')) return null;
    // By the login and not by the key in the address: while Home Assistant starts it knows no cameras yet, takes
    // the key for a wrong password, and after a few such pictures shuts the door to the whole address.
    const url = new URL(path, location.origin);
    url.searchParams.delete('token');
    const answer = await this.panel.hass.fetchWithAuth(url.pathname + url.search, {cache: 'no-store'});
    if (!answer.ok) return null;
    const full = await createImageBitmap(await answer.blob());
    const size = Math.min(1, 1280 / full.width);
    const canvas = el('canvas', {width: full.width * size, height: full.height * size});
    canvas.getContext('2d').drawImage(full, 0, 0, canvas.width, canvas.height);
    full.close();
    return canvas.toDataURL('image/jpeg', .8);
  }

  async history({slot, hours, index, text}) {
    const id = this.bound(slot, index);
    if (!id) return [];
    const attribute = id.startsWith('climate.') && 'current_temperature';
    const span = Math.min(Math.max(+hours || 24, 1), 240);
    const answer = await this.panel.hass.callWS({
      type: 'history/history_during_period', entity_ids: [id], minimal_response: !attribute, no_attributes: !attribute,
      significant_changes_only: false, start_time: new Date(Date.now() - span * 3600e3).toISOString(),
    });
    const rows = answer[id] || [], at = row => (row.lu ?? row.lc) * 1000;
    if (text) return rows.map(row => [at(row), row.s]);
    const points = rows
      .map(row => [at(row), attribute ? row.a?.[attribute] : numeric(row.s)])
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
        this.panel.ask(w.mend(this.spec.module, this.spec.id, message))}));
    }
    this.frame.replaceWith(box);
  }
}

class PultPanel extends HTMLElement {
  widgets = [];
  page = null;
  window = null;
  held = new Map();
  saves = 0;
  learnt = new Set();
  holding = new Map();
  felt = 0;
  localize = () => '';
  saving = Promise.resolve();
  again = () => this.load();
  resized = () => this.drawn && this.draw();

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    this.lang = (hass.locale?.language || hass.language || 'en').startsWith('ru') ? 'ru' : 'en';
    this.w = WORDS[this.lang];
    if (first) this.start();
    for (const widget of this.widgets) widget.push();
    this.watch();
  }

  get hass() { return this._hass; }
  set narrow(value) { this.toggleAttribute('narrow', value); }

  connectedCallback() {
    this.listener = event => this.widgets.find(widget => widget.frame.contentWindow === event.source)?.receive(event.data);
    addEventListener('message', this.listener);
    this.keys = event => {
      if (event.key === 'Escape' && (event.target === document.body || event.composedPath().includes(this))) this.close();
    };
    addEventListener('keydown', this.keys);
    // A selection that starts in the conversation may end outside it, and that is no click beside it.
    const inside = event => [this.chat, this.spark].some(node => event.composedPath().includes(node));
    this.pressed = event => { this.fromChat = inside(event); };
    this.clicked = event => {
      if (!this.fromChat && !inside(event)) this.leaveChat();
      this.fromChat = false;
    };
    addEventListener('pointerdown', this.pressed, true);
    addEventListener('click', this.clicked, true);
    this.pasted = event => {
      const files = [...event.clipboardData?.files || []].filter(file => file.type.startsWith('image/'));
      if (this.chatOpen && !this.form.hidden && files.length) { event.preventDefault(); this.attach(files); }
    };
    addEventListener('paste', this.pasted);
    PHONE.addEventListener('change', this.resized);
    this.clock = setInterval(() => {
      this.watch();
      this.feel();
      this.renew();
      // Only the number changes: a button drawn anew under a finger would lose the touch.
      for (const node of this.log?.querySelectorAll('[data-since]') || []) node.textContent = this.passed(+node.dataset.since);
    }, 1000);
    if (this._hass && !this.unsubscribe) this.subscribe();
    // Home Assistant takes a hidden page out and puts it back: the frames start over, and news was missed.
    if (this.drawn) {
      for (const {node} of this.widgets) node.remove();
      this.widgets = [];
      this.load();
    }
  }

  disconnectedCallback() {
    removeEventListener('message', this.listener);
    removeEventListener('keydown', this.keys);
    removeEventListener('pointerdown', this.pressed, true);
    removeEventListener('click', this.clicked, true);
    removeEventListener('paste', this.pasted);
    PHONE.removeEventListener('change', this.resized);
    clearInterval(this.clock);
    this._hass?.connection.removeEventListener('ready', this.again);
    this.unsubscribe?.then(stop => stop());
    this.unsubscribe = null;
  }

  async start() {
    const root = this.attachShadow({mode: 'open'});
    root.append(el('link', {rel: 'stylesheet', href: new URL('panel.css' + VERSION, import.meta.url).href}));
    this.themeStyle = el('style');
    this.nav = el('nav');
    this.grid = el('main');
    this.stage = el('div', {className: 'stage'}, this.grid, this.buildWindow(), ...this.buildChat());
    root.append(this.themeStyle, this.nav, this.stage);
    this.grid.textContent = this.w.loading;
    try {
      [this.runtime, this.font, this.words] = await Promise.all([RUNTIME, FONT, DESCRIBE]);
    } catch {
      this.trouble(this.w.reload);
      return;
    }
    if (!document.getElementById('pult-font')) document.head.append(el('style', {id: 'pult-font', textContent: this.font}));
    await this.load();
    if (this.isConnected) this.subscribe();
  }

  subscribe() {
    if (this.unsubscribe) return;
    // After a lost connection nobody tells what was missed.
    this.hass.connection.addEventListener('ready', this.again);
    this.unsubscribe = this.hass.connection.subscribeMessage(event => {
      if (event.type === 'changed') this.load();
      if (event.type === 'runs' && this.data) {
        Object.assign(this.data, {runs: event.runs, listening: event.listening});
        for (const widget of this.widgets) if (widget.proposed) widget.push(true);
        this.drawChat();
      }
      if (event.type === 'progress' && this.data) { Object.assign(this.data, {said: event.text, paused: event.paused}); this.drawChat(); }
    }, {type: 'pult/subscribe'});
    this.unsubscribe.catch(() => { this.unsubscribe = null; });
  }

  async load() {
    // While edits are on their way the answer would be older than the screen.
    if (this.saves || this.runtime === undefined) return;
    const turn = this.turn = (this.turn || 0) + 1;
    try {
      const data = await this.hass.callWS({type: 'pult/get'});
      if (this.saves || turn !== this.turn) return;
      this.data = data;
      this.skew = Date.now() - data.now;
    } catch (error) {
      if (this.saves || turn !== this.turn) return;
      // What is on the screen stays: the connection tells when it is back.
      if (!lost(error) || !this.widgets.length) this.trouble(this.explain(error, this.w.lost), error?.code === 'unreadable');
      return;
    }
    this.view = this.data.proposal || this.data.current;
    if (this.data.proposal || this.data.busy) this.editing = false;
    try {
      this.draw();
    } catch (error) {
      console.error(error);
      this.drawn = false;
      this.trouble(this.w.errors.unreadable, true);
    }
  }

  /** After an update the old code of an open screen is replaced when nobody has touched it for a minute. */
  renew() {
    const version = this.data?.version;
    // A touch in any frame wakes the panel too.
    if (navigator.userActivation?.isActive) this.touchedAt = Date.now();
    if (!version || VERSION === `?v=${version}` || this.saves || this.deciding || Date.now() - this.touchedAt < 60e3 || this.data.runs.some(run => run.going)) return;
    // Once: a copy kept by the browser must not make it reload for ever.
    if (stored('version') === version) return;
    store('version', version);
    if (stored('version') === version) location.reload();
  }

  trouble(text, damaged) {
    this.grid.textContent = `${this.w.failed}. ${text}`;
    if (!damaged || !this.hass.user?.is_admin) return;
    this.grid.append(el('br'), el('button', {className: 'stop', textContent: this.w.former, onclick: async () => {
      try {
        await this.hass.callWS({type: 'pult/decide', what: 'undo'});
        this.load();
      } catch (error) { this.trouble(this.explain(error, this.w.lost)); }
    }}));
  }

  /** Words for a failed command or a line of the conversation, or its own text when there are none. */
  explain(error, offline) {
    if (lost(error)) return offline;
    const {code, at} = error, text = error.text || error.message || '', known = this.w.errors[code];
    return typeof known === 'function' ? known(text, moment(at, this.lang)) : known || text;
  }

  /** A proposed script or automation as the widget bound to it sees it, before Home Assistant has it. */
  draft(id) {
    const [domain, key] = id.split('.'), kind = `${domain}s`, config = this.data.proposal?.home?.[kind]?.[key];
    if (!config) return null;
    const script = domain === 'script', of = `${kind}/${key}`;
    const on = script ? this.data.runs.some(run => run.going && run.of === of) : this.data.listening;
    const [start, end] = script ? [['run', of], ['stop', of]] : [['listen'], ['quiet']];
    return {name: config.alias, on, order: {turn_on: start, turn_off: end, toggle: on ? end : start}};
  }

  /** Try what is proposed, for real. */
  attempt(what, of) {
    if (!what) return;
    // The touch on the widget has just closed the conversation, and the steps are told there.
    this.openChat(true);
    this.send({type: 'pult/try', what, of});
  }

  /** The services of Home Assistant in the language of the person, asked for once. */
  async learn(house) {
    const missing = this.words.domains(house).filter(domain => !this.learnt.has(domain));
    if (!missing.length) return;
    for (const domain of missing) this.learnt.add(domain);
    this.localize = await this.hass.loadBackendTranslation?.('services', missing).catch(() => null) || this.localize;
    this.drawChat();
  }

  /** Which conditions hold now. Asked again while somebody looks: they change by themselves. */
  async feel() {
    const items = Object.values(this.data?.proposal?.home?.automations || {}).filter(Boolean);
    if (!this.chatOpen || !items.length || Date.now() - this.felt < 4000) return;
    this.felt = Date.now();
    const found = new Map();
    // What asks about the event itself, or a variable, has no answer before the event.
    const early = item => several(item, 'condition').filter(one => !new RegExp(`"condition":"trigger"|{.*\\b(${['trigger', 'this', ...Object.keys(item.variables || {})].join('|')})\\b`).test(JSON.stringify(one)));
    await Promise.all(items.flatMap(early).map(async one => {
      const answer = await this.hass.callWS({type: 'test_condition', condition: one}).catch(() => null);
      if (answer) found.set(JSON.stringify(one), answer.result);
    }));
    if (same([...found], [...this.holding])) return;
    this.holding = found;
    this.drawChat();
  }

  passed(since) { return `${Math.max(0, Math.round((Date.now() - this.skew) / 1000 - since))} ${this.w.home.sec}`; }

  /** What is proposed for the home, in words, and how each try of it went. */
  drawHome() {
    const {was, runs, listening} = this.data, w = this.w.home, house = !this.data.busy && this.data.proposal?.home || {};
    const items = Object.entries(house).flatMap(([kind, all]) => Object.entries(all).map(([key, config]) => ({kind, key, config, old: was?.[kind]?.[key]})));
    if (!items.length && !runs?.length) return [];
    this.learn([house, runs]);
    const of = config => this.words.describe(this.hass, this.lang, this.localize, several(config, 'trigger'));
    const parts = config => [config.sequence || config.actions || config.action || []].flat();
    const line = part => {
      const node = el('div', {className: part.raw ? 'raw' : ''}, part.raw ? el('code', {textContent: part.raw}) : part.text || '');
      if (part.steps) node.append(el('div', {className: 'inner'}, ...part.steps.map(line)));
      if (part.others) node.append(part.other, el('div', {className: 'inner'}, ...part.others.map(line)));
      return node;
    };
    const bound = JSON.stringify(holders(this.view.layout).map(holder => holder.widgets.map(({bind}) => bind)));
    const cards = items.map(({kind, key, config, old}) => {
      const head = el('div', {className: 'name'}, el('b', {textContent: config?.alias || old?.alias || key}),
        el('span', {textContent: !config ? w.gone : old ? `${w.changed} «${old.alias || key}»` : w.fresh}));
      if (!config) return el('div', {className: 'house'}, head);
      const tell = of(config), rows = el('dl');
      const row = (title, list) => { if (list.length) rows.append(el('dt', {textContent: title}), el('dd', {}, ...list)); };
      if (config.use_blueprint) row(w.does, [line({raw: JSON.stringify(config.use_blueprint, null, 1)})]);
      if (kind === 'automations') {
        row(w.when, several(config, 'trigger').map(it => line(tell.trigger(it))));
        row(w.cond, several(config, 'condition').map(it => {
          const node = line(tell.condition(it)), holds = this.holding.get(JSON.stringify(it));
          if (holds !== undefined) node.append(el('small', {className: holds ? 'yes' : 'no', textContent: w.holds[holds]}));
          return node;
        }));
      }
      const known = {...config.trigger_variables, ...config.variables};
      row(w.vars, Object.entries(known).map(([name, value]) => line({text: `${name}: ${this.hass.states[value]?.attributes.friendly_name || (typeof value === 'string' ? value : JSON.stringify(value))}`})));
      row(w.does, parts(config).map(it => line(tell.action(it))));
      const touched = kind === 'scripts' && bound.includes(`"script.${key}"`);
      if (old && kind === 'automations' && !listening && Object.values(this.hass.states).some(({state, attributes}) => attributes.id === key && state === 'off')) rows.append(el('dt'), el('dd', {textContent: w.asleep}));
      return el('div', {className: 'house'}, head, rows, touched ? el('small', {textContent: w.touch})
        : el('button', {className: 'stop', textContent: w.run, onclick: () => this.attempt('run', `${kind}/${key}`)}));
    });
    if (items.some(one => one.kind === 'automations' && one.config)) {
      cards.push(el('button', {className: 'try', textContent: listening ? w.quiet : w.listen, onclick: () => this.attempt(listening ? 'quiet' : 'listen')}));
      if (listening) cards.push(el('small', {textContent: items.some(one => one.kind === 'automations' && one.old) ? `${w.waits}. ${w.off}` : w.waits}));
    }
    const count = since => {
      const node = el('span', {textContent: this.passed(since)});
      node.dataset.since = since;
      return node;
    };
    const signs = {ok: '✓', sent: '✓', silent: '!', failed: '!', skipped: '–', now: '●', wait: '○'};
    const outcome = (step, action) => {
      if (step.state === 'silent') return w.silent(step.who.map(id => this.hass.states[id]?.attributes.friendly_name || id).join(', '));
      if (step.state !== 'sent') return step.why || w[step.state] || '';
      if (step.asked) return w.asked;
      if (step.already) return w.already;
      return action?.action || action?.service ? w.sent : '';
    };
    const tries = runs.map((run, i) => {
      const {config} = run, tell = of(config), actions = parts(config);
      const bad = run.steps.some(step => ['silent', 'failed'].includes(step.state));
      const end = run.held !== undefined ? w.held : run.going ? w.going : run.stopped ? w.stopped : run.halted ? w.halted : bad ? w.part : w.whole;
      const list = el('ol', {}, el('li', {className: bad ? 'bad' : ''}, el('b', {textContent: run.name}),
        el('small', {textContent: `${end}, ${new Date(run.at + this.skew).toLocaleTimeString(this.lang, {hour: '2-digit', minute: '2-digit'})}`})));
      if (run.held !== undefined) list.append(el('li', {className: 'failed'}, el('i', {textContent: '!'}), line(tell.condition(several(config, 'condition')[run.held]))));
      // Only the last one is told in full.
      if (i === runs.length - 1) {
        list.append(...run.steps.map((step, n) => el('li', {className: step.state},
          el('i', {textContent: signs[step.state]}), actions[n] ? line(tell.action(actions[n])) : String(n + 1),
          step.since ? count(step.since) : el('span', {textContent: step.took === undefined ? '' : `${Math.round(step.took)} ${w.sec}`}),
          el('small', {textContent: outcome(step, actions[n])}))));
      }
      return list;
    });
    if (runs.some(run => run.going)) tries.push(el('button', {className: 'halt', textContent: this.w.stop, onclick: () => this.attempt('stop')}));
    return [...cards, ...tries];
  }

  source(files, name) { return files.modules[name] ?? this.data.builtin[name]; }

  /** Everything that is new or different in the proposal. */
  isProposed(spec) {
    if (!this.data.proposal) return false;
    const {current} = this.data;
    const before = holders(current.layout).flatMap(holder => holder.widgets).find(widget => widget.id === spec.id);
    return !same(before, spec) || this.source(current, spec.module) !== this.source(this.view, spec.module);
  }

  draw() {
    const {pages, windows = [], pinned = [], tabs = 'top', ai = 'right'} = this.view.layout;
    if (!pages.some(page => page.id === this.page && fits(page))) this.page = (pages.find(page => !page.hidden && fits(page)) || pages[0]).id;
    if (!windows.some(item => item.id === this.window)) this.window = null;
    Object.assign(this.dataset, {tabs, ai});
    // A change on another page is shown at once: otherwise it looks as if nothing happened.
    const said = this.data.proposal?.note.said;
    // Only what arrives while somebody looks: after a reload the dot on the button is enough.
    const news = this.drawn && said && this.shown !== said;
    if (news) {
      const before = id => this.data.current.layout.pages.find(page => page.id === id);
      const touched = holder => fits(holder) && (holder.widgets.some(spec => fits(spec) && this.isProposed(spec))
        || (!!holder.behind && !same(holder.behind, before(holder.id)?.behind)));
      const here = touched(pages.find(page => page.id === this.page)) || touched({widgets: pinned});
      const page = here ? null : pages.find(touched);
      if (page) this.page = page.id;
      this.window = here || page ? null : windows.find(touched)?.id ?? this.window;
    }
    this.shown = said;
    this.drawn = true;
    this.themeStyle.textContent = themeCss(this.view.theme).replace(':root', ':host');
    this.drawNav();
    this.drawGrid();
    this.drawChat();
    if (news) this.reveal(this.widgets.find(widget => widget.proposed)?.node);
    this.watch();
  }

  /** A new proposal is brought into view, clear of the conversation. What is in view already stays where it is. */
  reveal(node) {
    if (!node) return;
    const at = node.getBoundingClientRect(), box = this.stage.getBoundingClientRect(), chat = this.chat.getBoundingClientRect();
    const under = chat.height && at.right > chat.left && at.left < chat.right && at.bottom > chat.top;
    if (under || at.top < box.top || at.bottom > box.bottom) node.scrollIntoView({block: 'start'});
  }

  /** Shows a page or a window. False when there is none with this id. */
  open(id) {
    const {pages, windows = []} = this.view.layout;
    const page = pages.find(item => item.id === id);
    // A page of the other screen: stay where you are.
    if (page && !fits(page)) return true;
    if (!page && !windows.some(item => item.id === id)) return false;
    if (!page && !this.window) this.from = this.shadowRoot.activeElement;
    this.window = page ? null : id;
    this.alone = false;
    this.under = null;
    if (page) { this.page = id; this.grid.scrollTop = 0; }
    this.draw();
    if (!page) this.shut.focus();
    return true;
  }

  close() {
    if (!this.window) return;
    const {under, from} = this;
    const back = under && (!under.alone || this.held.get(`window ${under.id}`)?.on) ? under : null;
    this.window = back?.id ?? null;
    this.alone = !!back?.alone;
    this.under = back?.under;
    this.draw();
    if (!this.window) {
      this.from = null;
      from?.focus();
    }
  }

  /** Whether a condition holds, or held until less than `stay` seconds ago. */
  holds(key, show) {
    const {states} = this.hass, was = this.held.get(key) || {on: false};
    const event = show.entity.startsWith('event.');
    const stay = (show.stay ?? (event ? 30 : 0)) * 1000;
    // The state of an event is the moment it last happened, by the clock of the server.
    let on = event ? Date.now() - this.skew - Date.parse(states[show.entity]?.state) < stay : met(show, states);
    if (on === null) {
      if (!was.ended) return was.on;
      on = false;
    }
    let ended;
    if (!on && was.on && !event) {
      ended = was.ended ?? Date.now();
      on = Date.now() - ended < stay;
    }
    this.held.set(key, {on, ended});
    return on;
  }

  /** Shows and hides what has a condition, and opens a window whose condition has just come true. */
  watch() {
    if (!this.drawn) return;
    for (const widget of this.widgets) {
      const {node, spec, proposed} = widget;
      node.hidden = !!spec.show && !this.holds(spec.id, spec.show) && !proposed && !this.editing;
      // Nobody watches a hidden camera, so none is asked for.
      if (spec.behind || widget.behind) (widget.behind ??= new Behind(node)).show(node.closest('[hidden]') ? null : spec.behind, this.hass);
    }
    const {behind} = this.shownPage;
    if (behind || this.ground) (this.ground ??= new Behind(this.stage)).show(behind, this.hass);
    for (const {id, show} of this.view.layout.windows || []) {
      const key = `window ${id}`, before = !!this.held.get(key)?.on;
      const now = !!show && this.holds(key, show);
      if (now === before) continue;
      if (now && !this.editing && this.window !== id) {
        this.under = this.window && {id: this.window, alone: this.alone, under: this.under};
        this.window = id;
        this.alone = true;
        this.draw();
      } else if (!now && this.window === id && this.alone) this.close();
    }
  }

  drawNav() {
    const admin = this.hass.user?.is_admin;
    const none = admin && this.view.layout.tabs === 'none';
    this.nav.hidden = none;
    this.nav.replaceChildren();
    this.tools.replaceChildren();
    const menu = el('button', {className: 'menu', textContent: '≡', ariaLabel: this.w.menu,
      onclick: () => this.dispatchEvent(new CustomEvent('hass-toggle-menu', {bubbles: true, composed: true}))});
    const undo = admin && this.data.versions && !this.data.proposal
      ? el('button', {textContent: this.w.undo, onclick: () => this.decide('undo')}) : '';
    const edit = admin && !this.data.proposal && !this.data.busy ? el('button', {textContent: this.editing ? this.w.done : this.w.edit,
      onclick: () => { this.editing = !this.editing; this.selected = this.mine = null; this.draw(); }}) : '';
    if (none) {
      // With no tabs the way to editing is the AI window, and to the menu too where the sidebar is hidden.
      for (const [button, icon] of [[undo, UNDO], [edit, this.editing ? DONE : EDIT]]) {
        if (button) Object.assign(button, {ariaLabel: button.textContent, title: button.textContent, innerHTML: icon});
      }
      this.tools.append(this.hasAttribute('narrow') || this.hass.dockedSidebar === 'always_hidden' ? menu : '', undo, edit);
    } else {
      this.nav.append(menu, ...this.view.layout.pages.filter(page => fits(page) && !page.hidden).map(page => el('button', {
        className: page.id === this.page ? 'on' : '', textContent: page.title, ariaCurrent: page.id === this.page ? 'page' : null,
        onclick: () => { this.selected = null; this.open(page.id); },
      })), el('span', {className: 'gap'}), undo, edit);
    }
    if (this.tab !== this.page) {
      this.tab = this.page;
      this.nav.querySelector('.on')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
    }
  }

  drawGrid() {
    const {pages, windows = [], pinned = []} = this.view.layout;
    const page = pages.find(item => item.id === this.page);
    const open = windows.find(item => item.id === this.window);
    const old = this.widgets;
    this.widgets = [];
    this.shownPage = page;
    // Over a picture every frame lets it through.
    this.see = !!page.behind;
    this.place(page.widgets, this.grid, this.stage, old, 12);
    this.place(pinned, this.grid, this.stage, old, 12);
    this.layer.hidden = !open;
    if (open) {
      this.windowTitle.textContent = this.box.ariaLabel = open.title;
      this.box.style.setProperty('--w', open.w ?? 6);
      this.place(open.widgets, this.windowGrid, this.box, old, open.w ?? 6);
    }
    const kept = new Set(this.widgets);
    for (const widget of old) if (!kept.has(widget)) widget.node.remove();
    for (const child of [...this.grid.childNodes]) if (!child.classList?.contains('widget')) child.remove();
    this.grid.inert = !!open;
    for (const {node} of this.widgets) if (node.parentNode === this.stage) node.inert = !!open;
    this.grid.classList.toggle('editing', !!this.editing);
  }

  /** Puts the widgets of one holder in a grid, on each other, or on the edge of `edge`. */
  place(list, grid, edge, old, columns) {
    const {theme} = this.view, nodes = new Map();
    // A widget that sits on another needs the other one to be there first.
    const inTurn = [...list.entries()].filter(([, spec]) => fits(spec)).sort(([, a], [, b]) => !!a.place?.on - !!b.place?.on);
    for (const [index, spec] of inTurn) {
      const {place} = spec, source = this.source(this.view, spec.module), proposed = this.isProposed(spec);
      const look = {...theme, ...spec.look};
      // With a surface under it a frame must let it through.
      const clear = !!place || !!look.surface || !!spec.behind || this.see;
      const parent = place?.on ? nodes.get(place.on) : place?.pin ? edge : grid;
      if (!parent) continue;
      let widget = old.find(({spec: {id}}) => id === spec.id);
      // Redrawing a frame blinks, so one that is still right is kept and only told the news.
      if (widget && !widget.failed && widget.source === source && widget.proposed === proposed
        && widget.spec.module === spec.module && widget.clear === clear && widget.node.parentNode === parent) {
        widget.spec = spec;
        widget.post({type: 'theme', css: themeCss(look)});
        widget.push(true);
      } else widget = new Widget(this, spec, source, {proposed, clear});
      this.widgets.push(widget);
      const {node} = widget;
      nodes.set(spec.id, node);
      node.classList.toggle('on', !!place?.on);
      node.classList.toggle('pin', !!place?.pin);
      node.classList.toggle('at', !!place?.x);
      node.dataset.at = place?.pin || '';
      // Moving a frame in the document reloads it, so order is told by CSS and nodes stay put.
      node.style.cssText = place?.size ? `${anchored(place)};--surface:none;--edge:0 solid;--radius:0;--pad:0`
        : `--w:${spec.w};--h:${spec.h};--p:${spec.w <= 3 ? 2 : 4};order:${index}${place ? `;--x:${place.x};--y:${place.y}` : ''}`;
      for (const [key, value] of Object.entries(spec.look || {})) node.style.setProperty(`--${key}`, value);
      node.classList.toggle('selected', this.selected === spec.id);
      node.querySelector(':scope > .cover')?.remove();
      if (this.editing) node.append(this.cover(spec, index, list, columns));
      if (!node.isConnected) parent.append(node);
    }
  }

  cover(spec, index, list, columns) {
    const {w} = this, {place} = spec;
    const cover = el('div', {className: 'cover'});
    if (this.selected !== spec.id) {
      cover.append(el('button', {className: 'pick', ariaLabel: spec.options?.title || spec.module,
        onclick: () => { this.selected = spec.id; this.drawGrid(); }}));
      return cover;
    }
    const act = (sign, label, change, off) => el('button', {textContent: sign, title: label, ariaLabel: label, disabled: off,
      onclick: () => { change(); this.save(); }});
    const next = by => { let to = index + by; while (list[to] && (list[to].place || !fits(list[to]))) to += by; return to; };
    const move = by => () => { const to = next(by); list.splice(index, 1); list.splice(to, 0, spec); };
    const drop = () => list.splice(0, list.length, ...list.filter(item => item !== spec && item.place?.on !== spec.id));
    if (!place) cover.append(act('←', w.left, move(-1), !list[next(-1)]), act('→', w.right, move(1), !list[next(1)]));
    if (place?.x) {
      cover.append(
        act('←', w.toLeft, () => place.x--, place.x <= 1), act('→', w.toRight, () => place.x++, place.x + spec.w > columns),
        act('↑', w.up, () => place.y--, place.y <= 1), act('↓', w.down, () => place.y++, place.y >= 100));
    }
    if (!place?.size) {
      cover.append(
        act('−', w.narrower, () => spec.w--, spec.w <= 1), act('+', w.wider, () => spec.w++, spec.w + (place?.x ?? 1) > columns),
        act('▴', w.lower, () => spec.h--, spec.h <= 1), act('▾', w.taller, () => spec.h++, spec.h >= 12));
    }
    cover.append(act('✕', w.remove, drop));
    return cover;
  }

  buildWindow() {
    this.windowTitle = el('b');
    this.shut = el('button', {textContent: '✕', ariaLabel: this.w.close, onclick: () => this.close()});
    this.windowGrid = el('div', {className: 'grid'});
    this.box = el('div', {className: 'window', role: 'dialog', ariaModal: 'true'}, el('header', {}, this.windowTitle, this.shut), this.windowGrid);
    this.layer = el('div', {className: 'layer', hidden: true,
      onclick: event => { if (event.target === this.layer) this.close(); }}, this.box);
    return this.layer;
  }

  /** The button in the corner and the conversation it opens. Built once, so that a draft is never lost. */
  buildChat() {
    const {w} = this;
    this.spark = el('button', {className: 'spark', innerHTML: SPARK, hidden: true, onclick: () => this.openChat(!this.chatOpen)});
    this.log = el('div', {className: 'log', role: 'log', tabIndex: 0});
    this.choice = el('div', {className: 'choice'},
      el('button', {className: 'keep', textContent: w.keep, onclick: () => this.decide('keep')}),
      el('button', {textContent: w.revert, onclick: () => this.decide('revert')}));
    this.input = el('input', {placeholder: w.ask, ariaLabel: w.ask, maxLength: 4000, enterKeyHint: 'send', oninput: () => store('text', this.input.value)});
    this.go = el('button', {textContent: '➤', ariaLabel: w.send});
    this.input.value = stored('text') || '';
    this.pictures = stored('pictures') || [];
    this.file = el('input', {type: 'file', accept: 'image/*', multiple: true, hidden: true,
      onchange: () => { this.attach([...this.file.files]); this.file.value = ''; }});
    this.clip = el('button', {type: 'button', className: 'clip', innerHTML: CLIP, ariaLabel: w.attach, title: w.attach, onclick: () => this.file.click()});
    this.shots = el('div', {className: 'shots', hidden: true});
    this.form = el('form', {onsubmit: async event => {
      event.preventDefault();
      const text = this.input.value.trim(), {pictures} = this;
      if ((!text && !pictures.length) || this.shrinking) return;
      this.input.value = '';
      this.pictures = [];
      this.drawShots();
      if (await this.ask(text, pictures) !== undefined) return;
      this.input.value = [text, this.input.value].filter(Boolean).join(' ');
      this.pictures = [...pictures, ...this.pictures].slice(0, SHOT.count);
      this.drawShots();
    }}, this.clip, this.file, this.input, this.go);
    this.drawShots();
    this.tools = el('div', {className: 'tools'});
    this.chat = el('section', {role: 'dialog', ariaLabel: w.ai, hidden: true, onkeydown: event => {
      if (event.key === 'Escape') { event.stopPropagation(); this.openChat(false); this.spark.focus(); }
    }}, el('header', {}, el('b', {textContent: w.ai}), this.tools,
      el('button', {textContent: '✕', ariaLabel: w.close, onclick: () => { this.openChat(false); this.spark.focus(); }})),
    this.log, this.choice, this.shots, this.form);
    return [this.chat, this.spark];
  }

  async attach(files) {
    this.failure = '';
    this.shrinking = (this.shrinking || 0) + 1;
    this.drawChat();
    for (const file of files) {
      try {
        const picture = await shrink(file);
        if (this.pictures.length < SHOT.count) this.pictures.push(picture);
        else this.failure = this.w.manyShots;
      } catch { this.failure = this.w.badShot; }
    }
    this.shrinking--;
    this.drawShots();
    this.drawChat();
    this.input.focus();
  }

  drawShots() {
    store('text', this.input.value);
    store('pictures', this.pictures);
    this.shots.hidden = !this.pictures.length;
    this.shots.replaceChildren(...this.pictures.map((src, i) => el('button', {type: 'button', ariaLabel: this.w.dropShot, title: this.w.dropShot,
      onclick: () => { this.pictures = this.pictures.filter((_, at) => at !== i); this.drawShots(); this.input.focus(); }},
    el('img', {src, alt: ''}), el('span', {textContent: '✕'}))));
  }

  leaveChat() { if (this.chatOpen) this.openChat(false); }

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
    const say = ({who, text, pictures, stayed, ...more}) => {
      if (who === 'event') return line(who, w.events[text] + (stayed ? `. ${w.stayed(stayed.join(', '))}` : ''));
      if (who === 'error') return line(who, this.explain({text, ...more}));
      return line(who, [pictures?.length && `▣ ${w.shots(pictures.length)}`, text].filter(Boolean).join('\n'));
    };
    const lines = talk.map(say);
    if (!data.ai) lines.push(line('ai', data.token_missing ? w.noToken : w.errors.absent));
    else if (!lines.length) lines.push(line('ai', w.hello));
    if (data.busy) {
      lines.push(line('ai now', data.paused ? w.paused(moment(data.paused.at, this.lang)) : data.said || w.thinking),
        el('button', {className: 'stop', textContent: w.stop, onclick: () => this.send({type: 'pult/stop'})}));
      if (data.queued.length) lines.push(...data.queued.map(say), line('event', w.queued));
    }
    lines.push(...this.drawHome());
    if (waiting) {
      const restyled = !same(data.current.theme, this.view.theme);
      const cut = this.widgets.filter(widget => (widget.proposed || restyled) && !widget.failed && widget.over > 3);
      for (const {spec, over, frame} of cut) {
        const text = w.tight(spec.options?.title || spec.module, over);
        lines.push(line('event', text), el('button', {className: 'stop', textContent: w.fix,
          onclick: () => this.ask(`${text} (${spec.id}, ${frame.clientWidth}×${frame.clientHeight} px)`)}));
      }
    }
    if (this.failure) lines.push(line('error', this.failure));
    // Somebody reading above is left where they are.
    const {scrollTop, scrollHeight, clientHeight} = this.log, end = scrollHeight - scrollTop - clientHeight < 40;
    this.log.replaceChildren(...lines);
    this.log.scrollTop = end ? this.log.scrollHeight : scrollTop;
    this.choice.hidden = !waiting;
    this.form.hidden = !data.ai;
    this.shots.hidden = !data.ai || !this.pictures.length;
    this.go.disabled = !!this.shrinking;
  }

  async send(message) {
    this.failure = '';
    try {
      return await this.hass.callWS(message);
    } catch (error) {
      this.failure = this.explain(error, this.w.unsent);
      this.openChat(true);
    }
  }

  ask(text, pictures = []) {
    this.openChat(true);
    return this.send({type: 'pult/ask', text, page: this.page,
      pictures: pictures.map(src => src.slice(src.indexOf(',') + 1)),
      screen: {width: this.stage.clientWidth, height: this.stage.clientHeight, window: this.window}});
  }

  async decide(what) {
    // One at a time: a second touch would undo one more, and there is no way back from that.
    if (this.deciding) return;
    this.deciding = true;
    await this.saving;
    const {seen} = this.data;
    if (what !== 'undo' || confirm(this.w.sureUndo)) {
      this.mine = null;
      await this.send({type: 'pult/decide', what, seen});
      // The next decision is about what is there after this one.
      await this.load();
    }
    this.deciding = false;
  }

  async save() {
    this.drawGrid();
    this.watch();
    const layout = structuredClone(this.view.layout);
    this.saves++;
    // One after another: each stands on the revision the one before it made.
    this.saving = this.saving.then(async () => {
      const base = this.data.revision;
      const saved = await this.send({type: 'pult/save', layout, base, more: this.mine === base});
      if (saved) {
        Object.assign(this.data, saved);
        this.mine = saved.revision;
      }
      this.saves--;
      this.load();
    });
    await this.saving;
  }
}

customElements.define('pult-panel', PultPanel);
