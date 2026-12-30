"""Automations and scripts: what the AI proposes, a real try of it, and the files of Home Assistant it is kept in."""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from collections.abc import Callable, Iterator
from copy import deepcopy
from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.components.automation import EVENT_AUTOMATION_RELOADED
from homeassistant.components.automation.config import async_validate_config_item as valid_automation
from homeassistant.components.automation.const import DATA_COMPONENT
from homeassistant.components.automation.entity import AutomationEntity
from homeassistant.components.script import DOMAIN as SCRIPTS
from homeassistant.components.script.config import async_validate_config_item as valid_script
from homeassistant.components.script.entity import ScriptEntity
from homeassistant.core import Context, Event, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import condition, entity_registry as er, issue_registry as ir
from homeassistant.helpers.script import Script
from homeassistant.helpers.script_variables import ScriptVariables
from homeassistant.helpers.target import TargetSelection, async_extract_referenced_entity_ids
from homeassistant.helpers.template import Template
from homeassistant.util import slugify
from homeassistant.util.file import write_utf8_file_atomic
from homeassistant.util.yaml import dump, load_yaml

from .workspace import ENTITY, InvalidDashboard

_LOGGER = logging.getLogger(__name__)
KINDS = {"scripts": ("script", "scripts.yaml"), "automations": ("automation", "automations.yaml")}
KEY = re.compile(r"[a-z][a-z0-9_]{0,59}")
MAX_ITEMS = 20
MAX_BYTES = 32 * 1024
STEP = "pult_step"
TRY = "pult_try_"
# They reach past the devices of the home, and a line on the screen cannot tell what they would do.
FORBIDDEN = {"shell_command", "python_script", "pyscript", "rest_command", "hassio", "backup", "homeassistant.stop", "homeassistant.restart", "update.install"}
# A widget moves these only under a finger, and so must one that starts a script that does it.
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
CODE = re.compile(r"\d{4,8}")
COMPARED = re.compile(r"""((?:==\s*|["']))(\d{4,8})(?!\d)(?=["']|\s*[^\d."'])""")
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
        one.strip().lower()
        for key, value in _walk(config)
        if key in ("entity_id", "scene") and isinstance(value, str) and "{" not in value
        for one in value.split(",")
        if ENTITY.fullmatch(one.strip().lower())
    }


def _place(key: str, above: str) -> str:
    """Where a field stands: `triggers` of today and `trigger` of yesterday are the same place."""
    return ".".join(name for name in (above.removesuffix("s"), key) if name)


