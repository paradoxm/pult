pult.module({
  title: {en: 'Light', ru: 'Свет'},
  slots: {light: {domain: ['light']}},
  css: `
    svg { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: pan-y; cursor: pointer; }
    .grip { position: absolute; width: 52px; height: 52px; margin: -26px; border-radius: 50%; touch-action: none; cursor: pointer; }
    #root { position: relative; }
    .read { position: absolute; inset: auto 0 2%; text-align: center; pointer-events: none; }
    .num { font-style: italic; font-weight: 400; line-height: .95; font-variant-numeric: tabular-nums; }
    .num i { font-size: .42em; color: var(--light); margin-left: .12em; }
    .word .num i { display: none; }
    .word .num { font-size: 40px !important; color: var(--dim); }
    .name { font-size: 18px; }`,
  setup(root, api) {
    root.innerHTML = `<svg role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="100"></svg><div class="grip"></div>
      <div class="read"><div class="num"><span></span><i>%</i></div><div class="name"></div></div>`;
    const svg = root.querySelector('svg'), grip = root.querySelector('.grip');
    let ctx, drag = null, geo, held;
    const dims = () => (ctx.light?.attr.supported_color_modes || []).some(mode => mode !== 'onoff');
    const level = () => {
      if (drag !== null) return drag;
      if (!ctx.light?.on) return 0;
      return dims() ? Math.round((ctx.light.attr.brightness ?? 255) / 2.55) : 100;
    };
    const set = value => {
      if (!ctx.light?.ok) return;
      if (!dims()) api.call('light', value === 100 || value > level() ? 'turn_on' : 'turn_off');
      else if (value < 1) api.call('light', 'turn_off');
      else api.call('light', 'turn_on', {brightness_pct: value});
      held = value;
    };
    const draw = () => {
      const {width: w, height: h} = ctx, ok = ctx.light?.ok;
      const r = Math.min(w / 2 - 20, (h - 24) / 1.25), cx = w / 2, cy = r + 18 + Math.max(0, h - 18 - r * 1.5) / 2, value = level();
      geo = {cx, cy, r};
      const at = (part, radius) => {
        const a = Math.PI * (1.08 - 1.16 * part) ;
        return [cx + radius * Math.cos(a), cy - radius * Math.sin(a)];
      };
      const arc = (from, to, radius) => {
        const [x1, y1] = at(from, radius), [x2, y2] = at(to, radius);
        return `M${x1} ${y1}A${radius} ${radius} 0 ${1.16 * (to - from) > 1 ? 1 : 0} 1 ${x2} ${y2}`;
      };
      const count = 56;
      let out = `<path d="${arc(0, 1, r)}" fill="none" stroke="var(--off)"/>`;
      for (let i = 0; i <= count; i++) {
        const lit = ok && value > 0 && i / count <= value / 100;
        const [x1, y1] = at(i / count, r - 8), [x2, y2] = at(i / count, r - 8 - r * .13);
        out += `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="var(${lit ? '--light' : '--off'})" stroke-width="${Math.max(3, r / 42)}"/>`;
      }
      if (ok) {
        const [x, y] = at(value / 100, r);
        if (value) out += `<path d="${arc(0, value / 100, r)}" fill="none" stroke="var(--light)" stroke-width="var(--stroke)" style="filter:drop-shadow(0 0 var(--glow) var(--light))"/>`;
        out += `<circle cx="${x}" cy="${y}" r="7" fill="${value ? 'var(--fg)' : 'var(--bg)'}" stroke="var(--fg)" stroke-width="2"/>`;
        grip.style.left = `${x}px`;
        grip.style.top = `${y}px`;
      }
      grip.hidden = !ok || !dims();
      svg.innerHTML = out;
      const name = ctx.options.title || ctx.light?.name || '';
      svg.setAttribute('aria-label', name);
      svg.setAttribute('aria-valuenow', value);
      root.querySelector('.name').textContent = name;
      const read = root.querySelector('.read'), words = !ok || !value || !dims();
      read.classList.toggle('word', words);
      read.style.bottom = `${Math.max(h * .02, h - cy - r * .5)}px`;
      root.querySelector('.num').style.fontSize = `${Math.min(r * .66, 170)}px`;
      root.querySelector('.num span').textContent = !ok ? ctx.t('no signal', 'нет связи') : !value ? ctx.t('off', 'выкл') : dims() ? value : ctx.t('on', 'вкл');
    };
    const read = event => {
      const a = Math.atan2(geo.cy - event.clientY, event.clientX - geo.cx) / Math.PI;
      const part = (1.08 - (a < -.5 ? a + 2 : a)) / 1.16;
      return Math.round(Math.min(1, Math.max(0, part)) * 100);
    };
    let start;
    root.onpointerdown = event => {
      if (!ctx.light?.ok) return;
      start = [event.clientX, event.clientY];
      const far = Math.hypot(event.clientX - geo.cx, event.clientY - geo.cy);
      root.setPointerCapture(event.pointerId);
      if (dims() && far > geo.r * .72) { drag = read(event); draw(); }
    };
    root.onpointermove = event => { if (drag !== null) { drag = read(event); draw(); } };
    root.onpointerup = event => {
      if (!start) return;
      if (drag !== null) set(drag);
      else if (Math.hypot(event.clientX - start[0], event.clientY - start[1]) < 10) api.call('light', 'toggle');
      // Shown until the light answers, so that the arc does not jump back.
      const kept = drag;
      start = null;
      if (kept !== null) setTimeout(() => { if (drag === kept) { drag = null; draw(); } }, 1500);
    };
    root.onpointercancel = () => { start = drag = null; draw(); };
    svg.onkeydown = event => {
      const by = {ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5}[event.key];
      if (by) set(Math.min(100, Math.max(0, level() + by)));
      if (event.key === 'Enter' || event.key === ' ') api.call('light', 'toggle');
    };
    return next => {
      ctx = next;
      if (!start && held !== undefined && drag === held) { drag = null; held = undefined; }
      draw();
    };
  },
});
