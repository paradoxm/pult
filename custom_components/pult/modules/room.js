pult.module({
  title: {en: 'Room light', ru: 'Свет в комнате'},
  slots: {light: {domain: ['light', 'switch']}},
  css: `
    button { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
    .dial { position: relative; }
    .dial span { position: absolute; inset: auto 0 0; font-size: 17px; }
    .name { font-size: 17px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .off { color: var(--dim); }`,
  setup(root, api) {
    root.innerHTML = '<button><div class="dial"><svg></svg><span></span></div><div class="name"></div></button>';
    const button = root.querySelector('button'), svg = root.querySelector('svg');
    button.onclick = () => api.call('light', 'toggle');
    return ctx => {
      const {light} = ctx, on = light?.ok && light.on, bright = light?.attr.brightness;
      const part = on ? (bright ? bright / 255 : 1) : 0;
      const r = Math.max(24, Math.min(ctx.width / 2 - 22, ctx.height - 62)), w = 2 * r + 36, h = r + 20;
      svg.setAttribute('width', w);
      svg.setAttribute('height', h);
      const at = p => [w / 2 - r * Math.cos(Math.PI * p), r + 16 - r * Math.sin(Math.PI * p)];
      const [x, y] = at(part);
      const line = (to, colour, width) => `<path d="M${at(0)}A${r} ${r} 0 0 1 ${to}" fill="none" stroke="var(${colour})" stroke-width="${width}"`;
      svg.innerHTML = line(at(1), '--off', 1) + (light?.ok ? '/>' : ' stroke-dasharray="3 7"/>')
        + (on ? line([x, y], '--light', 3) + ' style="filter:drop-shadow(0 0 var(--glow) var(--light))"/>' : '')
        + (light?.ok ? Array.from({length: 17}, (_, i) => {
          const a = Math.PI * i / 16, c = Math.cos(a), n = Math.sin(a), lit = on && i / 16 <= part;
          return `<path d="M${w / 2 - (r - 6) * c} ${r + 16 - (r - 6) * n}L${w / 2 - (r - 13) * c} ${r + 16 - (r - 13) * n}" stroke="var(${lit ? '--light' : '--off'})" stroke-width="2.5"/>`;
        }).join('') : '')
        + (light?.ok ? `<circle cx="${x}" cy="${y}" r="5" fill="var(${on ? '--fg' : '--bg'})" stroke="var(--fg)" stroke-width="1.5"/>` : '');
      button.className = on ? '' : 'off';
      button.disabled = !light?.ok;
      button.setAttribute('aria-pressed', !!on);
      root.querySelector('.dial span').textContent = !light?.ok ? '—' : on ? (bright && bright < 250 ? `${Math.round(bright / 2.55)} %` : ctx.t('on', 'вкл')) : ctx.t('off', 'выкл');
      root.querySelector('.name').textContent = ctx.options.title || light?.name || '';
    };
  },
});
