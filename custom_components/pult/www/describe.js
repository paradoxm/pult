// Automations of Home Assistant in words. Whatever has no words here is shown as it is written, never guessed.
const T = {
  en: {after: 'after', before: 'before', above: 'above', below: 'below', at: 'At', for: 'for', wait: 'Wait', until: 'Wait until', most: 'at most', only: 'Go on only if', if: 'If', then: 'then', else: 'otherwise', times: n => `Repeat ${n} times`, together: 'At the same time', stop: 'Finish', and: 'and', or: 'or', not: 'not', enters: 'comes to', leaves: 'leaves', sunset: 'The sun sets', sunrise: 'The sun rises', dusk: 'After sunset', day: 'After sunrise', start: 'Home Assistant starts', from: 'from', changes: 'changes', any: 'or', scene: 'Scene', event: 'Event', off: '(turned off)', elif: 'Otherwise, if', give: 'and go no further without it', by: 'it began with', hourly: 'Every hour at', sunrises: 'before sunrise', sunsets: 'before sunset', every: 'Every', except: 'except', keep: 'Remember', answer: 'the answer is kept as', while: 'while', till: 'until', each: 'for each of', repeated: 'Repeat', earlier: 'earlier', later: 'later', verbs: {turn_on: 'Turn on', turn_off: 'Turn off', toggle: 'Toggle', open_cover: 'Open', close_cover: 'Close', stop_cover: 'Stop', open_valve: 'Open', close_valve: 'Close', lock: 'Lock', unlock: 'Unlock', open: 'Open', press: 'Press', alarm_disarm: 'Disarm', alarm_arm_home: 'Arm, somebody is home', alarm_arm_away: 'Arm, nobody is home', alarm_arm_night: 'Arm for the night'}, units: {days: 'd', hours: 'h', minutes: 'min', seconds: 's'}},
  ru: {after: 'после', before: 'до', above: 'выше', below: 'ниже', at: 'В', for: 'в течение', wait: 'Подождать', until: 'Подождать, пока', most: 'не дольше', only: 'Дальше, только если', if: 'Если', then: 'то', else: 'иначе', times: n => `Повторить, раз: ${n}`, together: 'Одновременно', stop: 'Закончить', and: 'и', or: 'или', not: 'не', enters: 'приходит в', leaves: 'уходит из', sunset: 'Солнце садится', sunrise: 'Солнце встаёт', dusk: 'После заката', day: 'После рассвета', start: 'Home Assistant запустился', from: 'из', changes: 'меняется', any: 'или', scene: 'Сцена', event: 'Событие', off: '(выключено)', elif: 'Иначе, если', give: 'без этого дальше не идти', by: 'началось с', hourly: 'Каждый час в', sunrises: 'до рассвета', sunsets: 'до заката', every: 'Каждые', except: 'кроме', keep: 'Запомнить', answer: 'ответ запомнить как', while: 'пока', till: 'до тех пор, пока не станет', each: 'для каждого из', repeated: 'Повторять', earlier: 'раньше', later: 'позже', verbs: {turn_on: 'Включить', turn_off: 'Выключить', toggle: 'Переключить', open_cover: 'Открыть', close_cover: 'Закрыть', stop_cover: 'Остановить', open_valve: 'Открыть', close_valve: 'Закрыть', lock: 'Запереть', unlock: 'Отпереть', open: 'Открыть', press: 'Нажать', alarm_disarm: 'Снять с охраны', alarm_arm_home: 'Поставить на охрану, дома кто-то есть', alarm_arm_away: 'Поставить на охрану, дома никого', alarm_arm_night: 'Поставить на охрану на ночь'}, units: {days: 'д', hours: 'ч', minutes: 'мин', seconds: 'с'}},
};
const list = value => [value ?? []].flat();
const template = value => typeof value === 'string' && value.includes('{');
const known = (object, ...keys) => Object.keys(object).every(key => ['id', 'alias', 'enabled', ...keys].includes(key));

