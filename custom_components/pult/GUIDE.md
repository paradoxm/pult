# Pult: the contract

## layout.json

`{"pages": [{"id", "title", "widgets": [{"id", "module", "w", "h", "bind", "options"}]}]}`, and when the
user wants more than a flowing page, also `windows`, `pinned`, `tabs`, `ai` and in a widget `place`, `show`.

- Widgets flow in list order, left to right, over 12 columns. To move a widget, move it in the list.
- `w` is 1–12 columns, `h` is 1–12 rows of 84 px plus a 12 px gap. A tablet shows about 7 rows. On a
  phone there are 4 columns: `w` up to 3 takes 2 of them, anything wider takes all 4.
- Ids are unique, lower-case latin letters, digits, `_`, `-`. Keep the ids of widgets that stay.
- `bind` maps a slot of the module to an entity id, or to a list for a slot with `many`.
- `options` is passed to the module; `title` is what a widget is called on screen.

**Where a widget stands.** Without `place` it flows. With `place` it is one of:

- `{"x": 3, "y": 2}`: column and row of its top left corner, both from 1. The others flow round it, and two
  placed widgets may overlap: the later in the list is on top. A phone ignores it and lets them flow.
- `{"on": "w44", "at": "top-right", "size": [64, 64]}`: on top of widget `w44` of the same list, moving
  with it. Use it for "a button over the camera". `size` is pixels; no `w` and `h`.
- `{"pin": "bottom", "size": [320, 64]}`: at the edge of the screen while the page scrolls under it. In the
  top-level list `pinned` such widgets stay over every page; in a page's list, over that page. Not in a window.
- `at` and `pin` are `top-left top top-right left center right bottom-left bottom bottom-right`.
- `"offset": [-72, 0]` beside `size` moves it that many pixels right and down from its anchor (negative: left
  and up): the second button of a corner, a lamp on its spot of a plan.
- A widget with `place` has a transparent background, so a small module works over a picture as it is. With
  `size` it takes no part in the common surface either, only in one of its own `look`.

**Windows** open over the page: `"windows": [{"id", "title", "w", "widgets", "show"}]`.

- `w` is its width in columns of the page (6 if absent) and the number of columns inside, so a widget in it
  is at most that wide. Its height follows its widgets; it has its own title and closing button.
- The module `button` opens one: `"options": {"title": "Cameras", "open": "<window or page id>"}`, with an
  optional `icon`, the path data of a 24×24 icon. Any other module does it with `api.open(id)`, the id
  coming from its `options`.
- With `show` a window also opens by itself when the condition comes true, and closes when it ends: a
  doorbell, a leak.
- A page with `"hidden": true` has no tab and is reached the same way.

**Conditions.** `"show": {"entity": "binary_sensor.door", "state": "on"}` in a widget keeps it off the screen
until it is true. `state` is a text or a list of them; for numbers use `above` and `below`.
`"stay": 30` keeps it for that many seconds after the condition ends: give it to anything short, such as a
doorbell or motion. An `event.` entity needs no `state`: it holds for `stay` seconds (30) after it happens.

**A picture under it.** `"behind": {"camera": "camera.x"}` in a widget or a page is live video of a camera;
`{"image": "/local/plan.svg"}` is a picture the user has put into the folder `config/www`. `fit` is `cover`,
`contain` or `fill`, the last for a camera that comes squeezed. The module draws over it on a transparent ground, with a
dark fade under its words; the module `picture` shows nothing but a title, and opens the entity of its
optional slot `it` when touched. For a live camera use this, not `api.image`; several live cameras on one page
are heavy for a tablet, `api.image` does for the small ones.

For a plan of the home put the image with `"fit": "fill"` behind one large `picture`, of `w` and `h` close to its
proportions, and the lamps on it with `{"on": "plan", "spot": [35, 60], "size": [64, 64]}`: `spot`, in place of
`at`, is the middle of the small widget in percent of the large one, so it keeps its room on every screen. You
cannot see the image: ask where things are, or say that the places are a guess.

**Phone and tablet.** On a phone (up to 700 px wide) everything flows in 4 columns. `"screen": "phone"` or
`"wide"` in a widget or a page shows it only there: a short page for the phone, a large one for the wall.
Each of the two needs a page that is not `hidden`. A button that opens a page of one screen takes the same
`screen`: on the other one it does nothing.

**The frame.** `"tabs"`: `top` (as it is without it), `bottom`, `left` or `none`; with `none` every page needs
a widget that opens the others. `"ai"`: the corner of the AI
button, `right` or `left`.

## theme.json

CSS values that every module gets as variables: `--bg --fg --dim --off --light --heat --cool --ai
--alarm --ok --font --stroke --glow`. Change a colour here, not in modules, unless the user means one
widget only.

Four more give every widget a surface, drawn by Pult around the module, so a module never draws its own:
`surface` (any CSS background, a gradient too), `edge` (a border, `1px solid #3a424b`), `radius`, `pad` (the
space inside, `16px`). They are absent at first. "Give everything a frame" is one line here.

