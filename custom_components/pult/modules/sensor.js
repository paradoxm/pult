pult.module({
  title: {en: 'Reading', ru: 'Показание'},
  slots: {value: {domain: ['sensor', 'number', 'input_number', 'binary_sensor']}},
  css: `
    button { width: 100%; height: 100%; text-align: left; }
    .num { font-style: italic; font-weight: 400; line-height: 1; white-space: nowrap; font-variant-numeric: tabular-nums; } i { font-size: .45em; color: var(--dim); margin-left: .2em; }
    .name { font-size: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 6px; }`,
  setup(root, api) {
    root.innerHTML = '<button><div class="num"><span></span><i></i></div><div class="name"></div></button>';
    root.querySelector('button').onclick = () => api.more('value');
    return ctx => {
      const {value} = ctx, moment = value?.attr.device_class === 'timestamp';
      const text = !value?.ok ? '–' : moment ? new Date(value.state).toLocaleString(ctx.lang, {day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'}) : value.num !== null ? ctx.fmt(value.num) : value.state;
      root.querySelector('.num').style.fontSize = `${Math.min(ctx.height * .5, ctx.width / Math.max(3, text.length + (value?.unit.length || 0) * .5) * 1.5, 90)}px`;
      root.querySelector('.num span').textContent = text;
      root.querySelector('i').textContent = value?.ok ? value.unit : '';
      root.querySelector('.name').textContent = ctx.options.title || value?.name || '';
    };
  },
});