class Veil:
    """What the AI has no need to know is taken out before it is sent and put back in what it wrote."""

    def __init__(self) -> None:
        self.kept: list[Any] = []
        self._keys: list[set[str]] = []

    def _hide(self, text: Any, key: str) -> str:
        if text not in self.kept:
            self.kept.append(text)
            self._keys.append(set())
        self._keys[self.kept.index(text)].add(key)
        return f"«hidden {self.kept.index(text)}»"

    def cover(self, value: Any, key: str = "", above: str = "") -> Any:
        if isinstance(value, dict):
            return {name: self.cover(inner, str(name), key) for name, inner in value.items()}
        if isinstance(value, list):
            return [self.cover(inner, key, above) for inner in value]
        place = _place(key, above)
        if isinstance(value, (str, int)) and not isinstance(value, bool) and "{" not in str(value):
            if SECRET.fullmatch(key) or isinstance(value, int) and PERSONAL.fullmatch(str(value)):
                return self._hide(value, place)
            if key in ("state", "to", "from", "value") and isinstance(value, str) and CODE.fullmatch(value):
                return self._hide(value, place)
        if not isinstance(value, str):
            return value
        if "{" in value:
            value = COMPARED.sub(lambda found: found[1] + self._hide(found[2], place), value)
        return PERSONAL.sub(lambda found: self._hide(found[0], place), value)

    def shows(self, item: dict[str, Any]) -> bool:
        """Whether the state of an entity is a hidden value that something has written there."""
        text = item["id"].split(".")[0] in ("text", "input_text")
        return any(len(str(one)) > 5 and str(one) in item["state"] or text and str(one) == item["state"] for one in self.kept)

    def mask(self, text: str) -> str:
        """The same for words of Home Assistant about the real thing."""
        for one in self.kept:
            if len(str(one)) > 3:
                text = text.replace(str(one), self._hide(one, ""))
        return self.cover(text)

    def lift(self, value: Any, key: str = "", above: str = "") -> Any:
        if isinstance(value, dict):
            return {name: self.lift(inner, str(name), key) for name, inner in value.items()}
        if isinstance(value, list):
            return [self.lift(inner, key, above) for inner in value]
        if not isinstance(value, str):
            return value
        whole, place = HIDDEN.fullmatch(value), _place(key, above)
        real = self._known(whole, place) if whole else HIDDEN.sub(lambda found: str(self._known(found, place)), value)
        again = Veil().cover(real, key, above)
        for mark in HIDDEN.finditer(value):
            if str(self._known(mark, place)) in str(again):
                raise InvalidDashboard(f"{mark[0]} must stand as it stood, with nothing written around it")
        return real

    def _known(self, found: re.Match[str], key: str) -> Any:
        number = int(found[0][8:-1])
        if number >= len(self.kept):
            raise InvalidDashboard(f"{found[0]} stands for nothing; copy such marks as they are")
        # Anywhere else, as in a name, it would be read back in the open.
        if key not in self._keys[number]:
            raise InvalidDashboard(f"{found[0]} may stand only under {', '.join(sorted(self._keys[number] - {''}))}, where it was, and not under {key!r}")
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
        # One by one where that can be: reading them all would end a try that is still at work.
        for data in [{"id": key} for key in change[kind]] if domain == "automation" else [{}]:
            await hass.services.async_call(domain, "reload", data, blocking=True)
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
    registry = er.async_get(hass)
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
            named = {value for name, value in _walk(config) if name == "entity_id" and isinstance(value, str)}
            switches = {"switch", "homeassistant"}
            if any(one.platform == "hassio" and one.domain == "switch" and not one.disabled_by for one in registry.entities.values()):
                there = [node for _, node in _walk(old)]
                for _, node in _walk(config):
                    clear = not isinstance(node, dict) or not {"action", "service", "service_template"} & set(node) or node in there or _aimed(hass, node, switches) is not None
                    need(clear, f"{where}: name the switches one by one, without `all` and templates; those of the system are not allowed here")
            for one in named | _members(config) | (_aimed(hass, config, switches) or set()):
                entry = registry.async_get(one)
                need(not entry or entry.platform != "hassio", f"{where}: {one} belongs to the system, it is not allowed here")
            entry = registry.async_get(entity_of(hass, kind, key))
            need(not entry or not entry.disabled_by, f"{where} is disabled in the settings of Home Assistant; the user has to enable it there first")


def _members(config: Any) -> set[str]:
    """The entities a scene is made of on the spot, which are not under `entity_id`."""
    return {
        str(one).lower()
        for key, value in _walk(config)
        if key in ("entities", "snapshot_entities") and isinstance(value, (dict, list))
        for one in value
        if ENTITY.fullmatch(str(one).lower())
    }


def _aimed(hass: HomeAssistant, config: Any, domains: set[str]) -> set[str] | None:
    """The entities its actions reach by an area, a device or a label too. None when nobody can tell beforehand."""
    found: set[str] = set()
    for _, node in _walk(config):
        if not isinstance(node, dict):
            continue
        if node.get("domain") in GUARDED & domains and "device_id" in node:
            return None
        for service in _services({key: node.get(key) for key in ("action", "service", "service_template")}):
            domain = service.split(".")[0]
            if "{" in service or service == "conversation.process" and domains & GUARDED:
                return None
            if domain not in domains:
                continue
            aim: dict[str, list[str]] = {}
            for key, value in _walk({key: node.get(key) for key in ("target", "data", "data_template", "entity_id")}):
                if isinstance(value, (dict, list)) or value is None:
                    continue
                if key in ("target", "data", "data_template"):
                    return None
                if key in ("entity_id", "area_id", "floor_id", "label_id", "device_id"):
                    if "{" in str(value):
                        return None
                    aim.setdefault(key, []).extend(one.strip() for one in str(value).split(","))
            try:
                aim["entity_id"] = er.async_validate_entity_ids(er.async_get(hass), aim.get("entity_id", []))
            except vol.Invalid:
                return None
            reached = async_extract_referenced_entity_ids(hass, TargetSelection(aim))
            hit = {one for one in reached.referenced | reached.indirectly_referenced if domain in ("homeassistant", one.split(".")[0])}
            if domain in GUARDED and not hit:
                return None
            found |= hit
    return found