/** `triggers` are those of the automation told about: its conditions may ask which of them it was. */
export const describe = (hass, lang, localize = () => '', triggers = []) => {
  const t = T[lang];
  const raw = value => ({raw: JSON.stringify(value, null, 1)});
  const name = id => hass.states[id]?.attributes.friendly_name || id;
  const names = ids => list(ids).map(name).join(', ');
  const word = (id, state) => {
    const now = hass.states[id];
    return now && hass.formatEntityState?.(now, String(state)) || String(state);
  };
  const time = value => {
    if (template(value)) return value;
    let parts = value;
    if (typeof value !== 'object') {
      const [seconds = 0, minutes = 0, hours = 0] = String(value).split(':').map(Number).reverse();
      parts = {hours, minutes, seconds};
      if (!String(value).includes(':')) parts = {hours: Math.floor(value / 3600), minutes: Math.floor(value % 3600 / 60), seconds: value % 60};
    }
    return Object.entries(t.units).filter(([unit]) => template(parts[unit]) || +parts[unit]).map(([unit, short]) => `${template(parts[unit]) ? parts[unit] : +parts[unit]} ${short}`).join(' ') || `0 ${t.units.seconds}`;
  };
  const during = value => (value ? ` ${t.for} ${time(value)}` : '');
  const limits = ({above, below}) => [above !== undefined && `${t.above} ${name(above)}`, below !== undefined && `${t.below} ${name(below)}`].filter(Boolean).join(` ${t.and} `);
  const limit = one => (one.timeout ? `, ${t.most} ${time(one.timeout)}` : '') + (one.continue_on_timeout === false ? `, ${t.give}` : '');
  const target = action => {
    const {entity_id, area_id, device_id, floor_id, label_id} = {...action.data, ...action.target, ...action.entity_id && {entity_id: action.entity_id}};
    return [
      ...list(entity_id).map(name), ...list(area_id).map(id => hass.areas?.[id]?.name || id), ...list(floor_id).map(id => hass.floors?.[id]?.name || id),
      ...list(device_id).map(id => hass.devices?.[id]?.name_by_user || hass.devices?.[id]?.name || id), ...list(label_id),
    ].join(', ');
  };
  const offset = value => {
    if (!value) return '';
    const early = String(value).startsWith('-');
    return `, ${time(String(value).replace(/^[-+]/, ''))} ${early ? t.earlier : t.later}`;
  };

  const marked = tell => one => {
    const part = tell(one);
    return one.enabled === false && !part.raw ? {...part, text: `${t.off} ${part.text}`} : part;
  };

  const trigger = marked(one => {
    const kind = one.trigger || one.platform, base = ['trigger', 'platform'];
    if (kind === 'state' && known(one, ...base, 'entity_id', 'to', 'from', 'not_to', 'not_from', 'for')) {
      const [first] = list(one.entity_id), say = states => list(states).map(state => word(first, state)).join(` ${t.any} `);
      const but = states => (states === undefined ? '' : ` (${t.except} ${say(states)})`);
      const to = (one.to === undefined || one.to === null ? t.changes : say(one.to)) + but(one.not_to);
      return {text: `${names(one.entity_id)}: ${one.from || one.not_from ? `${one.from ? say(one.from) : '…'}${but(one.not_from)} → ` : ''}${to}${during(one.for)}`};
    }
    if (kind === 'numeric_state' && known(one, ...base, 'entity_id', 'above', 'below', 'for')) return {text: `${names(one.entity_id)} ${limits(one)}${during(one.for)}`};
    if (kind === 'time' && known(one, ...base, 'at') && list(one.at).every(at => typeof at === 'string')) return {text: `${t.at} ${list(one.at).map(at => (at.includes(':') ? at.replace(/^(\d+:\d+):00$/, '$1') : name(at))).join(', ')}`};
    if (kind === 'sun' && known(one, ...base, 'event', 'offset')) return {text: (one.event === 'sunset' ? t.sunset : t.sunrise) + offset(one.offset)};
    if (kind === 'zone' && known(one, ...base, 'entity_id', 'zone', 'event')) return {text: `${names(one.entity_id)} ${one.event === 'leave' ? t.leaves : t.enters} ${name(one.zone)}`};
    if (kind === 'time_pattern' && known(one, ...base, 'hours', 'minutes', 'seconds')) {
      const [unit, ...rest] = Object.keys(t.units).filter(unit => one[unit] !== undefined), step = String(one[unit]);
      if (unit === 'minutes' && !rest.length && /^\d+$/.test(step)) return {text: `${t.hourly} :${step.padStart(2, '0')}`};
      if (rest.every(unit => +one[unit] === 0) && /^\/\d+$/.test(step)) return {text: `${t.every} ${step.slice(1)} ${t.units[unit]}`};
    }
    if (kind === 'template' && known(one, ...base, 'value_template', 'for')) return {text: one.value_template + during(one.for)};
    if (kind === 'event' && known(one, ...base, 'event_type', 'event_data')) return {text: `${t.event} ${list(one.event_type).join(', ')}${one.event_data ? ` ${JSON.stringify(one.event_data)}` : ''}`};
    if (kind === 'homeassistant' && one.event === 'start') return {text: t.start};
    return raw(one);
  });

  const condition = marked(one => {
    if (template(one)) return {text: one};
    if (one.condition === 'template' && known(one, 'condition', 'value_template')) return {text: one.value_template};
    for (const [kind, joint] of [['and', t.and], ['or', t.or], ['not', t.or]]) {
      const inner = one.condition === kind ? one.conditions : one[kind];
      if (!inner) continue;
      const parts = list(inner).map(condition);
      if (parts.some(part => part.raw)) return raw(one);
      const text = parts.map(part => part.text).join(` ${joint} `);
      return {text: kind === 'not' ? `${t.not} (${text})` : parts.length > 1 ? `(${text})` : text};
    }
    const kind = one.condition;
    if (kind === 'trigger' && known(one, 'condition')) {
      const which = list(one.id).map(id => triggers.find((it, i) => String(it.id ?? i) === String(id))).map(it => it && trigger(it).text);
      return which.every(Boolean) ? {text: `${t.by}: ${which.join(` ${t.any} `)}`} : raw(one);
    }
    if (kind === 'state' && one.attribute && known(one, 'condition', 'entity_id', 'attribute', 'state', 'for')) return {text: `${names(one.entity_id)}, ${one.attribute}: ${list(one.state).join(` ${t.any} `)}${during(one.for)}`};
    if (kind === 'state' && known(one, 'condition', 'entity_id', 'state', 'for')) {
      const [first] = list(one.entity_id);
      return {text: `${names(one.entity_id)}: ${list(one.state).map(state => word(first, state)).join(` ${t.any} `)}${during(one.for)}`};
    }
    if (kind === 'numeric_state' && known(one, 'condition', 'entity_id', 'above', 'below')) return {text: `${names(one.entity_id)} ${limits(one)}`};
    if (kind === 'time' && known(one, 'condition', 'after', 'before', 'weekday')) {
      const day = key => new Date(Date.UTC(2024, 0, 1 + ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(key))).toLocaleDateString(lang, {weekday: 'short', timeZone: 'UTC'});
      const hour = at => (at.includes(':') ? at.replace(/^(\d+:\d+):00$/, '$1') : name(at));
      return {text: [one.after && `${t.after} ${hour(one.after)}`, one.before && `${t.before} ${hour(one.before)}`, list(one.weekday).map(day).join(', ')].filter(Boolean).join(' ')};
    }
    if (kind === 'sun' && known(one, 'condition', 'after', 'after_offset', 'before', 'before_offset')) {
      return {text: [one.after && (one.after === 'sunset' ? t.dusk : t.day) + offset(one.after_offset), one.before && (one.before === 'sunset' ? t.sunsets : t.sunrises) + offset(one.before_offset)].filter(Boolean).join(` ${t.and} `)};
    }
    if (kind === 'zone' && known(one, 'condition', 'entity_id', 'zone')) return {text: `${names(one.entity_id)}: ${list(one.zone).map(name).join(` ${t.any} `)}`};
    return raw(one);
  });

  const action = marked(one => {
    if (template(one) || typeof one !== 'object') return raw(one);
    const service = one.action || one.service;
    // What is said must be all of it.
    if (typeof service === 'string' && known(one, 'action', 'service', 'target', 'data', 'entity_id', 'metadata', 'continue_on_error', 'response_variable')) {
      const [domain, verb] = service.split('.');
      // The words of Home Assistant itself for these are clumsy.
      const said = t.verbs[verb] || localize(`component.${domain}.services.${verb}.name`) || hass.services?.[domain]?.[verb]?.name || service;
      const more = Object.entries(one.data || {}).filter(([key]) => !['entity_id', 'area_id', 'device_id', 'floor_id', 'label_id'].includes(key))
        .map(([key, value]) => `${localize(`component.${domain}.services.${verb}.fields.${key}.name`) || key}: ${typeof value === 'object' ? JSON.stringify(value) : value}`);
      return {text: `${said}: ${[target(one), ...more].filter(Boolean).join(', ')}`.replace(/: $/, '') + (one.response_variable ? `, ${t.answer} ${one.response_variable}` : '')};
    }
    if ('delay' in one) return {text: `${t.wait} ${time(one.delay)}`};
    if (one.wait_template) return {text: `${t.until} ${one.wait_template}${limit(one)}`};
    if (one.variables) return {text: `${t.keep}: ${Object.entries(one.variables).map(([key, value]) => `${key} = ${typeof value === 'string' ? value : JSON.stringify(value)}`).join('; ')}`};
    if (one.wait_for_trigger) {
      const parts = list(one.wait_for_trigger).map(trigger);
      return parts.some(part => part.raw) ? raw(one) : {text: `${t.until} ${parts.map(part => part.text).join(` ${t.any} `)}${limit(one)}`};
    }
    if (one.condition || one.and || one.or || one.not) {
      const inner = condition(one);
      return inner.raw ? inner : {text: `${t.only} ${inner.text}`};
    }
    const steps = value => list(value).map(action);
    const all = value => list(value).map(condition);
    const when = value => {
      const parts = all(value);
      return parts.some(part => part.raw) ? null : parts.map(part => part.text).join(` ${t.and} `);
    };
    if (one.if && when(one.if)) return {text: `${t.if} ${when(one.if)}, ${t.then}`, steps: steps(one.then), ...one.else && {other: t.else, others: steps(one.else)}};
    if (one.choose && list(one.choose).every(choice => when(choice.conditions))) {
      return {text: '', steps: [...list(one.choose).map((choice, i) => ({text: `${i ? t.elif : t.if} ${when(choice.conditions)}, ${t.then}`, steps: steps(choice.sequence)})), ...one.default ? [{text: t.else, steps: steps(one.default)}] : []]};
    }
    if (one.repeat) {
      const {count, while: during, until, for_each: each, sequence} = one.repeat;
      const text = count ? t.times(count) : each ? `${t.repeated} ${t.each} ${JSON.stringify(each)}` : when(during || until) && `${t.repeated} ${during ? t.while : t.till} ${when(during || until)}`;
      if (text) return {text, steps: steps(sequence)};
    }
    if (one.parallel) return {text: t.together, steps: steps(one.parallel)};
    if (one.sequence) return {text: '', steps: steps(one.sequence)};
    if (one.scene) return {text: `${t.scene}: ${name(one.scene)}`};
    if ('stop' in one) return {text: `${t.stop}${one.stop ? `: ${one.stop}` : ''}`};
    return raw(one);
  });

  return {trigger, condition, action};
};

/** The domains whose words are needed to tell about it. */
export const domains = value => {
  const found = new Set();
  JSON.stringify(value, (key, inner) => {
    if (['action', 'service'].includes(key) && typeof inner === 'string' && inner.includes('.')) found.add(inner.split('.')[0]);
    return inner;
  });
  return [...found];
};
