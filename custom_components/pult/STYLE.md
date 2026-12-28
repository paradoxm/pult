# House style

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
