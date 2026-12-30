"""Automations and scripts: what the AI proposes, a real try of it, and the files of Home Assistant it is kept in."""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from collections import deque
from collections.abc import Callable, Iterator
from copy import deepcopy
from pathlib import Path
from typing import Any

from homeassistant.components.automation.config import async_validate_config_item as valid_automation
from homeassistant.components.script import DOMAIN as SCRIPTS, entities_in_script
from homeassistant.components.script.config import async_validate_config_item as valid_script
from homeassistant.core import Context, Event, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import condition, entity_registry as er, trigger
from homeassistant.helpers.script import Script
from homeassistant.helpers.template import Template
from homeassistant.util.file import write_utf8_file_atomic
from homeassistant.util.yaml import dump, load_yaml

from .workspace import ENTITY, InvalidDashboard

_LOGGER = logging.getLogger(__name__)
KINDS = {"scripts": ("script", "scripts.yaml"), "automations": ("automation", "automations.yaml")}
KEY = re.compile(r"[a-z][a-z0-9_]{0,59}")
MAX_ITEMS = 20
MAX_BYTES = 32 * 1024
STEP = "pult_step"
# They reach past the devices of the home, and a line on the screen cannot tell what they would do.
FORBIDDEN = {"shell_command", "python_script", "pyscript", "rest_command", "hassio", "backup", "homeassistant.stop", "homeassistant.restart", "update.install"}
# The panel asks before these each time, so a script that does it has to ask too.
GUARDED = {"lock", "alarm_control_panel", "cover", "valve", "lawn_mower", "siren"}
SHADES = {"awning", "blind", "curtain", "shade", "shutter"}
WAIT = {"cover": 60, "valve": 60, "alarm_control_panel": 60, "lock": 20}
SPEECHLESS = {"script", "scene", "automation", "button", "input_button", "notify", "tts"}
OUTCOME = {
    "turn_on": lambda state: state not in ("off", "unavailable", "unknown", "standby"),
    "turn_off": lambda state: state in ("off", "standby"),
    "open_cover": "open", "close_cover": "closed", "open_valve": "open", "close_valve": "closed",
    "lock": "locked", "unlock": lambda state: state in ("unlocked", "open"), "open": "open",
    "alarm_disarm": "disarmed", "alarm_arm_home": "armed_home", "alarm_arm_away": "armed_away", "alarm_arm_night": "armed_night",
}
SECRET = re.compile(r".*(webhook_id|password|token|secret|api_key|pin|code|phone|email|address|authorization)", re.IGNORECASE)
PERSONAL = re.compile(r"\w+://[^\s\"'<>]+|[\w.+-]+@[\w-]+\.[\w.]+|\+?\d[\d ()-]{8,}\d")
HIDDEN = re.compile(r"«hidden \d+»")

type House = dict[str, dict[str, Any]]


def nothing() -> House:
    return {kind: {} for kind in KINDS}


def _walk(value: Any, key: str = "") -> Iterator[tuple[str, Any]]:
    yield key, value
    if isinstance(value, dict):
        for name, inner in value.items():
            yield from _walk(inner, str(name))
    elif isinstance(value, list):
        for inner in value:
            yield from _walk(inner, key)


def _services(config: Any) -> set[str]:
    return {
        value.lower() if isinstance(value, str) else "{a template}"
        for key, value in _walk(config)
        if key in ("action", "service", "service_template") and isinstance(value, (str, Template))
    }


def _entities(config: Any) -> set[str]:
    return {
        one.strip()
        for key, value in _walk(config)
        if key in ("entity_id", "scene") and isinstance(value, str) and "{" not in value
        for one in value.split(",")
        if ENTITY.fullmatch(one.strip())
    }


