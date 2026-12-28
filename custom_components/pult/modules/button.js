pult.module({
  title: {en: 'Button that opens a page or a window', ru: 'Кнопка, открывающая страницу или окно'},
  slots: {},
  css: `
    button { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; gap: 10px; padding: 0 2px; }
    .disc { flex: none; display: grid; place-items: center; border-radius: 50%; border: 2px solid var(--fg); background: color-mix(in srgb, var(--bg) 72%, transparent); }
    button:active .disc { background: var(--off); }
    b { min-width: 0; font-size: 17px; line-height: 1.2; font-weight: 500; text-align: left; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }`,
  setup(root, api) {
    root.innerHTML = '<button><span class="disc"><svg viewBox="0 0 24 24" width="55%" fill="var(--fg)"><path/></svg></span><b></b></button>';
    const button = root.querySelector('button'), disc = root.querySelector('.disc'), name = root.querySelector('b');
    let target;
    button.onclick = () => api.open(target);
    return ({options, width, height}) => {
      target = options.open;
      const alone = width < 100 || !options.title;
      const size = Math.min(width, height, alone ? 72 : width < 180 ? 44 : 56) - 4;
      disc.style.width = disc.style.height = `${size}px`;
      root.querySelector('path').setAttribute('d', options.icon || 'M8.6 16.6 13.2 12 8.6 7.4 10 6l6 6-6 6z');
      name.textContent = button.ariaLabel = options.title || '';
      name.hidden = alone;
    };
  },
});
