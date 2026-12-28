pult.module({
  title: {en: 'Clock and weather', ru: 'Часы и погода'},
  slots: {weather: {domain: ['weather'], optional: true}},
  css: `
    #root { display: flex; align-items: center; gap: 16px; white-space: nowrap; }
    .time { font-style: italic; font-weight: 400; line-height: 1; font-variant-numeric: tabular-nums; }
    .side { font-size: 17px; overflow: hidden; } .side div { overflow: hidden; text-overflow: ellipsis; } .date { color: var(--dim); }`,
  setup(root) {
    root.innerHTML = '<div class="time"></div><div class="side"><div class="out"></div><div class="date"></div></div>';
    const SKY = {
      'clear-night': ['clear', 'ясно'], sunny: ['sunny', 'солнечно'], cloudy: ['cloudy', 'облачно'], partlycloudy: ['some clouds', 'переменная облачность'],
      rainy: ['rain', 'дождь'], pouring: ['downpour', 'ливень'], snowy: ['snow', 'снег'], 'snowy-rainy': ['sleet', 'мокрый снег'], fog: ['fog', 'туман'],
      hail: ['hail', 'град'], lightning: ['thunder', 'гроза'], 'lightning-rainy': ['thunderstorm', 'гроза с дождём'], windy: ['wind', 'ветер'], 'windy-variant': ['wind', 'ветер'],
    };
    let ctx;
    const draw = () => {
      const now = new Date(), {weather} = ctx;
      const time = root.querySelector('.time');
      // Without AM and PM: they take the room of the date and tell nothing new to somebody at home.
      time.textContent = new Intl.DateTimeFormat(ctx.lang, {hour: 'numeric', minute: '2-digit'}).formatToParts(now)
        .filter(part => part.type !== 'dayPeriod').map(part => part.value).join('').trim();
      time.style.fontSize = `${Math.min(ctx.height * .8, ctx.width * .19, 120)}px`;
      const temp = weather?.attr.temperature;
      root.querySelector('.out').textContent = weather?.ok ? `${temp == null ? '' : `${ctx.fmt(temp, 0)}° `}${ctx.t(...(SKY[weather.state] || [weather.state]))}` : '';
      root.querySelector('.date').textContent = now.toLocaleDateString(ctx.lang, {weekday: 'short', day: 'numeric', month: 'long'});
    };
    setInterval(() => ctx && draw(), 5000);
    return next => { ctx = next; draw(); };
  },
});