def guarded(hass: HomeAssistant, house: House, asked: list[str]) -> list[str]:
    """Those of the scripts, scenes and automations that move a door, so that a touch by chance does not."""

    def risky(entity_id: str, seen: set[str]) -> bool:
        if entity_id in seen:
            return False
        seen.add(entity_id)
        domain = entity_id.split(".")[0]
        state = hass.states.get(entity_id)
        if domain in GUARDED and not (domain == "cover" and state and state.attributes.get("device_class") in SHADES):
            return True
        # A scene or a group tells what it is made of.
        entities = _entities({"entity_id": list(state.attributes.get("entity_id") or [])}) if state else set()
        works: list[Any] = []
        if domain == "script":
            # What is proposed and what it replaces: until it is kept, both can be started.
            works.append(house["scripts"].get(entity_id.removeprefix("script.")))
            if there := hass.data[SCRIPTS].get_entity(entity_id):
                works.append(there.raw_config)
                if made := getattr(there, "script", None):
                    works.append(made.sequence)
        elif domain == "automation" and (there := hass.data[DATA_COMPONENT].get_entity(entity_id)):
            if made := getattr(there, "action_script", None):
                works.append(made.sequence)
        for config in works:
            services = _services(config)
            aimed = _aimed(hass, config, GUARDED | {"homeassistant", "script", "scene", "automation"})
            if aimed is None or {service.split(".")[0] for service in services} & (GUARDED - {"cover"}):
                return True
            found = aimed | _entities(config) | _members(config) | {service for service in services if service.startswith("script.")}
            # Turning an automation on or off starts nothing.
            entities |= {one for one in found if not one.startswith("automation.") or "automation.trigger" in services}
        return any(risky(one, seen) for one in entities)

    return [entity_id for entity_id in asked if risky(entity_id, set())]


