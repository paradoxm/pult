pult.module({
  title: {en: 'Switch', ru: 'Выключатель'},
  slots: {it: {domain: ['switch', 'input_boolean', 'fan', 'automation']}},
  css: `
    button { width: 100%; height: 100%; display: flex; align-items: center; gap: 14px; text-align: left; }
    svg { flex: none; } div { min-width: 0; } b, span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    b { font-size: 18px; font-weight: 500; } span { font-size: 16px; color: var(--dim); }`,
  setup(root, api) {
    root.innerHTML = '<button><svg width="52" height="28"></svg><div><b></b><span></span></div></button>';
    const button = root.querySelector('button');
    button.onclick = () => api.call('it', 'toggle');
    return ctx => {
      const {it} = ctx, on = it?.ok && it.on;
      button.disabled = !it?.ok;
      button.setAttribute('aria-pressed', !!on);
      root.querySelector('svg').innerHTML = `<path d="M8 14H44" stroke="var(${on ? '--fg' : '--off'})" stroke-width="3" ${it?.ok ? '' : 'stroke-dasharray="3 6"'}/>`
        + (it?.ok ? `<circle cx="${on ? 42 : 10}" cy="14" r="8" fill="var(${on ? '--fg' : '--bg'})" stroke="var(--fg)" stroke-width="2"/>` : '');
      root.querySelector('b').textContent = ctx.options.title || it?.name || '';
      root.querySelector('span').textContent = !it?.ok ? ctx.t('no signal', 'нет связи') : on ? ctx.t('on', 'вкл') : ctx.t('off', 'выкл');
    };
  },
});