A widget may have `"look": {"surface": "#111", "light": "#3aa0ff"}` in layout.json: any of these values for it
alone, `"surface": "none"` and `"edge": "none"` to take it out of the common look.

`edge` and `pad` take their room from the module on every side. Before you choose `h`, add up the rows of text
(size × 1.25) and the gaps: it must be within `84h + 12(h − 1)` px less those, or the bottom is cut off.

## style.md

How this dashboard looks, in words, for whoever draws the next widget. When the user asks for a look that is
to last ("rounder", "no slanted digits", "calmer"), change it here too, in the line that said otherwise, so that
later widgets follow. Keep it under 8 KB and free of anything but looks.

## A module: one file, modules/<name>.js

```js
pult.module({
  title: {en: 'Switch', ru: 'Выключатель'},
  slots: {it: {domain: ['switch', 'light']}, other: {domain: ['sensor'], many: true, optional: true}},
  css: `.name { font-size: 18px }`,
  setup(root, api) {
    root.innerHTML = '<button><b class="name"></b><span></span></button>';
    root.querySelector('button').onclick = () => api.call('it', 'toggle');
    return ctx => {                       // runs now and on every change of state or size
      const it = ctx.it;                  // null when the slot is not bound or the entity is gone
      root.querySelector('.name').textContent = ctx.options.title || it?.name || '';
      root.querySelector('span').textContent = !it?.ok ? ctx.t('n/a', 'нет связи') : it.text;
    };
  },
});
```

- `ctx.<slot>` is `{id, name, state, text, num, on, ok, unit, attr, picture, changed}`, or a list of them for `many`.
  `ok` is false when the entity is unavailable or has no state yet. `on` is false for off, closed, locked, idle,
  standby, paused, docked, disarmed, not_home, and true for every other state, numbers too: for anything but a
  plain on and off compare `state`. `text` is the state in words of the user's language, with its unit: show it, never `state`. `num` is the state as a number or null. In a list an entity
  that is gone keeps its place with `ok` false, so the position in the list is the `index` for `api`.
- `ctx`: also `width`, `height` in pixels, `options`, `lang`, `t(en, ru)`, `fmt(number, digits)`.
- `api.call(slot, service, data, index)` calls a service of that entity's own domain on it alone, and with
  `'all'` for `index` on every entity of the slot at once: never loop, more than 20 calls in 10 seconds are
  dropped. A call with a template (`{{`), one that names an entity the widget is not bound to, and, to a player, one with a web address that does not stand in the `options` of the widget as it is, are dropped too.
  `api.history(slot, hours, index)` gives a promise of `[[milliseconds, number], …]`, up to 240 hours.
  `api.states(slot, hours, index)` is the same with states as texts: when a door was open, who came home.
  `api.statistics(slot, days, period, index)` gives `[{at, change, mean, min, max}, …]` for `'hour'`, `'day'`,
  `'week'` or `'month'`, up to 800 days: `change` for a meter (energy, water), `mean` for a reading. It is empty
  for an entity without `state_class`.
  `api.ask(slot, what, data, index)` gives a promise of an answer, or null: `'get_forecasts'` with
  `{type: 'daily'}` or `'hourly'` of a weather entity (`forecast`), `'get_events'` with `{start_date_time,
  end_date_time}` of a calendar (`events`), `'get_items'` of a to-do list (`items`).
  Ask for these when the widget appears and then every few minutes, not on every update.
  `api.image(slot, index)` gives a promise of the picture of a camera or a player as a data URL for
  `<img>`, or null; ask only when `picture` is true. A camera is a still: ask again every 10 seconds, and
  never before the last one has come.
  `api.more(slot, index)` opens Home Assistant's dialog for the entity.
  `api.open(id)` shows a page or a window of `layout.json`, only in answer to a touch; `api.close()` closes
  the window that is open.
- A module lives in a sandboxed frame: no network, no imports, no images by URL, no storage, no access
  to the page or to entities outside `bind`. Draw with HTML, CSS and inline SVG.
- Never put an entity id, a room name or a person's name in a module: they belong in `bind` and
  `options`. The same module must work in another home.
- Put text on screen with `textContent`, never `innerHTML`, when it comes from `ctx`.
- Nothing asks before it acts. Only when the user wants to be asked, put `"confirm": true` in the widget in
  layout.json: Pult then shows its own question before every command of that widget. Never add it unasked and
  never draw one, unless the user wants it for only some of the buttons: then the module asks by a second touch.
- An alarm and a lock ask for their code by themselves: do not draw it. These, sirens, valves, gates and garage doors
  take a command only while a finger is on the widget and for a second after.
- Never call a service from `setup` or from an update, only in answer to a touch.
- A button that does several things in turn is bound to a script, `script.<id>`: see `in/HOME.md`. Its slot has
  `domain: ['script']`.
- A finger on a widget must still scroll the page: never put `touch-action: none` on anything large. A slider
  takes `pan-y`, and only its handle, an HTML element of about 50 px and not a shape in an SVG, takes `none`.
