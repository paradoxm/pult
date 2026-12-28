pult.module({
  title: {en: 'Climate', ru: 'Тепло'},
  slots: {climate: {domain: ['climate']}},
  css: `
    #root { display: flex; flex-direction: column; justify-content: space-between; }
    header, .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .name { font-size: 18px; } .mode { color: var(--dim); font-size: 16px; }
    .now { font-style: italic; font-weight: 400; line-height: 1; font-variant-numeric: tabular-nums; }
    .set { display: flex; align-items: center; } .set b { font-style: italic; font-weight: 500; font-size: 24px; min-width: 62px; text-align: center; }
    .set button { font-size: 26px; font-weight: 300; }`,
  setup(root, api) {
    root.innerHTML = `<header><span class="name"></span><span class="mode"></span></header>
      <div class="row"><div class="now"></div><div class="set"><button>−</button><b></b><button>+</button></div></div><svg></svg>`;
    const [less, more] = root.querySelectorAll('button');
    let ctx, target = null, timer;
    const change = sign => {
      const {climate} = ctx, a = climate.attr, step = a.target_temp_step || .5;
      target = Math.min(a.max_temp ?? 35, Math.max(a.min_temp ?? 5, (target ?? a.temperature) + sign * step));
      draw();
      // One command after a run of taps, not one for each.
      clearTimeout(timer);
      const temperature = target;
      timer = setTimeout(() => { api.call('climate', 'set_temperature', {temperature}); timer = setTimeout(() => { target = null; draw(); }, 4000); }, 700);
    };
    less.onclick = () => change(-1);
    more.onclick = () => change(1);
    const draw = () => {
      const {climate} = ctx, a = climate?.attr || {}, now = a.current_temperature, goal = target ?? a.temperature;
      const active = climate?.ok && climate.state !== 'off';
      const cooling = a.hvac_action === 'cooling' || climate?.state === 'cool';
      less.ariaLabel = ctx.t('Cooler', 'Холоднее');
      more.ariaLabel = ctx.t('Warmer', 'Теплее');
      less.disabled = more.disabled = !active || goal == null;
      root.querySelector('.name').textContent = ctx.options.title || climate?.name || '';
      root.querySelector('.mode').textContent = !climate?.ok ? ctx.t('no signal', 'нет связи') : !active ? ctx.t('off', 'выключено')
        : a.hvac_action === 'heating' ? ctx.t('heating', 'греет') : cooling ? ctx.t('cooling', 'охлаждает') : ctx.t('holding', 'держит');
      const big = root.querySelector('.now');
      big.textContent = now == null ? '–' : `${ctx.fmt(now)}°`;
      big.style.fontSize = `${Math.min(76, ctx.height * .38, ctx.width * .2)}px`;
      root.querySelector('.set b').textContent = goal == null ? '–' : `${ctx.fmt(goal)}°`;
      const svg = root.querySelector('svg'), w = ctx.width, h = 30, count = Math.floor(w / 17), low = (goal ?? now ?? 20) - 4, high = low + 5.5;
      const place = value => Math.min(1, Math.max(0, (value - low) / (high - low)));
      svg.setAttribute('width', w);
      svg.setAttribute('height', h);
      let out = '';
      for (let i = 0; i < count; i++) {
        const part = (i + .5) / count, x = i * w / count + 2, mark = goal != null && Math.floor(place(goal) * count) === i;
        const colour = !active ? '--off' : mark ? '--fg' : now != null && part <= place(now) ? (cooling ? '--cool' : '--heat') : '--off';
        out += `<path d="M${x} 4l9 11l-9 11" fill="none" stroke="var(${colour})" stroke-width="${mark ? 5 : 3}"/>`;
      }
      svg.innerHTML = out;
    };
    return next => {
      ctx = next;
      if (target !== null && ctx.climate?.attr.temperature === target) target = null;
      draw();
    };
  },
});
