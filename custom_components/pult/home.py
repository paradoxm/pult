"""What the home is made of, and the dashboard it starts with."""

from __future__ import annotations

import re
from typing import Any

from homeassistant.core import HomeAssistant, State
from homeassistant.helpers import (
    area_registry as ar,
    device_registry as dr,
    entity_registry as er,
    floor_registry as fr,
)

ALERTS = {"door", "window", "opening", "garage_door", "moisture", "smoke", "gas", "carbon_monoxide", "problem"}


# What a widget can be told to do. Other attributes are given by name only: some hold places and keys.
ABILITY = re.compile(
    r"(min|max|supported|available)_.*|.*_(modes?|types|step|action|features)|min|max|step|mode|options"
    r"|(source|sound_mode|effect|fan_speed|activity)_list"
    r"|current_position|percentage|assumed_state"
)


# Service entities whose state is a plain setting. Others may tell an address, a network or a serial number.
PLAIN = ("binary_sensor", "button", "number", "select", "switch", "update")


def _is_private(state: State, entry: er.RegistryEntry | None) -> bool:
    if state.domain in ("text", "input_text") and state.attributes.get("mode") == "password":
        return True
    service = entry and entry.entity_category
    return bool(service) and state.domain not in PLAIN and "unit_of_measurement" not in state.attributes


def abilities(hass: HomeAssistant) -> list[dict[str, Any]]:
    """The attributes of every entity, for the AI to look one up in."""
    registry = er.async_get(hass)
    found = []
    for state in hass.states.async_all():
        entry = registry.async_get(state.entity_id)
        if entry and entry.hidden_by:
            continue
        shown = {
            key: value if ABILITY.fullmatch(str(key)) and len(str(value)) <= 1500 else "…"
            for key, value in state.attributes.items()
            if key not in ("friendly_name", "icon", "entity_picture", "access_token")
        }
        found.append({"id": state.entity_id, "attributes": shown})
    return found


def entities(hass: HomeAssistant, service: bool = False) -> list[dict[str, Any]]:
    """The entities a person would put on a dashboard: no hidden and, unless asked, no service ones."""
    areas, devices, registry = ar.async_get(hass), dr.async_get(hass), er.async_get(hass)
    found = []
    for state in hass.states.async_all():
        entry = registry.async_get(state.entity_id)
        if entry and entry.hidden_by:
            continue
        # A battery is a service entity, and yet the one people want to hear about.
        is_battery = state.attributes.get("device_class") == "battery"
        if not service and entry and entry.entity_category and not is_battery:
            continue
        area_id = entry.area_id if entry else None
        if entry and not area_id and entry.device_id:
            device = devices.async_get(entry.device_id)
            area_id = device.area_id if device else None
        area = areas.async_get_area(area_id) if area_id else None
        item = {
            "id": state.entity_id,
            "name": state.name,
            "state": "…" if _is_private(state, entry) else state.state[:60],
            "area": area.name if area else None,
            "area_id": area.id if area else None,
            "floor_id": area.floor_id if area else None,
        }
        for key in ("device_class", "unit_of_measurement"):
            if state.attributes.get(key):
                item[key] = state.attributes[key]
        found.append(item)
    return found


def starting_layout(hass: HomeAssistant) -> dict[str, Any]:
    """A page for the home and one for each floor Home Assistant knows."""
    russian = hass.config.language == "ru"
    items = entities(hass)
    by_area: dict[str, list[dict[str, Any]]] = {}
    for item in items:
        if item["area_id"]:
            by_area.setdefault(item["area_id"], []).append(item)

    def pick(area_id: str, domain: str, device_class: str | None = None) -> str | None:
        for item in by_area.get(area_id, []):
            if item["id"].startswith(f"{domain}.") and (
                device_class is None or item.get("device_class") == device_class
            ):
                return item["id"]
        return None

    count = 0

    def widget(module: str, w: int, h: int, bind: dict[str, Any], **options: Any) -> dict[str, Any]:
        nonlocal count
        count += 1
        made = {"id": f"w{count}", "module": module, "w": w, "h": h, "bind": bind}
        return {**made, "options": options} if options else made

    floors = sorted(fr.async_get(hass).async_list_floors(), key=lambda f: (f.level or 0, f.name))
    levels = {f.floor_id: f.level or 0 for f in floors}
    areas = ar.async_get(hass).async_list_areas()
    areas = sorted(areas, key=lambda a: (levels.get(a.floor_id, 99), a.name))
    lit = [a for a in areas if pick(a.id, "light")]
    # The first instrument is a room that has everything, if there is one.
    main = next((a for a in lit if pick(a.id, "climate")), lit[0] if lit else None)
    warm = next(
        (a for a in ([main] if main else []) + areas if pick(a.id, "climate")), None
    )

    weather = next((i["id"] for i in items if i["id"].startswith("weather.")), None)
    watched = [i["id"] for i in items if i.get("device_class") in ALERTS and "binary_" in i["id"]]
    watched += [
        i["id"]
        for i in items
        if i.get("device_class") == "battery" and i["id"].startswith(("sensor.", "binary_sensor."))
    ]
    home = [
        widget("clock", 4, 1, {"weather": weather} if weather else {}),
        widget("alerts", 8, 1, {"watch": watched[:150]}),
    ]
    if main:
        home.append(widget("light", 7, 4, {"light": pick(main.id, "light")}, title=main.name))
    if warm:
        climate = pick(warm.id, "climate")
        home.append(widget("climate", 5, 2, {"climate": climate}, title=warm.name))
    player = next((i["id"] for i in items if i["id"].startswith("media_player.")), None)
    if player:
        home.append(widget("media", 5, 2, {"player": player}))
    for area in [a for a in lit if a is not main][:6]:
        home.append(widget("room", 2, 2, {"light": pick(area.id, "light")}, title=area.name))
    pages = [{"id": "home", "title": "Дом" if russian else "Home", "widgets": home}]

    for floor in floors:
        widgets = []
        for area in [a for a in areas if a.floor_id == floor.floor_id]:
            if light := pick(area.id, "light"):
                widgets.append(widget("room", 2, 2, {"light": light}, title=area.name))
            if climate := pick(area.id, "climate"):
                widgets.append(widget("climate", 4, 2, {"climate": climate}, title=area.name))
            elif value := pick(area.id, "sensor", "temperature"):
                widgets.append(widget("graph", 4, 2, {"value": value}, title=area.name))
        if widgets:
            page_id = f"floor_{floor.floor_id}"[:40]
            pages.append({"id": page_id, "title": floor.name, "widgets": widgets})
    return {"pages": pages}
