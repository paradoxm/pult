pult.module({
  title: {en: 'Graph', ru: 'График'},
  slots: {value: {domain: ['sensor', 'climate', 'number', 'input_number']}},
  css: `
    button { width: 100%; height: 100%; display: block; text-align: left; position: relative; }
    header { position: absolute; inset: 0 0 auto; display: flex; justify-content: space-between; gap: 8px; font-size: 17px; }
    header b { white-space: nowrap; font-style: italic; font-weight: 500; font-size: 22px; }
    header span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    svg { position: absolute; left: 0; bottom: 0; }
    text { font-size: 15px; fill: var(--dim); }`,
  setup(root, api) {
    root.innerHTML = '<button><header><span></span><b></b></header><svg></svg></button>';
    root.querySelector('button').onclick = () => api.more('value');
    let ctx, points = [], loaded = 0, seen;
    const draw = () => {
      const {value} = ctx, now = value?.attr.current_temperature ?? value?.num, goal = value?.attr.temperature;
      const unit = value?.attr.current_temperature != null ? '°' : value?.unit ? ` ${value.unit}` : '';
      root.querySelector('header span').textContent = `${ctx.options.title || value?.name || ''}, ${ctx.options.hours || 24} ${ctx.t('h', 'ч')}`;
      root.querySelector('header b').textContent = value?.ok && now != null ? `${ctx.fmt(now)}${unit}` : ctx.t('no signal', 'нет связи');
      const svg = root.querySelector('svg'), w = ctx.width, h = Math.max(40, ctx.height - 36);
      svg.setAttribute('width', w);
      svg.setAttribute('height', h);
      const line = now != null ? [...points, [Date.now(), now]] : points;
      if (line.length < 2) { svg.innerHTML = ''; return; }
      const values = line.map(point => point[1]).concat(goal ?? []);
      const low = Math.min(...values), span = Math.max(...values) - low || 1, start = line[0][0], time = line.at(-1)[0] - start || 1;
      const x = t => (t - start) / time * (w - 12), y = v => 16 + (1 - (v - low) / span) * (h - 28);
      const colour = ctx.options.color && /^--[a-z]+$/.test(ctx.options.color) ? ctx.options.color : '--ai';
      const path = 'M' + line.map(([t, v]) => `${x(t).toFixed(1)} ${y(v).toFixed(1)}`).join('L'), end = line.at(-1);
      svg.innerHTML = `<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="var(${colour})" stop-opacity=".28"/><stop offset="1" stop-color="var(${colour})" stop-opacity="0"/></linearGradient></defs>
        ${goal != null ? `<path d="M0 ${y(goal)}H${w}" stroke="var(--dim)" stroke-dasharray="1 6"/><text x="0" y="${y(goal) - 5}">${ctx.t('set', 'цель')} ${ctx.fmt(goal)}°</text>` : ''}
        <path d="${path}L${x(end[0])} ${h}L0 ${h}Z" fill="url(#g)"/>
        <path d="${path}" fill="none" stroke="var(${colour})" stroke-width="2.5" stroke-linejoin="round" style="filter:drop-shadow(0 0 6px var(${colour}))"/>
        <circle cx="${x(end[0])}" cy="${y(end[1])}" r="5" fill="var(--fg)"/>`;
    };
    return async next => {
      ctx = next;
      draw();
      if (ctx.value && (seen !== ctx.value.id || Date.now() - loaded > 300000)) {
        seen = ctx.value.id;
        loaded = Date.now();
        points = await api.history('value', ctx.options.hours || 24);
        draw();
      }
    };
  },
});
