pult.module({
  title: {en: 'Music', ru: 'Музыка'},
  slots: {player: {domain: ['media_player']}},
  css: `
    #root { display: flex; flex-direction: column; justify-content: center; }
    .title { font-size: 21px; } .artist { font-size: 16px; color: var(--dim); } .title, .artist { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .keys { display: flex; } .keys button { padding: 10px 16px 10px 0; } svg { width: 26px; height: 26px; fill: var(--fg); } button:disabled svg { fill: var(--off); }`,
  setup(root, api) {
    root.innerHTML = `<div class="title"></div><div class="artist"></div><div class="keys">
      <button><svg viewBox="0 0 24 24"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg></button><button><svg viewBox="0 0 24 24"><path/></svg></button>
      <button><svg viewBox="0 0 24 24"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg></button></div>`;
    const keys = root.querySelectorAll('button');
    ['media_previous_track', 'media_play_pause', 'media_next_track'].forEach((service, i) => { keys[i].onclick = () => api.call('player', service); });
    return ctx => {
      const {player} = ctx, playing = player?.state === 'playing', idle = !player?.ok || ['off', 'idle', 'standby'].includes(player.state);
      const labels = [ctx.t('Previous', 'Предыдущая'), playing ? ctx.t('Pause', 'Пауза') : ctx.t('Play', 'Играть'), ctx.t('Next', 'Следующая')];
      keys.forEach((key, i) => { key.ariaLabel = labels[i]; key.disabled = idle && i !== 1 || !player?.ok; });
      keys[1].querySelector('path').setAttribute('d', playing ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M7 4v16l13-8z');
      const name = ctx.options.title || player?.name || '';
      root.querySelector('.title').textContent = (!idle && player.attr.media_title) || (player?.ok ? ctx.t('Silence', 'Тишина') : ctx.t('no signal', 'нет связи'));
      root.querySelector('.artist').textContent = [!idle && player.attr.media_artist, name].filter(Boolean).join(', ');
    };
  },
});