class Veil:
    """What the AI has no need to know is taken out before it is sent and put back in what it wrote."""

    def __init__(self) -> None:
        self.kept: list[Any] = []

    def _hide(self, text: Any) -> str:
        if text not in self.kept:
            self.kept.append(text)
        return f"«hidden {self.kept.index(text)}»"

    def cover(self, value: Any, key: str = "") -> Any:
        if isinstance(value, dict):
            return {name: self.cover(inner, str(name)) for name, inner in value.items()}
        if isinstance(value, list):
            return [self.cover(inner, key) for inner in value]
        if isinstance(value, (str, int)) and not isinstance(value, bool) and "{" not in str(value):
            if SECRET.fullmatch(key) or isinstance(value, int) and PERSONAL.fullmatch(str(value)):
                return self._hide(value)
        return PERSONAL.sub(lambda found: self._hide(found[0]), value) if isinstance(value, str) else value

    def mask(self, text: str) -> str:
        """The same for words of Home Assistant about the real thing."""
        for one in self.kept:
            if len(str(one)) > 3:
                text = text.replace(str(one), self._hide(one))
        return self.cover(text)

    def lift(self, value: Any) -> Any:
        if isinstance(value, dict):
            return {name: self.lift(inner) for name, inner in value.items()}
        if isinstance(value, list):
            return [self.lift(inner) for inner in value]
        if not isinstance(value, str):
            return value
        whole = HIDDEN.fullmatch(value)
        return self._known(whole) if whole else HIDDEN.sub(lambda found: str(self._known(found)), value)

    def _known(self, found: re.Match[str]) -> Any:
        number = int(found[0][8:-1])
        if number >= len(self.kept):
            raise InvalidDashboard(f"{found[0]} stands for nothing; copy such marks as they are")
        return self.kept[number]


def read(folder: str) -> House:
    """What the editor of Home Assistant can change. The rest of the configuration is not ours to touch."""
    found: House = {}
    for kind, (_, name) in KINDS.items():
        path = Path(folder) / name
        data = (load_yaml(str(path)) if path.is_file() else None) or {}
        if isinstance(data, list):
            data = {str(item["id"]): {k: v for k, v in item.items() if k != "id"} for item in reversed(data) if isinstance(item, dict) and "id" in item}
        found[kind] = json.loads(json.dumps(data, default=str))
    return found


def _write(folder: str, change: House) -> None:
    for kind, (_, name) in KINDS.items():
        if not change[kind]:
            continue
        path = Path(folder) / name
        data = load_yaml(str(path)) if path.is_file() else None
        if kind == "scripts":
            data = {**(data or {}), **change[kind]}
            data = {key: config for key, config in data.items() if config is not None}
        else:
            left, items = dict(change[kind]), []
            for item in data or []:
                # Of two with one id Home Assistant takes the first, and so does this.
                key = str(item.get("id"))
                if key not in left:
                    items.append(item)
                elif (config := left.pop(key)) is not None:
                    items.append({**config, "id": item["id"]})
            data = items + [{**config, "id": key} for key, config in left.items() if config is not None]
        write_utf8_file_atomic(str(path), dump(data))


async def _settle(hass: HomeAssistant, change: House) -> list[str]:
    """Make Home Assistant read what is written. Returns the ids it did not take."""
    registry, missing = er.async_get(hass), []
    for kind, (domain, _) in KINDS.items():
        if not change[kind]:
            continue
        for key, config in change[kind].items():
            if config is not None:
                # So that its entity is called as the widgets already call it.
                registry.async_get_or_create(domain, domain, key, suggested_object_id=key)
            elif entity_id := registry.async_get_entity_id(domain, domain, key):
                registry.async_remove(entity_id)
        await hass.services.async_call(domain, "reload", blocking=True)
        missing += [key for key, config in change[kind].items() if config is not None and not hass.states.get(entity_of(hass, kind, key))]
    return missing


async def apply(hass: HomeAssistant, change: House, expected: House | None = None) -> House:
    """Put it into the files of Home Assistant. Returns what puts it back.

    With `expected` only what still is as expected is touched: the person may have changed it since.
    """
    folder = hass.config.config_dir
    before = await hass.async_add_executor_job(read, folder)
    if expected:
        change = {kind: {key: config for key, config in change[kind].items() if before[kind].get(key) == expected[kind].get(key)} for kind in KINDS}
    back = {kind: {key: before[kind].get(key) for key in change[kind]} for kind in KINDS}
    try:
        await hass.async_add_executor_job(_write, folder, change)
        if missing := await _settle(hass, change):
            raise HomeAssistantError(f"Home Assistant does not read its automations or scripts: {', '.join(missing)} did not appear")
    except Exception:
        await hass.async_add_executor_job(_write, folder, back)
        await _settle(hass, back)
        raise
    return back


