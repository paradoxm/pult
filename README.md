# Pult

**A Home Assistant dashboard you change by talking to it, and the automations behind it.**

[![Coverage: at least 98 %](https://img.shields.io/badge/coverage-%E2%89%A5%2098%25-brightgreen)](https://github.com/paradoxm/pult/actions/workflows/validate.yaml)

https://github.com/user-attachments/assets/4d77c5f0-6cd8-4e9a-8dfa-5b16381eb8a6

Press the AI button in the corner and type *"add a temperature graph for the bedroom"*, *"swap the music and the heating"* or *"make the
lights blue"*. The change appears on the screen, marked as proposed, with two buttons: **Keep** and
**Put back**. If there is no widget for what you want, the AI draws one.

It makes automations the same way: *"a button that opens the gates and closes them in three minutes"*, *"turn the heating
off when the bedroom window is open"*. You try them on the real devices first, then keep them or put everything back.

> **Needs [AI Agent](https://github.com/paradoxm/ha-addon-ai-agent).** Pult has no AI of its own: every change you ask for
> is made by this separate Home Assistant add-on, on your own Claude or Google subscription. Without it Pult still
> works as a dashboard you edit by hand. [How to connect it](#connect-the-ai).

> Early version. It works, but expect rough edges and changes between releases.

## What you get

![Pult](docs/pult.png)

- **A dashboard on the first start.** Pult reads your floors, areas and devices from Home Assistant
  and makes a page for the home and one for each floor.
- **Eleven widgets to begin with**: light, room, climate, graph, reading, switch, music, clock with
  weather, alerts for open windows, leaks, smoke and low batteries, a picture or live camera, and a button
  that opens a page or a window. The AI draws the rest.
- **Anything anywhere.** A widget can flow with the others, stand in a cell you name, sit on top of
  another widget, or stay at the edge of the screen on every page. *"Put a button over the camera that
  opens a window with the porch light."*
- **Windows** that open from a button, or by themselves: *"show the camera when the doorbell rings"*.
- **Widgets that come and go**: *"show the pump only while it draws more than 2 kW"*.
- **Live cameras and plans** under your widgets: *"put the yard camera behind the lights"*, *"use plan.svg as the
  background and set the lamps on it"* (put the picture into `config/www`).
- **Another view for the phone**: *"on the phone show only the lights and the alarm"*.
- **Tabs** at the top, at the bottom, on the left, or none.
- **Everything on the page is a module**: one small JavaScript file that you or the AI can change.
- **Automations and scripts**, made and changed in the same conversation. [How to try one](#automations).
- **Undo.** The last 50 versions are kept; one round of editing by hand is one version. An undone version is gone, so Pult asks first.
- **Show it.** Paste a screenshot with an arrow on it (Ctrl+V) or attach a picture: *"make this one smaller"*.
- **Add while it works.** Send the next message without waiting: the AI takes it in as it goes, or right after.
- **It remembers.** *"Bigger"*, *"no, the other one"*, an answer to its question: the AI knows what you talked
  about, also after a restart.
- **One look.** *"Give everything a thin frame"*, *"rounder"*: the look belongs to the whole dashboard, and the next
  widget the AI draws follows it.
- **Editing by hand**, for when moving a widget is quicker than asking.
- **On the wall and in your pocket.** The same dashboard rearranges itself for a phone.
- **In your language**, if it is English or Russian: Pult follows your Home Assistant profile.

## Install

You need Home Assistant 2026.11 or newer.

Pult is in the **Marketplace**. That is the new name of HACS: since 2026.11 it is part of
Home Assistant and lives in **Settings → Marketplace**, no longer in the sidebar.

1. Go to **Settings → Marketplace** and search for **Pult**, or press the button. The first time, the
   Marketplace asks you to connect GitHub.

   [![Open Pult in the Marketplace of your Home Assistant.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=paradoxm&repository=pult&category=integration)
2. Open the page of Pult and press **Install**.
3. **Settings → Devices & services → Add integration → Pult**, and confirm.
4. Open **Pult** (**Пульт** when Home Assistant itself is in Russian) in the sidebar on the left. Reload the page if it is not there yet. Press the round
   AI button in the corner and say what to change.

If the search does not find it:

- **By link.** **Settings → Marketplace → Add from link**, paste `https://github.com/paradoxm/pult`, then go
  on from step 2.
- **By hand.** Copy `custom_components/pult` from the [latest release](https://github.com/paradoxm/pult/releases/latest)
  to `config/custom_components`, restart Home Assistant and go on from step 3. Updates are then by hand too.

### Update

New versions show up in **Settings** like any other update. The Marketplace looks for them when Home
Assistant starts and every 48 hours. To get one at once, open **Settings → Marketplace → Pult**, press
**⋮** at the top right, then **Update information**, and the **Update** button appears. Restart Home
Assistant afterwards.

Your dashboard, its widgets and its history are kept in `config/pult`. Updates do not touch them.

### Connect the AI

Pult talks to [AI Agent](https://github.com/paradoxm/ha-addon-ai-agent), a Home Assistant add-on that
runs Claude Code or Google Antigravity on your own subscription.

1. Install [AI Agent](https://github.com/paradoxm/ha-addon-ai-agent#install), 1.7.0 or newer, and sign in to one of the two. It is not
   in the Marketplace: its page says which address to add to the add-on store.
2. Start it. It makes its own key, `api_token`, at the first start.

That is all. The settings of the Pult integration say whether AI Agent is found and connected. Pult
asks the Supervisor for the add-on's address and this key by itself, and there is no port to open. Only if AI Agent runs on another machine, enter its address, such as
`http://192.168.1.10:7682`, and the same key in the settings of the Pult integration.

The model is `opus` by default, which always means the newest Claude Opus. Only administrators can
change the dashboard.

## Automations

Ask for what should happen, with a button or by itself. Pult shows it in plain words, **When**, **If** and **Does**, and nothing is saved
in Home Assistant yet.

- **A button** of the new widget works at once: press it and watch each step, with what the device answered, and **Stop**.
- **Do it now** runs the actions of an automation without waiting for its event.
- **Try it** hands the automation to Home Assistant itself, as a temporary one, so it does just what it will do when you keep it. It waits for the real event. Scripts of the same proposal are tried with it, under names of their own. If it did not go on, Pult tells which condition was false. When it replaces an
  automation you have, the old one is off meanwhile.
- **Keep** saves the widget and its automation together, and they appear in **Settings → Automations & scenes**. **Put back** removes both and
  turns the old automation on again. Undo works for both too, and leaves alone, by name, what you have changed yourself since.

A try is real: gates open, locks turn. **Put back** stops what is still running, also the scripts a try has started, and does not close what was opened. The AI can change the automations and scripts made in
the editor of Home Assistant. Those written by hand in other YAML files it does not see.

## Is it safe?

A widget written by an AI is code, so Pult does not trust it.

- Each module runs in its own sandboxed frame, with no access to the page, your session or the
  entities of other widgets. It sees and controls only the entities it is bound to.
- While a change is only proposed, its widgets work only when you touch them, so that you can try them, and do nothing by themselves.
- A proposed automation does nothing until you press **Try it**, **Do it now** or **Keep**. The AI cannot press them.
- Buttons act at once. If you want to be asked first, tell the AI: "ask me before the gate opens", and that widget asks before every command.
- A widget moves locks, alarms, gates, garage doors, valves, sirens and lawn mowers only while you touch it and for a second after, so a mistake in its code does not open a door at night. This does not stop a widget written to do harm: keep only what you asked for, and give your lock or alarm a code. Pult knows them by their type in Home Assistant. If your alarm or lock has a code, the panel asks for it and the module never sees it.
- A module that breaks goes dark alone. The rest of the page and the **Put back** button keep working. If one hangs the whole page, press **Put back** on another device.
- An automation cannot run shell commands, restart Home Assistant or control add-ons.
- The AI edits copies of the dashboard's files and of your automations. It has no access to Home Assistant, its files or its
  secrets.

Two things to know. With each request the AI provider receives the layout, and can look through the
names, areas, current states and abilities of your entities, the automations and scripts made in the editor, the conversation about the dashboard and the pictures you attach to it. Webhook addresses,
passwords, codes, phone numbers, e-mails and links in the automations are replaced by marks before they are sent. Pult finds them by the names of fields and by how they look, so a code of an unusual kind may stay.
And the sandbox lets a module open no web address, and shuts one that tries. The browser may still look up the name in that one address before
it is stopped, so install modules only from people you trust.

## Development

```sh
uvx pytest tests     # the files of a dashboard
dev/run.sh           # a throwaway Home Assistant with demo devices and a stand-in AI, needs Docker
dev/check_addon.sh   # finding the AI Agent add-on, needs Docker
```

The throwaway home opens on `http://127.0.0.1:8124`, user `test`, password `test-only`. With it running, `dev/flows.mjs`,
`dev/places.mjs`, `dev/frames.mjs`, `dev/troubles.mjs`, `dev/house.mjs` and `dev/phone.mjs` try the dashboard in a browser (`node shot.mjs out.png 1400 900 places.mjs`),
and `dev/check_server.py` and `dev/check_home.py` try what the server promises. Start the home afresh before each. GitHub runs them all for
every pull request.

Together they must run at least 98 % of the lines of the server, of `panel.js` and of `describe.js`, or the pull request cannot be merged. To count
at home, set `COVER` to an empty folder before every command above, stop the home with `docker stop -t 40 pult-test`, then
`COVERAGE_FILE=$COVER/python coverage combine`, `coverage report` and `node dev/coverage.mjs $COVER`. The modules inside the
widgets are tried by the same checks and not counted.

To write a widget by hand, put a `.js` file in `config/pult/current/modules`. [GUIDE.md](custom_components/pult/GUIDE.md)
says how; it is the same text the AI gets.

Pull requests are welcome. `main` changes only through them.

## Licence

[MIT](LICENSE). The font is [Exo 2](custom_components/pult/www/fonts/OFL.txt), SIL Open Font License.
The design guidance in `frontend_design` is [Anthropic's](https://github.com/anthropics/skills),
Apache License 2.0. Not affiliated with Anthropic, Google or Home Assistant.
