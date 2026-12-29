pult.module({
  title: {en: 'Needs attention', ru: 'Требует внимания'},
  slots: {watch: {domain: ['binary_sensor', 'sensor'], many: true}},
  css: `
    #root { display: flex; align-items: stretch; gap: 12px; }
    button { display: flex; flex-direction: column; justify-content: center; align-items: flex-start; text-align: left; min-width: 0; flex: 1 1 0; max-width: 340px; background: var(--alarm-bg, #e5001b); border-radius: 6px; padding: 0 16px; color: #fff; }
    b { font-size: 23px; line-height: 1.15; font-weight: 700; } b, span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    span { font-size: 16px; } .calm { display: flex; align-items: center; gap: 10px; font-size: 18px; color: var(--dim); }
    .calm::before { content: '✓'; color: var(--ok); font-size: 24px; } .more { font-size: 18px; align-self: center; color: var(--alarm); white-space: nowrap; }`,
  setup(root, api) {
    const WORD = {
      door: ['Door open', 'Дверь открыта'], window: ['Window open', 'Окно открыто'], opening: ['Open', 'Открыто'], garage_door: ['Garage open', 'Гараж открыт'],
      moisture: ['Water leak', 'Протечка'], smoke: ['Smoke', 'Дым'], gas: ['Gas', 'Газ'], carbon_monoxide: ['Carbon monoxide', 'Угарный газ'], problem: ['Problem', 'Неисправность'],
    };
    const RANK = ['smoke', 'carbon_monoxide', 'gas', 'moisture', 'problem', 'garage_door', 'door', 'window', 'opening', 'battery'];
    return ctx => {
      const low = ctx.options.battery ?? 10;
      const found = ctx.watch.map((item, index) => ({...item, index, kind: item.attr.device_class}))
        .filter(item => item.ok && (item.kind === 'battery' && item.num !== null ? item.num <= low : item.state === 'on'))
        .sort((a, b) => RANK.indexOf(a.kind) - RANK.indexOf(b.kind));
      if (!found.length) {
        const calm = document.createElement('div');
        calm.className = 'calm';
        calm.textContent = ctx.t('All quiet', 'Всё спокойно');
        root.replaceChildren(calm);
        return;
      }
      const room = Math.max(1, Math.floor(ctx.width / 210));
      const shown = found.slice(0, found.length > room ? Math.max(1, room - 1) : room);
      root.replaceChildren(...shown.map(item => {
        const button = document.createElement('button'), title = document.createElement('b'), name = document.createElement('span');
        title.textContent = item.kind === 'battery' ? (item.num === null ? ctx.t('Battery low', 'Батарейка садится') : `${ctx.t('Battery', 'Батарейка')} ${ctx.fmt(item.num, 0)} %`) : ctx.t(...(WORD[item.kind] || ['Alert', 'Тревога']));
        name.textContent = item.name;
        button.append(title, name);
        button.onclick = () => api.more('watch', item.index);
        return button;
      }));
      if (found.length > shown.length) {
        const more = document.createElement('div');
        more.className = 'more';
        more.textContent = `+${found.length - shown.length}`;
        root.append(more);
      }
    };
  },
});
