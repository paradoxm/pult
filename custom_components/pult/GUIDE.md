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
- A widget with `place` has a transparent background, so a small module works over a picture as it is.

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

**The frame.** `"tabs"`: `top` (as it is without it), `bottom`, `left` or `none`. `"ai"`: the corner of the AI
button, `right` or `left`.

## theme.json

CSS values that every module gets as variables: `--bg --fg --dim --off --light --heat --cool --ai
--alarm --ok --font --stroke --glow`. Change a colour here, not in modules, unless the user means one
widget only; for one widget use its `options`.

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
      root.querySelector('span').textContent = !it?.ok ? ctx.t('n/a', 'нет связи') : it.state;
    };
  },
});
```

- `ctx.<slot>` is `{id, name, state, num, on, ok, unit, attr, picture, changed}`, or a list of them for `many`.
  `ok` is false when the entity is unavailable, `num` is the state as a number or null. In a list an entity
  that is gone keeps its place with `ok` false, so the position in the list is the `index` for `api`.
- `ctx`: also `width`, `height` in pixels, `options`, `lang`, `t(en, ru)`, `fmt(number, digits)`.
- `api.call(slot, service, data, index)` calls a service of that entity's own domain on it alone.
  `api.history(slot, hours, index)` gives a promise of `[[milliseconds, number], …]`.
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
- Locks, alarms and covers ask for confirmation, and an alarm for its code, by themselves: draw neither.
- Never call a service from `setup` or from an update, only in answer to a touch.

## House style

An instrument from the near future: pure black, thin luminous arcs and lines, large slanted digits, air.

- No boxes, no cards, no borders around a widget, no blur, no shadow other than a soft glow. What sits on
  a picture may have a dark disc or fade of its own, to be readable.
- One reading dominates a widget. Digits are italic, weight 300–500, as large as the space allows.
- Colour carries meaning only: `--light` light, `--heat` heating, `--cool` cooling, `--ai` anything the
  AI says, `--alarm` alarm, `--ok` safe. Everything else is `--fg`, `--dim` or `--off`.
- State is never told by colour alone: add a word, a position or a shape.
- Progress is an arc or a row of segments with a bright round marker at the current value.
- Nothing under 14 px, touch targets at least 44 px. It is read from two metres.
- Any word may be long, and in another language longer: `api.fit(node, max, min)` gives a node with
  `white-space: nowrap; overflow: hidden` the largest font that fits its width. Call it after setting the
  text. Clipped text needs `line-height` 1.25 or more, or letters lose their tails.
- A photograph fills the widget from edge to edge (`object-fit: cover`), with its words over the lower
  part on a dark fade.
- A `<button>` centres its content vertically: place a heading inside a tall one with `position: absolute`.
- In SVG do not combine `pathLength` with `vector-effect`: the dashes break.
- Fit the size given: use `ctx.width` and `ctx.height`, drop details in a small widget, never scroll.
- Real `<button>`s with an `aria-label` when they have no text. No motion except to show a change.