def entity_of(hass: HomeAssistant, kind: str, key: str) -> str:
    domain = KINDS[kind][0]
    return er.async_get(hass).async_get_entity_id(domain, domain, key) or f"{domain}.{key}"


async def _valid(hass: HomeAssistant, kind: str, key: str, config: dict[str, Any]) -> dict[str, Any]:
    check = valid_script if kind == "scripts" else valid_automation
    try:
        made = await check(hass, key, deepcopy(config))
    except Exception as err:  # noqa: BLE001 - the class of the error is not the same in every version
        raise InvalidDashboard(f"home.json, {kind}.{key}: {err}") from err
    if made is None:
        raise InvalidDashboard(f"home.json, {kind}.{key}: Home Assistant does not accept it")
    return dict(made)


async def check(hass: HomeAssistant, house: Any, now: House) -> None:
    """Raises InvalidDashboard with words the AI can act on."""

    def need(right: bool, text: str) -> None:
        if not right:
            raise InvalidDashboard(f"home.json: {text}")

    need(isinstance(house, dict) and set(house) <= set(KINDS), 'must be {"scripts": {}, "automations": {}}')
    need(all(isinstance(items, dict) for items in house.values()), "`scripts` and `automations` are objects by id")
    need(sum(map(len, house.values())) <= MAX_ITEMS, f"at most {MAX_ITEMS} at once")
    made = {f"script.{key}" for key, config in house.get("scripts", {}).items() if config is not None}
    for kind, items in house.items():
        for key, config in items.items():
            old = now[kind].get(key)
            where = f"{kind}.{key}"
            need(old is not None or bool(KEY.fullmatch(key)), f"{where}: an id is latin letters, digits and _")
            if config is None:
                need(old is not None, f"{where}: there is nothing to remove")
                continue
            need(isinstance(config, dict), f"{where} must be an object, or null to remove it")
            need(len(json.dumps(config)) <= MAX_BYTES, f"{where} is too long")
            need(isinstance(config.get("alias"), str) and bool(config["alias"].strip()), f"{where} needs an `alias`, its name for the user")
            made_of = await _valid(hass, kind, key, config)
            for service in (_services(config) | _services(made_of)) - _services(old):
                need("{" not in service, f"{where}: name the action plainly, not by a template")
                need(service not in FORBIDDEN and service.split(".")[0] not in FORBIDDEN, f"{where}: {service} is not allowed here")
            for entity_id in _entities(config) - _entities(old) - made:
                need(hass.states.get(entity_id) is not None, f"{where}: there is no {entity_id}")


def guarded(hass: HomeAssistant, house: House, layouts: list[Any]) -> list[str]:
    """The scripts on the dashboard that move a door, so that a touch by chance does not."""

    def risky(entity_id: str, seen: set[str]) -> bool:
        if entity_id in seen:
            return False
        seen.add(entity_id)
        # What is proposed and what it replaces: until it is kept, both can be started.
        config = house["scripts"].get(entity_id.removeprefix("script.")) or {}
        there = hass.data[SCRIPTS].get_entity(entity_id)
        services = _services(config) | _services(there and there.raw_config)
        entities = _entities(config) | set(entities_in_script(hass, entity_id))
        domains = {service.split(".")[0] for service in services}
        if domains & (GUARDED - {"cover"}) or "cover" in domains and not any(one.startswith("cover.") for one in entities):
            return True
        for entity_id in entities:
            state = hass.states.get(entity_id)
            shade = entity_id.startswith("cover.") and state and state.attributes.get("device_class") in SHADES
            if entity_id.split(".")[0] in GUARDED and not shade:
                return True
        return any(risky(one, seen) for one in entities | services if one.startswith("script."))

    bound = {value for _, value in _walk(layouts) if isinstance(value, str) and value.startswith("script.")}
    return [entity_id for entity_id in sorted(bound) if risky(entity_id, set())]