class Told(Script):
    """A script of Home Assistant itself that also tells how each of its steps goes."""

    def __init__(self, trial: Trial, of: str, config: dict[str, Any], made: dict[str, Any], variables: Any = None) -> None:
        actions = made.get("sequence") or made.get("actions") or []
        self._actions = [actions] if isinstance(actions, dict) else list(actions)
        self._trial = trial
        self._of = of
        self._config = config
        mark = Template("{{ pult_run }}", trial.hass)
        marked: list[dict[str, Any]] = []
        for number, action in enumerate(self._actions):
            marked += [{"event": STEP, "event_data": {"run": mark, "step": number}}, action]
        super().__init__(
            trial.hass, marked, f"Pult {of}", "pult", variables=variables, log_exceptions=False,
            script_mode=made["mode"], max_runs=made["max"], max_exceeded=made["max_exceeded"],
        )

    async def async_run(self, run_variables: Any = None, context: Context | None = None, started_action: Callable[[], Any] | None = None) -> Any:
        # An event sent from inside another one waits until that is over, and the marks of the steps are events.
        await asyncio.sleep(0)
        trial, actions, watching = self._trial, self._actions, []
        number = trial.next_number()
        steps: list[dict[str, Any]] = [{"state": "wait"} for _ in actions]
        run = {"of": self._of, "name": self._config["alias"], "at": time.time() * 1000, "going": True, "config": self._config, "steps": steps}

        def started() -> None:
            trial.add(run)
            if context:
                ours = {one for _, one, _ in trial.started}
                busy = {state.entity_id for state in trial.hass.states.async_all("script") if state.state == "on" and state.context.id not in ours}
                trial.started = [*trial.started[-99:], (run, context.id, busy)]
            trial.going[number] = self._of, self, run
            if started_action:
                started_action()

        def finish(step: dict[str, Any]) -> None:
            if step["state"] == "now":
                step.update(state="sent", took=round(time.time() - step.pop("since"), 1))

        @callback
        def begun(event: Event) -> None:
            if event.data.get("run") != number:
                return
            at = event.data["step"]
            if at:
                finish(steps[at - 1])
            steps[at].update(state="now", since=time.time())
            if wanted := trial.wanted(actions[at]):
                entities, right = wanted
                if waited := {one for one in entities if not trial.holds(one, right)}:
                    watching.append(trial.hass.async_create_background_task(trial.watch(steps[at], waited, right), "pult watch"))
                else:
                    # As it was before the command, so nothing can tell whether the device has heard it.
                    steps[at]["already"] = True
            trial.changed()

        if self.script_mode == "restart":
            for _, script, before in trial.going.values():
                if script is self:
                    before["stopped"] = True
        off = trial.hass.bus.async_listen(STEP, begun)
        try:
            result = await super().async_run({**(run_variables or {}), "pult_run": number}, context, started)
            if steps and not run.get("stopped"):
                finish(steps[-1])
            return result
        except Exception as err:
            if steps:
                broken = next((step for step in reversed(steps) if step["state"] != "wait"), steps[0])
                broken.pop("since", None)
                broken.update(state="failed", why=str(err) or type(err).__name__)
            raise
        finally:
            off()
            if trial.going.pop(number, None):
                for step, action in zip(steps, actions, strict=True):
                    if step["state"] == "now" and "stop" in action:
                        finish(step)
                    elif step["state"] == "now":
                        # Somebody stopped it, or a condition inside did.
                        step.pop("since", None)
                        step["state"] = "skipped"
                        run["halted"] = True
                    elif step["state"] == "wait":
                        step["state"] = "skipped"
                trial.changed()
                trial.spawn(trial.over(run, watching))


class Helper(ScriptEntity):
    """A proposed script under a name for the time of the try."""

    lost: Callable[[], None] | None = None

    async def async_will_remove_from_hass(self) -> None:
        await super().async_will_remove_from_hass()
        # Home Assistant reads all scripts anew when the person saves one, and drops this one.
        if self.lost:
            self.lost()


class Held:
    """The conditions of an automation, which also tell the one that did not hold."""

    def __init__(self, trial: Trial, of: str, config: dict[str, Any], checks: list[Any], conditions: list[Any]) -> None:
        self.config = conditions
        self._trial = trial
        self._run = {"of": of, "name": config["alias"], "going": False, "steps": [], "config": config}
        self._checks = checks

    def async_check(self, variables: Any = None) -> bool:
        for number, one in enumerate(self._checks):
            try:
                # None is a condition that is turned off.
                if one.async_check(variables=variables) is not False:
                    continue
            except HomeAssistantError as err:
                _LOGGER.info("A condition of %s failed: %s", self._run["name"], err)
            self._trial.add({**self._run, "at": time.time() * 1000, "held": number})
            self._trial.changed()
            return False
        return True

    def async_unload(self) -> None:
        for one in self._checks:
            one.async_unload()


