"""Pult: a dashboard made of modules, which an AI can rewrite on request."""

from __future__ import annotations

import asyncio
import base64
import json
import logging
import time
from collections import deque
from collections.abc import Callable
from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.components import panel_custom, websocket_api
from homeassistant.components.frontend import async_remove_panel
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.core import CoreState, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.start import async_at_started
from homeassistant.loader import async_get_integration

from . import addon, automate, home
from .agent import GUIDE, Agent, AgentError, merge
from .const import CONF_AGENT, CONF_MODEL, CONF_TOKEN, CONF_URL, DEFAULT_AGENT, DEFAULT_MODEL, DOMAIN
from .workspace import STYLE, InvalidDashboard, Workspace, check_fields, revision

_LOGGER = logging.getLogger(__name__)
HERE = Path(__file__).parent
# Lines of the conversation the AI is reminded of.
REMEMBERED = 16
# Pictures of the conversation at hand: the next request may speak of the arrow in the last one.
PICTURES = 12


def lines(items: list[dict[str, Any]]) -> str:
    """One item a line, so that the AI can look one up without reading them all."""
    return "[\n" + ",\n".join(json.dumps(i, ensure_ascii=False, default=str, skipkeys=True) for i in items) + "\n]"


class Pult:
    """The one dashboard, and the one change that may be under way."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass = hass
        self.entry = entry
        self.files = Workspace(Path(hass.config.path("pult")))
        self.lock = asyncio.Lock()
        self.writing = asyncio.Lock()
        self.version = ""
        self.task: asyncio.Task[None] | None = None
        self.said = ""
        # Set while the AI waits for the limit of its plan: when it goes on.
        self.paused: dict[str, Any] | None = None
        self.talk: deque[dict[str, Any]] = deque(maxlen=60)
        self.pictures: dict[str, bytes] = {}
        # What is being done now, and what came too late to join it: that is done next.
        self.lines: list[dict[str, Any]] = []
        self.queue: list[tuple[dict[str, Any], str | None, dict[str, Any]]] = []
        self.agent: Agent | None = None
        self.found: tuple[str, str] | None = None
        self.search: asyncio.Task[Any] | None = None
        self.trial = automate.Trial(hass, Path(hass.config.path("pult")) / "replaced.json", self.tell, self.lock)

    def tell(self, event: dict[str, Any]) -> None:
        for listener in list(self.hass.data[DOMAIN]):
            listener(event)

    async def connection(self) -> tuple[str, str] | None:
        """Where the AI is: the address typed in the settings, or else the add-on on this home."""
        options = self.entry.options
        if options.get(CONF_URL):
            return options[CONF_URL], options.get(CONF_TOKEN, "")
        try:
            self.found = await addon.find(self.hass)
        except LookupError:
            pass
        return self.found

    async def snapshot(self) -> dict[str, Any]:
        def read() -> dict[str, Any]:
            current = self.files.load()
            return {
                "builtin": self.files.builtin(),
                "current": current,
                "revision": revision(current),
                "proposal": self.files.load_proposal(),
                "versions": len(self.files.versions()),
                "seen": self.files.seen(),
            }

        if not self.search or self.search.done():
            self.search = self.hass.async_create_background_task(self.connection(), "pult connection")
        # A busy Supervisor must not keep the dashboard waiting: what was known will do, or a late answer.
        done, _ = await asyncio.wait({self.search}, timeout=2)
        found = self.search.result() if done else self.found
        if not done and not found:
            self.search.add_done_callback(lambda _: self.found and self.tell({"type": "changed"}))
        async with self.lock:
            files = await self.hass.async_add_executor_job(read)
        proposal = files["proposal"]
        if proposal:
            proposal.setdefault("home", automate.nothing())
        return {
            **files,
            "version": self.version,
            "was": proposal["note"].get("home") if proposal else None,
            "runs": list(self.trial.runs),
            "listening": self.trial.listening,
            "guarded": sorted(automate.GUARDED),
            "shades": sorted(automate.SHADES),
            "ai": bool(found and found[1]),
            "token_missing": bool(found and not found[1]),
            "busy": self.task is not None,
            "now": time.time() * 1000,
            "said": self.said,
            "paused": self.paused,
            "talk": list(self.talk),
            "queued": [line for line, *_ in self.queue],
        }

    def tried(self) -> str:
        """How the proposal did when the person tried it, for the AI that is to mend it."""
        lines = [
            json.dumps({key: run[key] for key in ("of", "held", "stopped", "steps") if key in run}, ensure_ascii=False)
            for run in self.trial.runs
        ]
        return "What happened when the user tried it, oldest first (`held`: the condition of that number was false):\n" + "\n".join(lines) + "\n\n" if lines else ""

    async def remember(self) -> None:
        async with self.writing:
            try:
                await self.hass.async_add_executor_job(self.files.save_talk, list(self.talk))
            except OSError as err:
                _LOGGER.warning("The conversation is not saved: %s", err)

    def before(self) -> str:
        """The conversation up to the request under way, for an AI that starts anew each time."""
        events = {
            "keep": "(the user kept the change)",
            "revert": "(the user refused the change; it is not in the files)",
            "undo": "(the user went back to the version before)",
            "stop": "(the user stopped you; nothing was changed)",
        }
        lines = []
        for line in [x for x in self.talk if not any(x is y for y in self.lines)][-REMEMBERED:]:
            text = events.get(line["text"], "") if line["who"] == "event" else line["text"][:800]
            text += self.shown(line)
            who = {"user": "User: ", "ai": "You: ", "error": "Pult: "}.get(line["who"], "")
            lines.append(f"{who}{text}\n")
        return "".join(lines)

    def shown(self, line: dict[str, Any]) -> str:
        names = line.get("pictures")
        if not names:
            return ""
        kept = [f"in/pictures/{name}" for name in names if name in self.pictures]
        return f" [with {', '.join(kept) or 'a picture that is gone'}]"

    async def ask(
        self, text: str, page: str | None, screen: dict[str, Any], pictures: list[bytes]
    ) -> None:
        line: dict[str, Any] = {"who": "user", "text": text}
        new = {f"{time.time_ns()}-{i}.jpg": data for i, data in enumerate(pictures, 1)}
        if new:
            line["pictures"] = list(new)
            self.pictures = dict([*self.pictures.items(), *new.items()][-PICTURES:])
        if self.task and self.agent and await self.agent.say(text + self.shown(line), new):
            self.lines.append(line)
            self.talk.append(line)
        else:
            self.queue.append((line, page, screen))
            if not self.task:
                self._next()
        self.tell({"type": "changed"})

    def _next(self) -> None:
        self.said, self.paused = "", None
        self.lines = [line for line, *_ in self.queue]
        _, page, screen = self.queue[-1]
        self.queue.clear()
        self.talk.extend(self.lines)
        task = self.entry.async_create_background_task(
            self.hass, self._change(page, screen), "pult change", eager_start=False
        )
        self.task = task
        # Not inside the task: one that is stopped before its first step never gets to its end.
        task.add_done_callback(self._finished)

    def stop(self) -> None:
        if self.task:
            self.talk.extend(line for line, *_ in self.queue)
            self.queue.clear()
            self.task.cancel()

    @callback
    def _finished(self, _: asyncio.Task[None]) -> None:
        self.task = None
        # The tasks of an entry that is going away are cancelled too, and nothing may start then.
        if self.queue and self.entry.state is ConfigEntryState.LOADED:
            self._next()
        self.tell({"type": "changed"})

    async def _change(self, page: str | None, screen: dict[str, Any]) -> None:
        try:
            self.talk.append({"who": "ai", "text": await self._propose(page, screen)})
        except AgentError as err:
            _LOGGER.warning("The AI did not change the dashboard: %s", err)
            self.talk.append({"who": "error", "text": str(err), "code": err.code, "at": err.at})
        except InvalidDashboard as err:
            _LOGGER.warning("The change by the AI was refused twice: %s", err)
            self.talk.append({"who": "error", "text": str(err), "code": "refused"})
        except asyncio.CancelledError:
            self.talk.append({"who": "event", "text": "stop"})
            await self.remember()
            raise
        except Exception:
            _LOGGER.exception("A change to the dashboard failed")
            wrong = "Something went wrong; details are in the Home Assistant log"
            self.talk.append({"who": "error", "text": wrong, "code": "internal"})
        await self.remember()

    async def _propose(self, page: str | None, screen: dict[str, Any]) -> str:
        run = self.hass.async_add_executor_job
        options = self.entry.options
        found = await self.connection()
        if not found:
            raise AgentError("absent", "AI Agent is not connected")
        self.agent = agent = Agent(
            async_get_clientsession(self.hass),
            *found,
            options.get(CONF_AGENT, DEFAULT_AGENT),
            options.get(CONF_MODEL, DEFAULT_MODEL),
        )
        # A request made over a proposal refines it: "now make it blue".
        async with self.lock:
            base = await run(self.files.load_proposal)
            note = base.pop("note") if base else {}
            refines = note.get("asked", [])
            base = base or await run(self.files.load)
        base.setdefault("home", automate.nothing())
        unread = None
        try:
            now = await run(automate.read, self.hass.config.config_dir)
        except HomeAssistantError as err:
            now, unread = automate.nothing(), err
        veil = automate.Veil()
        # An automation that is being tried is not a thing to build on.
        items, able = (
            [one for one in found if not one["id"].partition(".")[2].startswith(automate.TRY)]
            for found in (home.entities(self.hass, service=True), home.abilities(self.hass))
        )
        before = self.before()
        known = {state.entity_id for state in self.hass.states.async_all()}

        def pack(dashboard: dict[str, Any]) -> dict[str, str]:
            modules = {**self.files.builtin(), **dashboard["modules"]}
            proposed = {kind: {key: veil.cover(config) for key, config in items.items()} for kind, items in dashboard["home"].items()}
            there = {f"{kind}.json": lines([{"id": key, **veil.cover(config)} for key, config in items.items()]) for kind, items in now.items()}
            return {
                "FRONTEND_DESIGN.md": (HERE / "frontend_design" / "SKILL.md").read_text("utf-8"),
                "layout.json": json.dumps(dashboard["layout"], ensure_ascii=False, indent=1),
                "theme.json": json.dumps(dashboard["theme"], ensure_ascii=False, indent=1),
                "style.md": dashboard.get("style") or STYLE.read_text("utf-8"),
                "entities.json": lines([{**one, "state": "…"} if veil.shows(one) else one for one in items]),
                "attributes.json": lines(able),
                "HOME.md": (HERE / "HOME.md").read_text("utf-8"),
                "home.json": json.dumps(proposed, ensure_ascii=False, indent=1),
                **there,
                **{f"modules/{name}.js": source for name, source in modules.items()},
            }

        files = await run(pack, base)
        guide = await run(GUIDE.read_text, "utf-8")

        def request(files: dict[str, str]) -> str:
            size = f", {screen['width']}×{screen['height']} px" if screen.get("width") else ""
            window = f", with the window {screen['window']!r} open" if screen.get("window") else ""
            waiting = "The files hold the change that waits for the user's decision.\n\n"
            return (
                (f"The conversation so far, oldest first:\n{before}\n" if before else "")
                + (waiting if refines else "")
                + f"layout.json:\n{files['layout.json']}\n\ntheme.json:\n{files['theme.json']}\n\n"
                f"style.md:\n{files['style.md']}\n\n"
                + (f"home.json:\n{files['home.json']}\n\n{veil.mask(self.tried())}" if any(base["home"].values()) else "")
                + f"The page on screen: {page or 'unknown'}{size}{window}\nThe user asks:\n"
                + "\n".join(line["text"] + self.shown(line) for line in self.lines)
            )

        def progress(said: str, paused: dict[str, Any] | None) -> None:
            self.said, self.paused = said, paused
            self.tell({"type": "progress", "text": said, "paused": paused})

        async def accept(written: dict[str, str]) -> dict[str, Any]:
            made = await run(put_together, written)
            if unread and any(made["home"].values()):
                raise InvalidDashboard(f"the automations of this home cannot be read, so leave home.json empty and tell the user: {unread}")
            await automate.check(self.hass, made["home"], now)
            return made

        def put_together(written: dict[str, str]) -> dict[str, Any]:
            if not written:
                raise InvalidDashboard("no file was written to out/")
            try:
                made = merge(base, written)
            except ValueError as err:
                raise InvalidDashboard(f"a file is not valid JSON: {err}") from err
            house = made["home"]
            if not isinstance(house, dict) or not all(isinstance(items, dict) for items in house.values()):
                raise InvalidDashboard('home.json must be {"scripts": {}, "automations": {}}, each an object by id')
            made["home"] = house = {**automate.nothing(), **{kind: {key: veil.lift(config) for key, config in items.items()} for kind, items in house.items()}}
            new = {f"{domain}.{key}" for kind, (domain, _) in automate.KINDS.items() for key in house[kind]}
            for config in house["automations"].values():
                if isinstance(config, dict):
                    # The id is the key. One inside would win over it in the file.
                    config.pop("id", None)
            self.files.check(made, known | new)
            check_fields(made["layout"], base["layout"])
            return made

        said, written = await agent.change(
            request(files), guide, files, dict(self.pictures), progress
        )
        try:
            made = await accept(written)
        except InvalidDashboard as err:
            if not written:
                # Nothing to change, or a question back: what it says is the answer.
                return said
            # Its own files back, so that it mends them instead of starting over.
            try:
                tried = await run(pack, merge(base, written))
            except ValueError:
                tried = files
            tried = {**tried, **written}
            again = (
                f"{request(tried)}\n\nThese files already hold your previous attempt. It was refused: "
                f"{veil.mask(str(err))}. Correct it."
            )
            said, more = await agent.change(again, guide, tried, dict(self.pictures), progress)
            made = await accept({**written, **more})
        # As the first proposal found them: whatever the person changes meanwhile, Keep is not to lose it.
        found = {
            kind: {key: note.get("home", {}).get(kind, {}).get(key, now[kind].get(key)) for key in made["home"][kind]}
            for kind in automate.KINDS
        }
        asked = [*refines, *(line["text"] for line in self.lines)]
        async with self.lock:
            writing = asyncio.ensure_future(
                run(self.files.propose, made, {"asked": asked, "said": said, "home": found})
            )
            try:
                await asyncio.shield(writing)
            except asyncio.CancelledError:
                # A thread cannot be stopped, and nobody may read what it has half written.
                await writing
                raise
            # What is new waits for a touch of its own.
            await self.trial.quiet()
            self.trial.forget()
        return said


type PultEntry = ConfigEntry[Pult]


async def async_setup_entry(hass: HomeAssistant, entry: PultEntry) -> bool:
    pult = Pult(hass, entry)
    pult.version = str((await async_get_integration(hass, DOMAIN)).version)
    if not await hass.async_add_executor_job(pult.files.exists):
        layout = home.starting_layout(hass)
        await hass.async_add_executor_job(pult.files.create, layout)
    pult.talk.extend(await hass.async_add_executor_job(pult.files.load_talk))
    entry.runtime_data = pult
    # A restart in the middle of a trial: what it had silenced speaks again.
    async def wake(_: HomeAssistant) -> None:
        async with pult.lock:
            await pult.trial.restore()

    entry.async_on_unload(async_at_started(hass, wake))

    if DOMAIN not in hass.data:
        # Kept apart from the entry: open screens stay subscribed when the settings change.
        hass.data[DOMAIN] = set()
        await hass.http.async_register_static_paths(
            [StaticPathConfig("/pult_static", str(HERE / "www"), False)]
        )
        for command in (ws_get, ws_subscribe, ws_ask, ws_stop, ws_decide, ws_save, ws_try, ws_risky):
            websocket_api.async_register_command(hass, command)

    version = (await async_get_integration(hass, DOMAIN)).version
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path="pult",
        webcomponent_name="pult-panel",
        # Home Assistant has one title for everybody, so it follows the language of the server.
        sidebar_title="Пульт" if hass.config.language == "ru" else "Pult",
        sidebar_icon="mdi:gauge",
        module_url=f"/pult_static/panel.js?v={version}",
    )
    entry.async_on_unload(entry.add_update_listener(_reload))
    pult.tell({"type": "changed"})
    return True


async def _reload(hass: HomeAssistant, entry: PultEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: PultEntry) -> bool:
    async_remove_panel(hass, "pult")
    await entry.runtime_data.trial.close()
    return True


def _picture(value: Any) -> bytes:
    try:
        data = base64.b64decode(vol.All(str, vol.Length(max=1_200_000))(value), validate=True)
    except ValueError as err:
        raise vol.Invalid("not a picture") from err
    if not data.startswith(b"\xff\xd8\xff"):
        raise vol.Invalid("not a JPEG picture")
    return data


def _pult(hass: HomeAssistant) -> Pult:
    entries = hass.config_entries.async_loaded_entries(DOMAIN)
    if not entries:
        raise HomeAssistantError("Pult is not set up")
    return entries[0].runtime_data


def _unsaved(connection: Any, msg: dict[str, Any], err: Exception) -> None:
    _LOGGER.error("The dashboard is not saved", exc_info=err)
    connection.send_error(msg["id"], "unsaved", str(err))


@websocket_api.websocket_command({vol.Required("type"): "pult/get"})
@websocket_api.async_response
async def ws_get(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    try:
        found = await _pult(hass).snapshot()
        if not connection.user.is_admin:
            found.update(talk=[], queued=[], said="", paused=None, proposal=None, was=None, runs=[])
        connection.send_result(msg["id"], found)
    except (OSError, ValueError) as err:
        _LOGGER.warning("The dashboard cannot be read: %s", err)
        connection.send_error(msg["id"], "unreadable", str(err))


@websocket_api.websocket_command({vol.Required("type"): "pult/subscribe"})
@callback
def ws_subscribe(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    listeners: set[Callable[[dict[str, Any]], None]] = hass.data[DOMAIN]

    @callback
    def listener(event: dict[str, Any]) -> None:
        if event["type"] in ("progress", "runs") and not connection.user.is_admin:
            return
        connection.send_message(websocket_api.event_message(msg["id"], event))

    listeners.add(listener)
    connection.subscriptions[msg["id"]] = lambda: listeners.discard(listener)
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "pult/ask",
        vol.Required("text"): vol.All(str, vol.Length(max=4000)),
        # Three of these stay under the 4 MB that Home Assistant takes in one message.
        vol.Optional("pictures", default=list): vol.All([_picture], vol.Length(max=3)),
        vol.Optional("page"): str,
        vol.Optional("screen", default=dict): {
            vol.Optional("width"): int,
            vol.Optional("height"): int,
            vol.Optional("window"): vol.Any(None, vol.All(str, vol.Length(max=40))),
        },
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_ask(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    if not msg["text"].strip() and not msg["pictures"]:
        connection.send_error(msg["id"], "empty", "Nothing is asked")
    else:
        await _pult(hass).ask(msg["text"], msg.get("page"), msg["screen"], msg["pictures"])
        connection.send_result(msg["id"])


@websocket_api.websocket_command({vol.Required("type"): "pult/stop"})
@websocket_api.require_admin
@callback
def ws_stop(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    _pult(hass).stop()
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "pult/decide",
        vol.Required("what"): vol.In(["keep", "revert", "undo"]),
        # What was on the screen when the person decided.
        vol.Optional("seen"): str,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_decide(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    pult = _pult(hass)
    if pult.task:
        connection.send_error(msg["id"], "busy", "A change is under way")
        return

    run = hass.async_add_executor_job
    # What an undo leaves because the person has changed it since.
    stayed: list[str] = []

    async def decide() -> bool:
        if "seen" in msg and msg["seen"] != await run(pult.files.seen):
            connection.send_error(msg["id"], "stale", "The dashboard was changed on another screen")
            return False
        if msg["what"] == "undo":
            try:
                now = await run(pult.files.load)
            except (OSError, ValueError):
                # An undo is also the way out of a damaged dashboard.
                now = None
            if not (undone := await run(pult.files.undo)):
                connection.send_error(msg["id"], "nothing", "There is no earlier version")
                return False
            if house := undone.get("home"):
                try:
                    back = await automate.apply(hass, house["back"], house["made"])
                except (OSError, HomeAssistantError):
                    if now:
                        await run(pult.files.save, now, True, house)
                    raise
                stayed.extend(
                    str((config or house["back"][kind][key] or {}).get("alias") or key)
                    for kind, items in house["made"].items() for key, config in items.items() if key not in back[kind]
                )
        if msg["what"] == "keep" and pult.files.proposal.exists():
            if not (proposal := await run(pult.files.load_proposal)):
                raise OSError("the proposal cannot be read")
            found = proposal.pop("note").get("home") or automate.nothing()
            house = {**automate.nothing(), **proposal.pop("home", {})}
            await run(pult.files.check, proposal)
            back = None
            if any(house.values()):
                there = await run(automate.read, hass.config.config_dir)
                # As proposed already: the power went in the middle of the last Keep.
                half = [(kind, key) for kind in automate.KINDS for key in house[kind] if there[kind].get(key) == house[kind][key]]
                if any(there[kind].get(key) != found[kind].get(key) for kind in automate.KINDS for key in house[kind] if (kind, key) not in half):
                    connection.send_error(msg["id"], "newer", "An automation was changed after this was proposed")
                    return False
                await automate.check(hass, house, there)
                if house["scripts"] and pult.trial.helping():
                    connection.send_error(msg["id"], "running", "A script of the proposal is at work")
                    return False
                # First the old ones as they were: an undo brings them back in the state they leave in.
                await pult.trial.quiet()
                back = await automate.apply(hass, house)
                for kind, key in half:
                    back[kind][key] = found[kind].get(key)
            try:
                await run(pult.files.save, proposal, True, {"back": back, "made": house} if back else None)
            except OSError:
                if back:
                    await automate.apply(hass, back)
                raise
        # What was replaced speaks again: the new one under its name, or the old one.
        await pult.trial.quiet()
        if msg["what"] == "revert":
            await pult.trial.stop()
        pult.trial.forget()
        await run(pult.files.drop_proposal)
        return True

    try:
        async with pult.lock:
            done = await decide()
    except InvalidDashboard as err:
        connection.send_error(msg["id"], "invalid", str(err))
        return
    except HomeAssistantError as err:
        _LOGGER.error("The automations are not saved", exc_info=err)
        connection.send_error(msg["id"], "home", str(err))
        return
    except (OSError, ValueError) as err:
        _unsaved(connection, msg, err)
        return
    if not done:
        return
    pult.talk.append({"who": "event", "text": msg["what"], **({"stayed": stayed} if stayed else {})})
    await pult.remember()
    connection.send_result(msg["id"])
    pult.tell({"type": "changed"})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "pult/save",
        vol.Required("layout"): dict,
        vol.Optional("base"): str,
        # The next touch of the same edit: one edit is one version.
        vol.Optional("more", default=False): bool,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_save(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    pult = _pult(hass)

    def save() -> dict[str, str] | None:
        current = pult.files.load()
        if revision(current) != msg.get("base"):
            return None
        made = {**current, "layout": msg["layout"]}
        pult.files.save(made, keep=not msg["more"])
        return {"revision": revision(made), "seen": pult.files.seen()}

    try:
        async with pult.lock:
            if pult.task:
                connection.send_error(msg["id"], "busy", "A change is under way")
                return
            if await hass.async_add_executor_job(pult.files.load_proposal):
                connection.send_error(msg["id"], "decide", "Decide on the proposed change first")
                return
            saved = await hass.async_add_executor_job(save)
    except InvalidDashboard as err:
        connection.send_error(msg["id"], "invalid", str(err))
        return
    except (OSError, ValueError) as err:
        _unsaved(connection, msg, err)
        return
    if saved is None:
        connection.send_error(msg["id"], "stale", "The dashboard was changed on another screen")
        return
    connection.send_result(msg["id"], saved)
    pult.tell({"type": "changed"})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "pult/try",
        vol.Required("what"): vol.In(["run", "stop", "listen", "quiet"]),
        vol.Optional("of", default=""): str,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_try(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    """The proposed scripts and automations, for real and before they are kept."""
    pult = _pult(hass)
    trial = pult.trial
    try:
        if msg["what"] == "stop":
            await trial.stop(msg["of"] or None)
        elif msg["what"] == "listen" and hass.state is not CoreState.running:
            connection.send_error(msg["id"], "starting", "Home Assistant is still starting")
            return
        elif msg["what"] == "quiet":
            async with pult.lock:
                await trial.quiet()
        else:
            async with pult.lock:
                proposal = await hass.async_add_executor_job(pult.files.load_proposal)
                house = {**automate.nothing(), **(proposal or {}).get("home", {})}
                kind, _, key = msg["of"].partition("/")
                if msg["what"] == "listen":
                    await trial.listen(house)
                elif house.get(kind, {}).get(key):
                    await trial.run(house, kind, key, connection.context(msg))
                else:
                    connection.send_error(msg["id"], "gone", "This is not proposed any more")
                    return
    except (OSError, HomeAssistantError, InvalidDashboard) as err:
        connection.send_error(msg["id"], "untried", str(err))
        return
    connection.send_result(msg["id"])


@websocket_api.websocket_command({vol.Required("type"): "pult/risky", vol.Required("entities"): vol.All([str], vol.Length(max=200))})
@websocket_api.async_response
async def ws_risky(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    """Asked at the touch itself: a script or a scene may have been changed since the dashboard was drawn."""
    pult = _pult(hass)
    async with pult.lock:
        proposal = await hass.async_add_executor_job(pult.files.load_proposal)
    house = {**automate.nothing(), **(proposal or {}).get("home", {})}
    connection.send_result(msg["id"], automate.guarded(hass, house, msg["entities"]))