class Trial:
    """The proposed scripts and automations at work, in memory only: nothing of them is left behind."""

    def __init__(self, hass: HomeAssistant, notes: Path, tell: Callable[[dict[str, Any]], None]) -> None:
        self.hass = hass
        self.notes = notes
        self.tell = tell
        self.runs: deque[dict[str, Any]] = deque(maxlen=12)
        self.listening = False
        self._going: dict[str, tuple[Script, dict[str, Any]]] = {}
        self._detach: list[Callable[[], None]] = []
        self._conditions: list[Any] = []
        self._tasks: set[asyncio.Task[Any]] = set()

    def _spawn(self, work: Any) -> None:
        # Not at once: an event sent from inside another one waits until that is over, and the marks of the steps are events.
        task = self.hass.async_create_background_task(work, "pult trial", eager_start=False)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    def _changed(self) -> None:
        self.tell({"type": "runs", "runs": list(self.runs), "listening": self.listening})

    async def run(self, kind: str, key: str, config: dict[str, Any], context: Context, variables: dict[str, Any] | None = None) -> None:
        """Do its actions now, for real, and write down how each of them went."""
        of = f"{kind}/{key}"
        if of in self._going:
            if config.get("mode") != "restart":
                return
            await self.stop(of)
        made = await _valid(self.hass, kind, key, config)
        actions = made.get("sequence") or made.get("actions") or []
        actions = [actions] if isinstance(actions, dict) else list(actions)
        run = {
            "of": of, "name": config["alias"], "at": time.time() * 1000, "going": True, "config": config,
            "steps": [{"state": "wait"} for _ in actions],
        }
        marked: list[dict[str, Any]] = []
        for number, action in enumerate(actions):
            marked += [{"event": STEP, "event_data": {"run": run["at"], "step": number}}, action]
        script = Script(self.hass, marked, f"Pult {key}", "pult", variables=made.get("variables"), log_exceptions=False)
        self.runs.append(run)
        self._going[of] = script, run
        self._spawn(self._work(of, script, run, actions, context, variables))

    async def _work(self, of: str, script: Script, run: dict[str, Any], actions: list[Any], context: Context, variables: dict[str, Any] | None) -> None:
        steps, watching = run["steps"], []

        def finish(number: int) -> None:
            step = steps[number]
            if step["state"] == "now":
                step.update(state="sent", took=round(time.time() - step.pop("since"), 1))

        @callback
        def begun(event: Event) -> None:
            if event.data.get("run") != run["at"]:
                return
            number = event.data["step"]
            if number:
                finish(number - 1)
            steps[number].update(state="now", since=time.time())
            if wanted := self._wanted(actions[number]):
                watching.append(asyncio.ensure_future(self._watch(steps[number], wanted)))
            self._changed()

        off = self.hass.bus.async_listen(STEP, begun)
        try:
            await script.async_run(variables, context)
            if steps and not run.get("stopped"):
                finish(len(steps) - 1)
        except Exception as err:  # noqa: BLE001 - an action may fail in any way, and the person is to see how
            _LOGGER.info("A step of %s failed: %s", run["name"], err)
            if steps:
                broken = next((step for step in reversed(steps) if step["state"] != "wait"), steps[0])
                broken.pop("since", None)
                broken.update(state="failed", why=str(err) or type(err).__name__)
        finally:
            off()
            self._going.pop(of, None)
            for number, step in enumerate(steps):
                if step["state"] == "now" and "stop" in actions[number]:
                    finish(number)
                elif step["state"] == "now":
                    # Somebody stopped it, or a condition inside did.
                    step.pop("since", None)
                    step["state"] = "skipped"
                    run["halted"] = True
                elif step["state"] == "wait":
                    step["state"] = "skipped"
            self._changed()
            await script.async_unload()
        if watching:
            await asyncio.wait(watching)
        run["going"] = False
        self._changed()

    def _wanted(self, action: Any) -> tuple[set[str], Any] | None:
        """The entities of an action and the state they should come to, where that can be known."""
        if not isinstance(action, dict):
            return None
        service = str(action.get("action") or action.get("service") or "")
        if not (wanted := OUTCOME.get(service.partition(".")[2])):
            return None
        named = _entities({key: action.get(key) for key in ("target", "data", "entity_id")})
        entities = {entity_id for entity_id in named if entity_id.split(".")[0] not in SPEECHLESS}
        return (entities, wanted) if entities else None

    async def _watch(self, step: dict[str, Any], wanted: tuple[set[str], Any]) -> None:
        """The command being sent is not the door being open: wait for what the device itself says."""
        entities, right = wanted
        since = time.time()
        most = max(WAIT.get(entity_id.split(".")[0], 15) for entity_id in entities)
        step["asked"] = True
        silent = entities
        while time.time() - since < most and step["state"] in ("now", "sent"):
            silent = {
                entity_id for entity_id in entities
                if not (state := self.hass.states.get(entity_id)) or not (right(state.state) if callable(right) else state.state == right)
            }
            if not silent or time.time() - since > 3 and any(self.hass.states.is_state(entity_id, "jammed") for entity_id in silent):
                break
            await asyncio.sleep(0.25)
        if step["state"] in ("now", "sent"):
            step.pop("since", None)
            step.update(state="silent" if silent else "ok", took=round(time.time() - since, 1), who=sorted(silent))
            self._changed()

    async def stop(self, of: str | None = None) -> None:
        for key, (script, run) in list(self._going.items()):
            if of in (None, key):
                run["stopped"] = True
                await script.async_stop()
                self._going.pop(key, None)

    def forget(self) -> None:
        """The runs that are over. One under way stays on the screen, with its Stop."""
        self.runs = deque((run for run in self.runs if run["going"]), maxlen=12)

    async def listen(self, house: House) -> None:
        """Let the proposed automations wait for what starts them, and what they replace be silent meanwhile."""
        await self.quiet()
        ready = {key: await _valid(self.hass, "automations", key, config) for key, config in house["automations"].items() if config}
        off = [
            entity_id for key in house["automations"]
            if (state := self.hass.states.get(entity_id := entity_of(self.hass, "automations", key))) and state.state == "on"
        ]
        # Written first: whatever happens to us, they are turned on again.
        await self.hass.async_add_executor_job(self.notes.write_text, json.dumps(off), "utf-8")
        self.listening = True
        try:
            if off:
                await self.hass.services.async_call("automation", "turn_off", {"entity_id": off, "stop_actions": False}, blocking=True)
            for key, made in ready.items():
                await self._attach(key, house["automations"][key], made)
        except BaseException:
            await self.quiet()
            raise
        self._changed()

    async def _attach(self, key: str, config: dict[str, Any], made: dict[str, Any]) -> None:
        conditions = [await condition.async_from_config(self.hass, one) for one in made.get("conditions") or []]
        self._conditions += conditions

        async def fired(variables: dict[str, Any], context: Context | None = None) -> None:
            for number, holds in enumerate(conditions):
                try:
                    # None is a condition that is turned off.
                    right = holds(variables) is not False
                except HomeAssistantError as err:
                    _LOGGER.info("A condition of %s failed: %s", config["alias"], err)
                    right = False
                if not right:
                    self.runs.append({"of": f"automations/{key}", "name": config["alias"], "at": time.time() * 1000, "going": False, "steps": [], "held": number, "config": config})
                    self._changed()
                    return
            await self.run("automations", key, config, context or Context(), variables)

        def log(level: int, text: str, **more: Any) -> None:
            _LOGGER.log(level, "%s: %s", config["alias"], text, **more)

        if detach := await trigger.async_initialize_triggers(self.hass, made.get("triggers") or [], fired, "pult", config["alias"], log):
            self._detach.append(detach)

    async def quiet(self) -> None:
        """Stop listening and give their place back to the automations that were replaced."""
        while self._detach:
            self._detach.pop()()
        while self._conditions:
            if unload := getattr(self._conditions.pop(), "async_unload", None):
                unload()
        self.listening = False
        await self.restore()
        self._changed()

    async def restore(self) -> None:
        try:
            off = json.loads(await self.hass.async_add_executor_job(self.notes.read_text, "utf-8"))
        except (OSError, ValueError):
            return
        if off := [entity_id for entity_id in off if self.hass.states.get(entity_id)]:
            await self.hass.services.async_call("automation", "turn_on", {"entity_id": off}, blocking=True)
        await self.hass.async_add_executor_job(self.notes.unlink, True)

    async def close(self) -> None:
        await self.quiet()
        await self.stop()
        for task in self._tasks:
            task.cancel()
