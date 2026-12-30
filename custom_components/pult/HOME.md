# What the home does: home.json

`{"scripts": {"<id>": {…}}, "automations": {"<id>": {…}}}`: only what you add, change or remove. It is a
proposal together with the dashboard: the user tries it for real, then keeps or refuses both at once.

- One command to one device needs nothing here: a widget calls it itself with `api.call`.
- Several actions, a pause or a condition behind a button: a **script**. Bind the widget to `script.<id>` and
  call `api.call('open', 'turn_on')`. `on` of such a slot tells that it is running.
- Something that happens by itself, without a touch: an **automation**.
- An id is latin letters, digits and `_`, short and about the meaning: `gates_open`. The whole of a config is as
  in the editor of Home Assistant, in JSON, with `alias`: the name for the user, in the user's language.

```json
{"scripts": {"gates_open": {"alias": "Открыть ворота", "sequence": [
   {"action": "cover.open_cover", "target": {"entity_id": "cover.gates"}},
   {"delay": {"minutes": 3}},
   {"action": "cover.close_cover", "target": {"entity_id": "cover.gates"}}]}},
 "automations": {"window_heating": {"alias": "Окно и отопление",
   "triggers": [{"trigger": "state", "entity_id": "binary_sensor.window", "to": "on", "for": {"minutes": 2}}],
   "conditions": [{"condition": "state", "entity_id": "climate.bedroom", "state": "heat"}],
   "actions": [{"action": "climate.turn_off", "target": {"entity_id": "climate.bedroom"}}]}}}
```

- What is there already is in `in/automations.json` and `in/scripts.json`, one a line: look there with Grep before you
  add anything, so that two do not do the same. To change one, put the whole of its config here under the
  same id with your change in it. To remove one, `null`. Only what the user asked about.
- `«hidden 3»` stands for a number, an address or a key you have no need to see. Copy it as it is, under
  the same name of a field: it is refused anywhere else.
- Prefer the plain forms (`state`, `numeric_state`, `time`, `sun`, actions with `target.entity_id`) to templates: the user
  reads on the screen what each line does, and a template cannot be told in words.
- Name entities, not devices or areas, so that Pult can tell whether each of them did what it was told.
- Look up in `in/attributes.json` what an entity can do. Commands to the system itself (shell, restart, add-ons)
  are not allowed.
- When you are told what happened when the user tried it: `ok` the device confirmed, `silent` it did not answer,
  `already` it was in that state before the command,
  `sent` there is no way to know, `failed` with the reason in `why`.
