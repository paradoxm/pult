pult.module({
  title: {en: 'Robot vacuum', ru: 'Робот-пылесос'},
  slots: {robot: {domain: ['vacuum']}, battery: {domain: ['sensor'], optional: true}},
  css: `
    #root { display: flex; align-items: center; gap: 22px; height: 100%; }
    .gauge { position: relative; flex: none; }
    .gauge svg { width: 100%; height: 100%; overflow: visible; }
    .gauge path { fill: none; stroke-width: var(--stroke); stroke-linecap: round; }
    .track { stroke: var(--off); } .level { stroke: var(--fg); }
    .dot { fill: var(--fg); filter: drop-shadow(0 0 calc(var(--glow) / 2) var(--fg)); }
    .gauge b { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-style: italic; font-weight: 300; }
    .gauge small { font-size: 14px; color: var(--dim); margin-left: 2px; font-style: normal; }
    .side { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
    .name { font-size: 16px; line-height: 1.25; color: var(--dim); }
    .state { font-style: italic; font-weight: 400; line-height: 1.25; }
    .name, .state { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .state.err { color: var(--alarm); }
    .keys { display: flex; gap: 6px; margin-left: -12px; }
    .keys button { width: 48px; height: 48px; display: grid; place-items: center; }
    .keys svg { width: 26px; height: 26px; fill: var(--fg); }
    .keys button:disabled svg { fill: var(--off); }`,
  setup(root, api) {
    root.innerHTML = `<div class="gauge"><svg viewBox="0 0 100 100"><path class="track" d="M18.9 81.1A44 44 0 1 1 81.1 81.1" pathLength="100"/>
      <path class="level" d="M18.9 81.1A44 44 0 1 1 81.1 81.1" pathLength="100"/><circle class="dot" r="4.5"/></svg><b><span></span><small>%</small></b></div>
      <div class="side"><div class="name"></div><div class="state"></div><div class="keys">
      <button data-s="start"><svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg></button>
      <button data-s="pause"><svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg></button>
      <button data-s="return_to_base"><svg viewBox="0 0 24 24"><path d="M12 3 2 12h3v8h5v-5h4v5h5v-8h3z"/></svg></button></div></div>`;
    const $ = s => root.querySelector(s), keys = root.querySelectorAll('button');
    const bits = {start: 8192, pause: 4, return_to_base: 16};
    keys.forEach(key => { key.onclick = () => api.call('robot', key.dataset.s); });
    const words = {cleaning: ['Cleaning', 'Убирает'], docked: ['Docked', 'На базе'], paused: ['Paused', 'На паузе'],
      idle: ['Idle', 'Ждёт'], returning: ['Going home', 'Едет на базу'], error: ['Error', 'Ошибка']};
    return ctx => {
      const {robot, battery} = ctx, ok = !!robot?.ok, st = robot?.state;
      const raw = battery?.ok && battery.num != null ? battery.num : robot?.attr?.battery_level;
      const pct = ok && raw != null && raw !== '' && isFinite(raw) ? Math.max(0, Math.min(100, Math.round(+raw))) : null;
      const compact = ctx.width < 250 || ctx.height < 140;
      const size = Math.max(0, Math.min(ctx.height - 16, ctx.width * 0.42));
      const gauge = $('.gauge');
      gauge.hidden = compact || pct == null;
      gauge.style.width = gauge.style.height = size + 'px';
      if (pct != null) {
        $('.level').style.strokeDasharray = `${pct} 100`;
        const a = (135 + 2.7 * pct) * Math.PI / 180, dot = $('.dot');
        dot.setAttribute('cx', 50 + 44 * Math.cos(a)); dot.setAttribute('cy', 50 + 44 * Math.sin(a));
        root.querySelectorAll('.gauge path').forEach(path => { path.style.strokeWidth = `calc(var(--stroke) * ${100 / Math.max(size, 1)})`; });
        $('.gauge span').textContent = pct;
        $('.gauge b').style.fontSize = Math.round(size * 0.3) + 'px';
      }
      const name = ctx.options.title || robot?.name || '';
      $('.name').textContent = compact && pct != null ? `${name}, ${pct} %` : name;
      const w = words[st], state = $('.state');
      state.textContent = !ok ? ctx.t('no signal', 'нет связи') : w ? ctx.t(w[0], w[1]) : st;
      state.classList.toggle('err', ok && st === 'error');
      api.fit(state, Math.round(Math.max(18, Math.min(46, ctx.height * 0.24))));
      const feats = +robot?.attr?.supported_features || 0;
      const allowed = {start: st !== 'cleaning', pause: st === 'cleaning' || st === 'returning', return_to_base: st !== 'docked' && st !== 'returning'};
      const labels = {start: st === 'paused' ? ctx.t('Continue', 'Продолжить') : ctx.t('Start', 'Начать'),
        pause: ctx.t('Pause', 'Пауза'), return_to_base: ctx.t('Go home', 'На базу')};
      let shown = 0;
      keys.forEach(key => {
        const s = key.dataset.s;
        key.hidden = !(feats & bits[s]); shown += !key.hidden;
        key.disabled = !ok || !allowed[s];
        key.ariaLabel = labels[s];
      });
      $('.keys').hidden = !shown || ctx.height < 100;
    };
  },
});
