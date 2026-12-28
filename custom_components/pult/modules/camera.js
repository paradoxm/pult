pult.module({
  title: {en: 'Camera', ru: 'Камера'},
  slots: {cam: {domain: ['camera']}},
  css: `
    #root { position: relative; overflow: hidden; }
    .cam { position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; margin: 0; border: 0; background: none;
      color: var(--fg); font: inherit; text-align: left; cursor: pointer; border-radius: 10px; overflow: hidden; }
    .cam:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
    img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transition: opacity .6s, filter .6s; }
    img:not([src]) { display: none; }
    .off img { filter: grayscale(1); opacity: .28; }
    .scrim { position: absolute; left: 0; right: 0; bottom: 0; height: 55%; background: linear-gradient(rgba(0,0,0,0), rgba(0,0,0,.82)); pointer-events: none; }
    .bar { position: absolute; left: 0; right: 0; bottom: 0; display: flex; align-items: baseline; gap: 12px; padding: 0 16px 12px; }
    .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--n); }
    .age { display: flex; align-items: center; gap: 8px; font-style: italic; font-weight: 300; font-size: var(--a);
      font-variant-numeric: tabular-nums; white-space: nowrap; }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--fg); box-shadow: 0 0 var(--glow) var(--fg); flex: none; }
    .stale .dot { background: none; box-shadow: none; border: 2px solid var(--dim); width: 6px; height: 6px; }
    .stale .age { color: var(--dim); }
    .msg { position: absolute; inset: 0; display: none; flex-direction: column; align-items: center; justify-content: center;
      gap: 10px; padding: 0 16px 40px; color: var(--dim); text-align: center; }
    .empty .msg { display: flex; }
    .msg svg { width: var(--i); height: var(--i); fill: none; stroke: var(--dim); stroke-width: 1.2; stroke-linecap: round; }
    .msg b { font-weight: 400; font-style: italic; font-size: var(--a); color: var(--fg); }
    .small .msg svg { display: none; }`,
  setup(root, api) {
    root.innerHTML = `<button class="cam"><img alt=""><div class="msg">
      <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path class="cross" d="M4 20L20 4"/></svg><b></b></div>
      <div class="scrim"></div><div class="bar"><span class="name"></span><span class="age"><i class="dot"></i><span class="ago"></span></span></div></button>`;
    const btn = root.querySelector('.cam'), img = root.querySelector('img'), msg = root.querySelector('.msg b');
    const cross = root.querySelector('.cross'), ago = root.querySelector('.ago'), dot = root.querySelector('.dot');
    let cur = null, at = 0, pending = false, timer = null;
    btn.onclick = () => api.more('cam');

    const since = t => {
      const s = Math.max(0, Math.round((Date.now() - t) / 1000));
      if (s < 5) return cur.t('live', 'сейчас');
      if (s < 60) return cur.t(`${s} s ago`, `${s} с назад`);
      const m = Math.round(s / 60);
      if (m < 60) return cur.t(`${m} min ago`, `${m} мин назад`);
      const h = Math.round(m / 60);
      return h < 48 ? cur.t(`${h} h ago`, `${h} ч назад`) : cur.t(`${Math.round(h / 24)} d ago`, `${Math.round(h / 24)} дн назад`);
    };

    const draw = () => {
      if (!cur) return;
      const cam = cur.cam, ok = !!cam?.ok, live = ok && cam.picture, has = !!at;
      const stale = !live || !has || Date.now() - at > 25000;
      btn.classList.toggle('off', !live);
      btn.classList.toggle('stale', stale);
      btn.classList.toggle('empty', !live || !has);
      cross.style.display = live ? 'none' : '';
      msg.textContent = !cam ? cur.t('No camera', 'Камера не выбрана')
        : !ok ? cur.t('No connection', 'Нет связи')
        : !cam.picture ? cur.t('No picture', 'Нет изображения')
        : cur.t('Waiting for a frame', 'Жду кадр');
      ago.textContent = has ? (live ? since(at) : cur.t(`frame ${since(at)}`, `кадр ${since(at)}`)) : '';
      dot.style.display = has ? '' : 'none';
      const name = cur.options.title || cam?.name || '';
      root.querySelector('.name').textContent = name;
      btn.ariaLabel = cur.t(`Open camera ${name}`, `Открыть камеру ${name}`);
    };

    const fetchFrame = () => {
      clearTimeout(timer); timer = null;
      if (pending) return;
      if (!cur?.cam?.ok || !cur.cam.picture) { timer = setTimeout(fetchFrame, 10000); return; }
      pending = true;
      api.image('cam').then(url => { if (url) { img.src = url; at = Date.now(); } }).catch(() => {})
        .finally(() => { pending = false; draw(); timer = setTimeout(fetchFrame, 10000); });
    };

    setInterval(draw, 1000);

    return ctx => {
      const wasLive = cur?.cam?.ok && cur.cam.picture;
      cur = ctx;
      const s = Math.min(ctx.width, ctx.height * 16 / 9), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
      root.style.setProperty('--n', clamp(s / 28, 14, 24) + 'px');
      root.style.setProperty('--a', clamp(s / 22, 14, 34) + 'px');
      root.style.setProperty('--i', clamp(s / 8, 32, 72) + 'px');
      btn.classList.toggle('small', ctx.width < 240 || ctx.height < 150);
      const live = ctx.cam?.ok && ctx.cam.picture;
      if (live && (!wasLive || timer === null)) fetchFrame();
      draw();
    };
  },
});
