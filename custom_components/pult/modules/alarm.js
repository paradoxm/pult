pult.module({
  title: {en: 'Alarm', ru: 'Охрана'},
  slots: {panel: {domain: ['alarm_control_panel']}},
  css: `
    #root { display: flex; flex-direction: column; justify-content: space-between; gap: 8px; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .name { font-size: 18px; }
    .main { flex: 1; display: flex; align-items: center; gap: 18px; min-height: 0; }
    .ring { flex: none; overflow: visible; }
    .ring text { font-style: italic; font-weight: 400; font-variant-numeric: tabular-nums; fill: var(--fg); }
    .read { flex: 1; display: flex; flex-direction: column; min-width: 0; }
    .word { font-style: italic; font-weight: 400; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sub { color: var(--dim); font-size: 18px; }
    .alarm .word { color: var(--alarm); text-shadow: 0 0 var(--glow) var(--alarm); }
    .armed .word { color: var(--ok); }
    .idle .word { color: var(--dim); }
    nav { display: flex; }
    nav button { flex: 1; min-height: 48px; white-space: nowrap; color: var(--dim); position: relative; }
    nav button::after { content: ''; position: absolute; left: 30%; right: 30%; bottom: 4px; height: var(--stroke); border-radius: 2px; background: var(--off); }
    nav button.on { color: var(--ok); }
    nav button.on::after { background: var(--ok); box-shadow: 0 0 var(--glow) var(--ok); }
    nav button:disabled:not(.on) { color: var(--off); }`,
  setup(root, api) {
    root.innerHTML = `<header><span class="name"></span></header>
      <div class="main"><svg class="ring" viewBox="0 0 100 100"></svg><div class="read"><b class="word"></b><span class="sub"></span></div></div>
      <nav><button data-do="alarm_arm_away" data-mode="armed_away" data-bit="2"></button><button data-do="alarm_arm_night" data-mode="armed_night" data-bit="4"></button><button data-do="alarm_disarm" data-mode="disarmed"></button></nav>`;
    const buttons = [...root.querySelectorAll('nav button')];
    buttons.forEach(b => { b.onclick = () => api.call('panel', b.dataset.do); });
    let ctx, ticker = null;

    const MODES = {
      armed_away: ['away', 'ушли'], armed_home: ['home', 'дома'], armed_night: ['night', 'ночь'],
      armed_vacation: ['vacation', 'отпуск'], armed_custom_bypass: ['custom', 'выборочно'],
    };
    const since = value => typeof value === 'number' ? value : Date.parse(value);

    // Seconds left in a delay, or null when the panel does not tell how long the delay is.
    const left = p => {
      const total = Number(p.attr.remaining ?? p.attr.delay ?? p.attr.delay_time ?? p.attr.arming_time ?? ctx.options.delay);
      const start = since(p.changed);
      if (!(total > 0) || !Number.isFinite(start)) return null;
      return {total, rest: Math.max(0, total - (Date.now() - start) / 1000)};
    };

    const draw = () => {
      const p = ctx.panel, t = ctx.t, s = p?.ok ? p.state : null;
      const counting = s === 'arming' || s === 'pending';
      const armed = s?.startsWith('armed_');
      const features = Number(p?.attr.supported_features) || 0;

      root.querySelector('.name').textContent = ctx.options.title || p?.name || '';

      let word, sub = '';
      if (!p?.ok) word = t('no signal', 'нет связи');
      else if (s === 'disarmed') word = t('Disarmed', 'Снята');
      else if (armed) { word = t('Armed', 'Под охраной'); sub = MODES[s] ? t(...MODES[s]) : ''; }
      else if (s === 'arming') { word = t('Arming', 'Ставится'); const n = MODES[p.attr.next_state]; sub = n ? t(...n) : ''; }
      else if (s === 'pending') { word = t('Entry delay', 'Задержка'); sub = t('disarm now', 'снимите охрану'); }
      else if (s === 'triggered') word = t('Alarm', 'Тревога');
      else if (s === 'disarming') word = t('Disarming', 'Снимается');
      else word = s;
      root.querySelector('.word').textContent = word;
      root.querySelector('.sub').textContent = sub;
      root.classList.toggle('alarm', s === 'triggered' || s === 'pending');
      root.classList.toggle('armed', !!armed);
      root.classList.toggle('idle', !p?.ok || s === 'disarmed');

      // Sizes: room left after the header and the row of buttons.
      const free = ctx.height - 96;
      const ring = ctx.width < 250 ? 0 : Math.min(free, ctx.width * .4);
      const svg = root.querySelector('.ring');
      svg.style.display = ring < 56 ? 'none' : '';
      svg.setAttribute('width', ring);
      svg.setAttribute('height', ring);
      const big = root.querySelector('.word');
      api.fit(big, Math.max(20, Math.min(48, free * .45)));
      root.querySelector('.sub').style.display = free < 60 ? 'none' : '';

      // The ring: a broken dim ring when off, a full one when armed, a shrinking arc with a marker in a delay.
      const R = 42, C = 2 * Math.PI * R, colour = s === 'triggered' || s === 'pending' ? '--alarm' : armed ? '--ok' : '--fg';
      const glow = `filter="drop-shadow(0 0 3px var(${colour}))"`;
      let out = `<circle cx="50" cy="50" r="${R}" fill="none" stroke="var(--off)" stroke-width="3"${!p?.ok || s === 'disarmed' ? ` stroke-dasharray="${C / 12 - 4} 4"` : ''}/>`;
      const timing = counting ? left(p) : null;
      if (counting && timing) {
        const part = timing.rest / timing.total, a = -Math.PI / 2 + part * 2 * Math.PI;
        out += `<circle cx="50" cy="50" r="${R}" fill="none" stroke="var(${colour})" stroke-width="3" stroke-linecap="round" stroke-dasharray="${part * C} ${C}" transform="rotate(-90 50 50)" ${glow}/>`;
        out += `<circle cx="${50 + R * Math.cos(a)}" cy="${50 + R * Math.sin(a)}" r="6" fill="var(${colour})" ${glow}/>`;
        out += `<text x="50" y="50" text-anchor="middle" dominant-baseline="central" font-size="34"></text>`;
      } else if (counting) {
        out += `<circle cx="50" cy="50" r="${R}" fill="none" stroke="var(${colour})" stroke-width="3" stroke-dasharray="${C / 12 - 4} 4" ${glow}/>`;
      } else if (armed || s === 'triggered') {
        out += `<circle cx="50" cy="50" r="${R}" fill="none" stroke="var(${colour})" stroke-width="3" ${glow}/>`;
        out += s === 'triggered'
          ? `<path d="M50 28v28" stroke="var(--alarm)" stroke-width="7" stroke-linecap="round" ${glow}/><circle cx="50" cy="70" r="4.5" fill="var(--alarm)"/>`
          : `<circle cx="50" cy="50" r="12" fill="var(--ok)" ${glow}/>`;
      }
      svg.innerHTML = out;
      if (timing) svg.querySelector('text').textContent = Math.ceil(timing.rest);

      // Buttons: only the modes the panel supports, the current one marked by colour and a lit bar.
      buttons.forEach(b => {
        const bit = Number(b.dataset.bit);
        b.hidden = bit > 0 && !(features & bit);
        b.textContent = b.dataset.do === 'alarm_arm_away' ? t('Away', 'Ушли') : b.dataset.do === 'alarm_arm_night' ? t('Night', 'Ночь') : t('Disarm', 'Снять');
        b.style.fontSize = ctx.width < 250 ? '15px' : '18px';
        b.classList.toggle('on', s === b.dataset.mode && !!bit);
        b.disabled = !p?.ok || s === b.dataset.mode;
      });

      // A delay counts down on screen only while it lasts.
      if (timing && !ticker) ticker = setInterval(draw, 250);
      if (!timing && ticker) { clearInterval(ticker); ticker = null; }
    };

    return next => { ctx = next; draw(); };
  },
});
