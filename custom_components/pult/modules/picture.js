pult.module({
  title: {en: 'Picture or live camera', ru: 'Картинка или живая камера'},
  slots: {it: {domain: ['camera', 'light', 'switch', 'sensor', 'binary_sensor'], optional: true}},
  css: `
    button, .plain { width: 100%; height: 100%; display: flex; align-items: flex-end; text-align: left; }
    b { width: 100%; padding: 28px 16px 12px; font-size: 18px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: linear-gradient(transparent, color-mix(in srgb, var(--bg) 80%, transparent)); }`,
  setup(root, api) {
    let bound;
    return ({it, options}) => {
      if (bound !== !!it) {
        bound = !!it;
        root.innerHTML = bound ? '<button><b></b></button>' : '<div class="plain"><b></b></div>';
        if (bound) root.firstChild.onclick = () => api.more('it');
      }
      const title = root.querySelector('b'), text = options.title || '';
      title.textContent = text;
      title.hidden = !text;
      if (bound) root.firstChild.ariaLabel = text || it.name;
    };
  },
});