class Trial:
    """What is proposed, at work. Home Assistant itself runs it, so it does what it will do when it is kept.

    It is in memory only: a restart leaves nothing of it.
    """

    def __init__(self, hass: HomeAssistant, notes: Path, tell: Callable[[dict[str, Any]], None], lock: asyncio.Lock) -> None:
        self.hass = hass
        self.notes = notes
        self.tell = tell
        self.lock = lock
        self.runs: list[dict[str, Any]] = []
        self.going: dict[int, tuple[str, Told, dict[str, Any]]] = {}
        self._number = 0
        # What is made of a proposal, with the config it is made of: a script, or an automation of Home Assistant.
        self._made: dict[str, tuple[dict[str, Any], Told | AutomationEntity]] = {}
        self._tasks: set[asyncio.Task[Any]] = set()
        self._off: Callable[[], None] | None = None
        self._replaced: list[str] = []
        # The runs with their contexts, which a script they have started carries too, and the scripts that were at work before.
        self.started: list[tuple[dict[str, Any], str, set[str]]] = []
        # The proposed scripts under names for the time of the try, for what is tried to call.
        self._helpers: dict[str, Helper] = {}
        self._names: dict[str, str] = {}

    @property
    def listening(self) -> bool:
        return any(isinstance(one, AutomationEntity) and one.is_on and self._alive(one) for _, one in self._made.values())

    def _alive(self, one: AutomationEntity) -> bool:
        return self.hass.data[DATA_COMPONENT].get_entity(one.entity_id) is one

    def add(self, run: dict[str, Any]) -> None:
        self.runs.append(run)
        # One under way stays on the screen, with its Stop.
        if len(self.runs) > 12 and (over := next((one for one in self.runs if not one["going"]), None)):
            self.runs.remove(over)

    def next_number(self) -> int:
        self._number += 1
        return self._number

    def spawn(self, work: Any) -> None:
        task = self.hass.async_create_background_task(work, "pult trial", eager_start=False)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    def changed(self) -> None:
        self.tell({"type": "runs", "runs": list(self.runs), "listening": self.listening})

    async def _ready(self, kind: str, key: str, config: dict[str, Any]) -> Told | AutomationEntity:
        of = f"{kind}/{key}"
        had = self._made.get(of)
        if had and had[0] == config and (kind == "scripts" or self._alive(had[1])):
            return had[1]
        made = await _valid(self.hass, kind, key, self._renamed(config, self._names))
        if kind == "scripts":
            one: Told | AutomationEntity = Told(self, of, config, made, made.get("variables"))
        else:
            conditions = made.get("conditions") or []
            checks = [await condition.async_from_config(self.hass, part) for part in conditions]
            early, variables = made.get("trigger_variables"), made.get("variables")
            if early:
                variables = ScriptVariables({**early.as_dict(), **(variables.as_dict() if variables else {})})
            word = "проба" if self.hass.config.language == "ru" else "a try"
            # With no id it leaves nothing in the registry.
            one = AutomationEntity(
                None, f"{config['alias']} ({word})", made.get("triggers") or [],
                Held(self, of, config, checks, conditions) if conditions else None,
                Told(self, of, config, made), False, variables, early, config, None, made["trace"],
            )
            # A number, since the one before may still be at work.
            one.entity_id = f"automation.{TRY}{slugify(key)}_{self.next_number()}"
            await self.hass.data[DATA_COMPONENT].async_add_entities([one])
        await self._drop(of)
        self._made[of] = config, one
        return one

    async def _drop(self, of: str) -> None:
        """Take it away. What it is doing is brought to an end first, unless somebody stops it."""
        _, one = self._made.pop(of, (None, None))
        if one is None:
            return
        script = one.action_script if isinstance(one, AutomationEntity) else one
        if isinstance(one, AutomationEntity) and one.is_on:
            await one.async_turn_off(stop_actions=False)

        async def away() -> None:
            while script.is_running:
                await asyncio.sleep(0.5)
            if isinstance(one, AutomationEntity):
                if self._alive(one):
                    await one.async_remove()
                for domain, issue in list(ir.async_get(self.hass).issues):
                    if domain == "automation" and issue.startswith(f"{one.entity_id}_"):
                        ir.async_delete_issue(self.hass, domain, issue)
            else:
                await script.async_unload()

        if script.is_running:
            self.spawn(away())
        else:
            await away()

    def helping(self) -> bool:
        """Whether a proposed script is at work: Home Assistant would cut it short by reading its scripts anew."""
        return any(one.unique_id.startswith(TRY) and (one.is_on or self.going) for one in self.hass.data[SCRIPTS].entities)

    def _renamed(self, value: Any, names: dict[str, str], key: str = "") -> Any:
        """The same, calling the scripts of the proposal and not those of the same name in Home Assistant."""
        if isinstance(value, dict):
            return {name: self._renamed(inner, names, str(name)) for name, inner in value.items()}
        if isinstance(value, list):
            return [self._renamed(inner, names, key) for inner in value]
        if isinstance(value, str) and (key in ("entity_id", "action", "service", "service_template") or "{" in value):
            for script, name in names.items():
                for old in {f"script.{script}", entity_of(self.hass, "scripts", script)}:
                    value = re.sub(rf"(?<![\w.]){re.escape(old)}(?!\w)", name, value, flags=re.IGNORECASE)
        return value

    async def _help(self, house: House) -> None:
        """Give Home Assistant the proposed scripts that the others call."""
        component, scripts = self.hass.data[SCRIPTS], {key: config for key, config in house["scripts"].items() if config}
        called = [key for key in scripts if self._renamed(house, {key: "script.other"}) != house]
        if set(called) == set(self._helpers) and all(component.get_entity(one.entity_id) is one for one in self._helpers.values()):
            return
        for of in list(self._made):
            await self._drop(of)
        self._dismiss()
        # The names first: they may call each other.
        names = {key: f"{TRY}{key}_{self.next_number()}" for key in called}
        self._names = {key: f"script.{name}" for key, name in names.items()}
        for key, name in names.items():
            config = self._renamed(scripts[key], self._names)
            self._helpers[key] = Helper(self.hass, name, await _valid(self.hass, "scripts", name, config), config, None)
        await component.async_add_entities(list(self._helpers.values()))
        for one in self._helpers.values():
            one.lost = lambda: self.spawn(self._recheck())

    def _dismiss(self) -> None:
        """Take these scripts away, once nothing that calls them is at work."""
        helpers, self._helpers, self._names = list(self._helpers.values()), {}, {}
        if not helpers:
            return
        for one in helpers:
            one.lost = None
        calling = set(self.going)

        async def away() -> None:
            while calling & set(self.going) or any(one.script.is_running for one in helpers):
                await asyncio.sleep(0.5)
            for one in helpers:
                if self.hass.data[SCRIPTS].get_entity(one.entity_id) is one:
                    await one.async_remove()
            self._sweep()

        self.spawn(away())

    def _sweep(self) -> None:
        """A script always enters the registry, and what is left there of a try would stay for good."""
        registry = er.async_get(self.hass)
        for entry in list(registry.entities.values()):
            if entry.platform == SCRIPTS and entry.unique_id.startswith(TRY) and not self.hass.data[SCRIPTS].get_entity(entry.entity_id):
                registry.async_remove(entry.entity_id)

    async def run(self, house: House, kind: str, key: str, context: Context) -> None:
        """Do its actions now, for real, and write down how each of them went."""
        if self._off is None:
            await self._help(house)
        config = house[kind][key]
        one = await self._ready(kind, key, config)
        state = self.hass.states.get(entity_of(self.hass, kind, key))
        if isinstance(one, AutomationEntity):
            work = one.async_trigger({"trigger": {"platform": None}}, context, True)
        else:
            work = one.async_run({"this": state and state.as_dict()}, context)
        self.spawn(self._told(work))

    async def _told(self, work: Any) -> None:
        try:
            await work
        except Exception as err:  # noqa: BLE001 - an action may fail in any way, and its step already says how
            _LOGGER.info("A try failed: %s", err)

    def _left(self, run: dict[str, Any]) -> list[str]:
        """The scripts that a run has started and that are still at work."""
        return [
            state.entity_id for state in self.hass.states.async_all("script") if state.state == "on"
            for one, context, busy in self.started if one is run and state.context.id == context and state.entity_id not in busy
        ]

    async def over(self, run: dict[str, Any], watching: list[asyncio.Task[Any]]) -> None:
        if watching:
            await asyncio.wait(watching)
        # A script it has started and not waited for is still its work, with its Stop.
        while self._left(run):
            await asyncio.sleep(0.5)
        run["going"] = False
        self.changed()

    def wanted(self, action: Any) -> tuple[set[str], Any] | None:
        """The entities of an action and the state they should come to, where that can be known."""
        if not isinstance(action, dict):
            return None
        service = str(action.get("action") or action.get("service") or "")
        if not (right := OUTCOME.get(service.partition(".")[2])):
            return None
        named = _entities({key: action.get(key) for key in ("target", "data", "entity_id")})
        entities = {entity_id for entity_id in named if entity_id.split(".")[0] not in SPEECHLESS}
        return (entities, right) if entities else None

    def holds(self, entity_id: str, right: Any) -> bool:
        state = self.hass.states.get(entity_id)
        return bool(state) and (right(state.state) if callable(right) else state.state == right)

    async def watch(self, step: dict[str, Any], entities: set[str], right: Any) -> None:
        """The command being sent is not the door being open: wait for what the device itself says."""
        since = time.time()
        most = max(WAIT.get(entity_id.split(".")[0], 15) for entity_id in entities)
        step["asked"] = True
        silent = entities
        while time.time() - since < most and step["state"] in ("now", "sent"):
            silent = {entity_id for entity_id in entities if not self.holds(entity_id, right)}
            if not silent or time.time() - since > 3 and any(self.hass.states.is_state(entity_id, "jammed") for entity_id in silent):
                break
            await asyncio.sleep(0.25)
        if step["state"] in ("now", "sent"):
            step.pop("since", None)
            step.update(state="silent" if silent else "ok", took=round(time.time() - since, 1), who=sorted(silent))
            self.changed()

    async def stop(self, of: str | None = None) -> None:
        mine = [(script, run) for whose, script, run in self.going.values() if of in (None, whose)]
        # Stopping a script ends all its runs at once.
        for _, run in mine:
            run["stopped"] = True
        for script, _ in mine:
            await script.async_stop()
        for run in self.runs:
            if of in (None, run["of"]) and (on := self._left(run)):
                run["stopped"] = True
                await self.hass.services.async_call("script", "turn_off", {"entity_id": on}, blocking=True)

    def forget(self) -> None:
        """The runs that are over. One under way stays on the screen, with its Stop."""
        self.runs = [run for run in self.runs if run["going"]]
        self.started = [one for one in self.started if one[0]["going"]]

    async def listen(self, house: House) -> None:
        """Let the proposed automations wait for what starts them, and what they replace be silent meanwhile."""
        await self.quiet()
        await self._help(house)
        ready = [await self._ready("automations", key, config) for key, config in house["automations"].items() if config]
        off = [
            entity_id for key in house["automations"]
            if self.hass.states.is_state(entity_id := entity_of(self.hass, "automations", key), "on")
        ]
        # Written first: whatever happens to us, they are turned on again.
        await self.hass.async_add_executor_job(self.notes.write_text, json.dumps(off), "utf-8")
        self._replaced = off
        self._off = self.hass.bus.async_listen(EVENT_AUTOMATION_RELOADED, self._reloaded)
        try:
            if off:
                await self.hass.services.async_call("automation", "turn_off", {"entity_id": off, "stop_actions": False}, blocking=True)
            for one in ready:
                await one.async_turn_on()
        except BaseException:
            await self.quiet()
            raise
        self.changed()

    @callback
    def _reloaded(self, _: Event) -> None:
        self.spawn(self._recheck())

    async def _recheck(self) -> None:
        """Reading its files anew, Home Assistant drops the try, or turns on what it replaces: that ends it."""
        async with self.lock:
            gone = any(self.hass.data[SCRIPTS].get_entity(one.entity_id) is not one for one in self._helpers.values())
            if self._off and (gone or not self.listening or any(self.hass.states.is_state(one, "on") for one in self._replaced)):
                await self.quiet()

    async def quiet(self) -> None:
        """End the try and give their place back to the automations that were replaced."""
        if self._off:
            self._off()
            self._off = None
        for of in list(self._made):
            await self._drop(of)
        self._dismiss()
        await self.restore()
        self.changed()

    async def restore(self) -> None:
        self._sweep()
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
        if self._tasks:
            await asyncio.wait(self._tasks, timeout=2)
        for task in self._tasks:
            task.cancel()
