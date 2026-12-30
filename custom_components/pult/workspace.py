"""The dashboard as files: what is on screen, what the AI proposed, and older versions.

Nothing here lives in the integration's own folder, which an update replaces.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import shutil
from pathlib import Path
from typing import Any

_LOGGER = logging.getLogger(__name__)
COLUMNS = 12
MAX_ROWS = 12
MAX_MODULE_BYTES = 64 * 1024
MAX_STYLE_BYTES = 8 * 1024
MAX_WIDGETS = 200
KEEP_VERSIONS = 50
PICTURE = re.compile(r"/local/[\w./ -]{1,200}\.(svg|png|jpe?g|webp|avif|gif)", re.IGNORECASE)
FITS = ("cover", "contain", "fill")
TABS = ("top", "bottom", "left", "none")
ANCHORS = (
    *("top-left", "top", "top-right"),
    *("left", "center", "right"),
    *("bottom-left", "bottom", "bottom-right"),
)

NAME = re.compile(r"[a-z][a-z0-9_-]{0,39}")
ENTITY = re.compile(r"[a-z0-9_]+\.[a-z0-9_]+")
THEME_KEY = re.compile(r"[a-z][a-z0-9-]{0,30}")
# A theme value lands inside a <style> element, so nothing that could end a declaration.
THEME_VALUE = re.compile(r"[^;{}<>\\@]{1,200}")
CALLS = re.compile(r"([\w-]*)\s*\(")
# Those that draw. Any other may fetch a picture, and its address could carry the state of the home away.
CSS_CALLS = {
    "", "rgb", "rgba", "hsl", "hsla", "hwb", "lab", "lch", "oklab", "oklch", "color", "color-mix", "light-dark", "var", "calc", "min", "max", "clamp",
    "linear-gradient", "radial-gradient", "conic-gradient", "repeating-linear-gradient", "repeating-radial-gradient", "repeating-conic-gradient",
    "blur", "brightness", "contrast", "saturate", "drop-shadow", "opacity", "hue-rotate", "grayscale", "invert", "sepia", "cubic-bezier", "steps", "linear",
    "translate", "translatex", "translatey", "rotate", "scale", "scalex", "scaley", "skew", "matrix", "perspective", "env", "minmax", "repeat", "fit-content",
    "inset", "circle", "ellipse", "polygon", "round", "mod", "rem", "abs", "sign", "sin", "cos", "tan", "pow", "sqrt",
}

BUILTIN = Path(__file__).parent / "modules"
STYLE = Path(__file__).parent / "STYLE.md"


class InvalidDashboard(Exception):
    """The files do not make a dashboard. The message is written for the AI and the user."""


def _number(value: Any) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)


def _need(ok: Any, message: str) -> None:
    if not ok:
        raise InvalidDashboard(message)


def _int(value: Any, low: int, high: int) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and low <= value <= high


FIELDS = {
    "the dashboard": {"pages", "windows", "pinned", "tabs", "ai"},
    "a page": {"id", "title", "hidden", "screen", "behind", "widgets"},
    "a window": {"id", "title", "w", "show", "widgets"},
    "a widget": {
        *("id", "module", "w", "h", "bind", "options"),
        *("place", "show", "look", "screen", "behind", "confirm"),
    },
    "`place`": {"x", "y", "on", "at", "pin", "size", "offset", "spot"},
    "`show`": {"entity", "state", "above", "below", "stay"},
    "`behind`": {"camera", "image", "fit"},
}


def _odd_fields(layout: dict[str, Any]) -> set[tuple[str, str, str]]:
    found = set()

    def look(value: Any, what: str, owner: str = "") -> None:
        if isinstance(value, dict):
            found.update((what, owner, key) for key in set(value) - FIELDS[what])

    look(layout, "the dashboard")
    windows, pinned = layout.get("windows", []), layout.get("pinned", [])
    for what, holders in (("a page", layout["pages"]), ("a window", windows)):
        for holder in holders:
            look(holder, what, holder["id"])
            look(holder.get("behind"), "`behind`", holder["id"])
            look(holder.get("show"), "`show`", holder["id"])
    for holder in (*layout["pages"], *windows, {"widgets": pinned}):
        for widget in holder["widgets"]:
            look(widget, "a widget", widget["id"])
            look(widget.get("place"), "`place`", widget["id"])
            look(widget.get("behind"), "`behind`", widget["id"])
            look(widget.get("show"), "`show`", widget["id"])
    return found


def check_fields(layout: dict[str, Any], before: dict[str, Any] | None = None) -> None:
    """Refuse a field nobody reads: the AI would say it is done, and nothing would change.

    What was there `before` the request is not its fault.
    """
    odd = _odd_fields(layout) - (_odd_fields(before) if before else set())
    if odd:
        raise InvalidDashboard(
            "; ".join(
                f"{what}{f' ({owner})' if owner else ''} has no field {key!r}, "
                f"it knows {', '.join(sorted(FIELDS[what]))}"
                for what, owner, key in sorted(odd)
            )
        )


def _check_id(value: Any, taken: set[str], what: str) -> None:
    _need(isinstance(value, str) and NAME.fullmatch(value), f"bad {what} id {value!r}")
    _need(value not in taken, f"{what} id {value!r} is used twice")
    taken.add(value)


def _check_entity(value: Any, entities: set[str] | None, where: str) -> None:
    _need(isinstance(value, str) and ENTITY.fullmatch(value), f"{where}: {value!r} is not an entity id")
    _need(entities is None or value in entities, f"{where}: there is no entity {value!r}")


def _check_show(show: Any, entities: set[str] | None, where: str) -> None:
    """The condition under which a widget is seen or a window opens itself."""
    _need(isinstance(show, dict), f"{where}: `show` must be an object")
    _check_entity(show.get("entity"), entities, f"{where}, `show`")
    _need(
        show["entity"].startswith("event.") or {"state", "above", "below"} & set(show),
        f"{where}: `show` needs `state`, `above` or `below`",
    )
    _need(_int(show.get("stay", 0), 0, 3600), f"{where}: `show.stay` must be 0–3600 seconds")
    states = show.get("state", [])
    _need(
        isinstance(states, str) or (isinstance(states, list) and all(isinstance(i, str) for i in states)),
        f"{where}: `show.state` must be text or a list of texts",
    )
    for key in ("above", "below"):
        _need(_number(show.get(key, 0)), f"{where}: `show.{key}` must be a number")


def _check_common(item: dict[str, Any], entities: set[str] | None, where: str) -> None:
    """What a page and a widget share: the screens they are for and the picture under them."""
    _need(item.get("screen", "phone") in ("phone", "wide"), f"{where}: `screen` must be phone or wide")
    if "behind" not in item:
        return
    behind = item["behind"]
    _need(isinstance(behind, dict), f"{where}: `behind` must be an object")
    _need(("camera" in behind) != ("image" in behind), f"{where}: `behind` needs `camera` or `image`")
    if "camera" in behind:
        _check_entity(behind["camera"], entities, f"{where}, `behind`")
        _need(behind["camera"].startswith("camera."), f"{where}: `behind.camera` must be a camera")
    else:
        image = behind["image"]
        _need(
            isinstance(image, str) and PICTURE.fullmatch(image) and ".." not in image,
            f"{where}: `behind.image` must be a picture in /local/, the folder config/www",
        )
    _need(behind.get("fit", "cover") in FITS, f"{where}: `behind.fit` must be one of {', '.join(FITS)}")


def _check_place(place: Any, where: str) -> None:
    _need(isinstance(place, dict), f"{where}: `place` must be an object")
    kinds = {"x", "on", "pin"} & set(place)
    _need(len(kinds) == 1, f"{where}: `place` needs exactly one of `x` and `y`, `on`, or `pin`")
    if "x" in kinds:
        _need(_int(place["x"], 1, COLUMNS), f"{where}: `place.x` must be 1–{COLUMNS}")
        _need(_int(place.get("y"), 1, 100), f"{where}: `place.y` must be 1–100")
        return
    anchor = place["pin"] if "pin" in kinds else place.get("at")
    if "spot" in place:
        spot = place["spot"]
        _need("on" in kinds and "at" not in place, f"{where}: `place.spot` goes with `on`, in place of `at`")
        _need(
            isinstance(spot, list) and len(spot) == 2 and all(_number(i) and 0 <= i <= 100 for i in spot),
            f"{where}: `place.spot` must be [across, down] in percent",
        )
        anchor = "center"
    _need(anchor in ANCHORS, f"{where}: {anchor!r} is not one of {', '.join(ANCHORS)}")
    size = place.get("size")
    _need(
        isinstance(size, list) and len(size) == 2 and all(_int(i, 24, 2000) for i in size),
        f"{where}: `place.size` must be [width, height] in pixels, 24–2000",
    )
    offset = place.get("offset", [0, 0])
    _need(
        isinstance(offset, list) and len(offset) == 2 and all(_int(i, -2000, 2000) for i in offset),
        f"{where}: `place.offset` must be [right, down] in pixels",
    )


def _check_widgets(
    widgets: Any,
    taken: set[str],
    modules: set[str],
    entities: set[str] | None,
    where: str,
    columns: int = COLUMNS,
) -> None:
    _need(isinstance(widgets, list), f"{where} needs a list `widgets`")
    hosts, riders = set(), []
    for widget in widgets:
        _need(isinstance(widget, dict), f"a widget in {where} is not an object")
        wid = widget.get("id")
        _check_id(wid, taken, "widget")
        name = f"widget {wid!r}"
        module = widget.get("module")
        _need(
            isinstance(module, str) and module in modules,
            f"{name} uses module {module!r}, which does not exist",
        )
        place = widget.get("place")
        if place is not None:
            _check_place(place, name)
        if place and "on" in place:
            riders.append((name, place["on"]))
        else:
            hosts.add(wid)
        if not place or "x" in place:
            _need(_int(widget.get("w"), 1, columns), f"{name}: `w` must be 1–{columns}")
            _need(_int(widget.get("h"), 1, MAX_ROWS), f"{name}: `h` must be 1–{MAX_ROWS}")
            _need(
                not place or place["x"] + widget["w"] - 1 <= columns,
                f"{name}: `place.x` and `w` reach over column {columns}",
            )
        _need(isinstance(widget.get("options", {}), dict), f"{name}: `options` must be an object")
        _need(isinstance(widget.get("confirm", False), bool), f"{name}: `confirm` must be true or false")
        if "show" in widget:
            _check_show(widget["show"], entities, name)
        _check_common(widget, entities, name)
        if "look" in widget:
            check_theme(widget["look"], f"{name}: `look`")
        bind = widget.get("bind", {})
        _need(isinstance(bind, dict), f"{name}: `bind` must be an object")
        for slot, bound in bind.items():
            for entity in bound if isinstance(bound, list) else [bound]:
                _check_entity(entity, entities, f"{name}, slot {slot!r}")
    for name, host in riders:
        _need(
            isinstance(host, str) and host in hosts,
            f"{name} sits on {host!r}, which is not a widget of {where} that stands by itself",
        )


def check_layout(
    layout: Any, modules: set[str], entities: set[str] | None = None, own_button: bool = False
) -> None:
    """Refuse a layout the panel could not draw. `entities` is None when they may be missing."""
    _need(isinstance(layout, dict), "layout.json must be an object")
    pages, windows = layout.get("pages"), layout.get("windows", [])
    _need(isinstance(pages, list) and pages, "layout.json needs a non-empty list `pages`")
    _need(
        all(
            any(
                not isinstance(page, dict)
                or (not page.get("hidden") and page.get("screen", screen) == screen)
                for page in pages
            )
            for screen in ("phone", "wide")
        ),
        "every screen, `phone` and `wide`, needs at least one page that is not `hidden`",
    )
    _need(isinstance(windows, list), "`windows` must be a list")
    _need(layout.get("tabs", "top") in TABS, f"`tabs` must be one of {', '.join(TABS)}")
    _need(layout.get("ai", "right") in ("left", "right"), "`ai` must be left or right")
    places: set[str] = set()
    widgets: set[str] = set()
    for what, items in (("page", pages), ("window", windows)):
        for item in items:
            _need(isinstance(item, dict), f"every {what} must be an object")
            _check_id(item.get("id"), places, what)
            where = f"{what} {item['id']!r}"
            _need(isinstance(item.get("title"), str), f"{where} needs a `title`")
            _need(isinstance(item.get("hidden", False), bool), f"{where}: `hidden` must be true or false")
            if what == "page":
                columns = COLUMNS
                _check_common(item, entities, where)
            else:
                columns = item.get("w", 6)
                _need(_int(columns, 1, COLUMNS), f"{where}: `w` must be 1–{COLUMNS}")
                if "show" in item:
                    _check_show(item["show"], entities, where)
            _check_widgets(item.get("widgets"), widgets, modules, entities, where, columns)
            _need(
                what == "page" or not any("pin" in (i.get("place") or {}) for i in item["widgets"]),
                f"{where}: a widget in a window cannot have `place.pin`",
            )
    pinned = layout.get("pinned", [])
    _check_widgets(pinned, widgets, modules, entities, "`pinned`")
    for widget in pinned:
        _need("pin" in (widget.get("place") or {}), f"widget {widget['id']!r} in `pinned` needs `place.pin`")
    for holder in (*pages, *windows, {"widgets": pinned}):
        for widget in holder["widgets"]:
            target = widget.get("options", {}).get("open")
            _need(
                own_button or widget["module"] != "button" or (isinstance(target, str) and target in places),
                f"widget {widget['id']!r}: `options.open` must be the id of a page or a window",
            )
    _need(len(widgets) <= MAX_WIDGETS, f"more than {MAX_WIDGETS} widgets")


def check_theme(theme: Any, what: str = "theme.json") -> None:
    """Refuse a theme that is more than a list of CSS values."""
    _need(isinstance(theme, dict), f"{what} must be an object")
    for key, value in theme.items():
        _need(THEME_KEY.fullmatch(key), f"{what}: bad key {key!r}")
        _need(
            isinstance(value, str)
            and THEME_VALUE.fullmatch(value)
            and "//" not in value
            and set(CALLS.findall(value.lower())) <= CSS_CALLS,
            f"{what}: the value of {key!r} must be a plain CSS value",
        )


def check_module(name: str, source: str) -> None:
    """Refuse a module file that cannot be one. What it draws is the sandbox's business."""
    _need(NAME.fullmatch(name), f"bad module name {name!r}")
    _need(len(source.encode()) <= MAX_MODULE_BYTES, f"module {name!r} is over 64 KB")
    _need("pult.module(" in source, f"module {name!r} never calls pult.module(…)")


def _read(folder: Path) -> dict[str, Any]:
    style, home = folder / "style.md", folder / "home.json"
    theme = json.loads((folder / "theme.json").read_text("utf-8"))
    if isinstance(theme, dict):
        # The panel cannot do without any of these, whoever dropped one.
        theme = {**json.loads((BUILTIN / "theme.json").read_text("utf-8")), **theme}
    return {
        # Only a home that has changed its style keeps one of its own.
        **({"style": style.read_text("utf-8")} if style.is_file() else {}),
        "layout": json.loads((folder / "layout.json").read_text("utf-8")),
        "theme": theme,
        "modules": {p.stem: p.read_text("utf-8") for p in sorted(folder.glob("modules/*.js"))},
        **({"home": json.loads(home.read_text("utf-8"))} if home.is_file() else {}),
    }


def revision(dashboard: dict[str, Any]) -> str:
    """The same for the same dashboard, so that an edit of an older one can be told apart."""
    return hashlib.sha256(json.dumps(dashboard, sort_keys=True).encode()).hexdigest()[:16]


def _put(path: Path, text: str) -> None:
    with path.open("w", encoding="utf-8") as file:
        file.write(text)
        file.flush()
        os.fsync(file.fileno())


def _write(folder: Path, dashboard: dict[str, Any], note: dict[str, Any] | None = None) -> None:
    """Beside the target first, so that a power cut leaves the old one or the new one."""
    fresh = folder.with_name(folder.name + ".new")
    old = folder.with_name(folder.name + ".old")
    shutil.rmtree(fresh, ignore_errors=True)
    (fresh / "modules").mkdir(parents=True)
    for key in ("layout", "theme"):
        text = json.dumps(dashboard[key], ensure_ascii=False, indent=2)
        _put(fresh / f"{key}.json", text + "\n")
    if "style" in dashboard:
        _put(fresh / "style.md", dashboard["style"])
    for name, source in dashboard["modules"].items():
        _put(fresh / "modules" / f"{name}.js", source)
    if "home" in dashboard:
        _put(fresh / "home.json", json.dumps(dashboard["home"], ensure_ascii=False, indent=1))
    if note is not None:
        _put(fresh / "note.json", json.dumps(note, ensure_ascii=False))
    shutil.rmtree(old, ignore_errors=True)
    if folder.exists():
        folder.rename(old)
    fresh.rename(folder)
    shutil.rmtree(old, ignore_errors=True)


class Workspace:
    """Blocking file work; call it from an executor."""

    def __init__(self, root: Path) -> None:
        self.current = root / "current"
        self.proposal = root / "proposal"
        self.history = root / "history"
        self.talk = root / "talk.json"

    def exists(self) -> bool:
        interrupted = self.current.with_name("current.old")
        if not self.current.exists() and interrupted.exists():
            interrupted.rename(self.current)
        return (self.current / "layout.json").is_file()

    def create(self, layout: dict[str, Any]) -> None:
        theme = json.loads((BUILTIN / "theme.json").read_text("utf-8"))
        _write(self.current, {"layout": layout, "theme": theme, "modules": {}})

    @staticmethod
    def builtin() -> dict[str, str]:
        return {p.stem: p.read_text("utf-8") for p in sorted(BUILTIN.glob("*.js"))}

    def load(self) -> dict[str, Any]:
        """Own modules only; a module of the same name as a built-in one replaces it."""
        return _read(self.current)

    def load_proposal(self) -> dict[str, Any] | None:
        if not (self.proposal / "note.json").is_file():
            return None
        try:
            proposal = _read(self.proposal)
            proposal["note"] = json.loads((self.proposal / "note.json").read_text("utf-8"))
        except (OSError, ValueError) as err:
            # It must not take the dashboard down with it.
            _LOGGER.warning("A damaged proposal is left out: %s", err)
            return None
        return proposal

    def seen(self) -> str:
        """The same while the dashboard, what is proposed and the way back are, so that a screen decides on what it shows."""
        try:
            current = self.load()
        except (OSError, ValueError):
            current = None
        return revision({"current": current, "proposal": self.load_proposal(), "versions": self.versions()})

    def versions(self) -> list[int]:
        if not self.history.exists():
            return []
        return sorted(int(p.name) for p in self.history.iterdir() if p.name.isdigit())

    def check(self, dashboard: dict[str, Any], entities: set[str] | None = None) -> None:
        for name, source in dashboard["modules"].items():
            check_module(name, source)
        check_theme(dashboard["theme"])
        style = dashboard.get("style", "")
        _need(len(style.encode()) <= MAX_STYLE_BYTES, "style.md is over 8 KB")
        names = set(dashboard["modules"]) | {p.stem for p in BUILTIN.glob("*.js")}
        check_layout(dashboard["layout"], names, entities, "button" in dashboard["modules"])

    def load_talk(self) -> list[dict[str, str]]:
        try:
            talk = json.loads(self.talk.read_text("utf-8"))
        except (OSError, ValueError):
            return []
        return [
            line
            for line in (talk if isinstance(talk, list) else [])
            if isinstance(line, dict) and all(isinstance(line.get(key), str) for key in ("who", "text"))
            and isinstance(line.get("pictures", []), list)
        ]

    def save_talk(self, talk: list[dict[str, str]]) -> None:
        fresh = self.talk.with_name("talk.new")
        _put(fresh, json.dumps(talk, ensure_ascii=False))
        fresh.replace(self.talk)

    def propose(self, dashboard: dict[str, Any], note: dict[str, Any]) -> None:
        _write(self.proposal, dashboard, note)

    def drop_proposal(self) -> None:
        gone = self.proposal.with_name("proposal.old")
        shutil.rmtree(gone, ignore_errors=True)
        if self.proposal.exists():
            self.proposal.rename(gone)
        shutil.rmtree(gone, ignore_errors=True)

    def save(self, dashboard: dict[str, Any], keep: bool = True, home: dict[str, Any] | None = None) -> None:
        """Make it the dashboard and, unless told otherwise, keep the one it replaces.

        `home` is what takes back the automations that came with it, for the day of an undo.
        """
        self.check(dashboard)
        if not keep:
            _write(self.current, dashboard)
            return
        versions = self.versions()
        self.history.mkdir(parents=True, exist_ok=True)
        # A copy cut short must not become a version that cannot be put back.
        fresh = self.history / "new"
        shutil.rmtree(fresh, ignore_errors=True)
        shutil.copytree(self.current, fresh)
        if home:
            _put(fresh / "home.json", json.dumps(home, ensure_ascii=False))
        fresh.rename(self.history / str(versions[-1] + 1 if versions else 1))
        for stale in versions[: max(0, len(versions) + 1 - KEEP_VERSIONS)]:
            shutil.rmtree(self.history / str(stale), ignore_errors=True)
        _write(self.current, dashboard)

    def undo(self) -> dict[str, Any] | None:
        """The version before is back. Returns it, or None when there is none."""
        passed = []
        for version in reversed(self.versions()):
            last = self.history / str(version)
            passed.append(last)
            try:
                dashboard = _read(last)
            except (FileNotFoundError, ValueError) as err:
                _LOGGER.warning("The damaged version %s is passed over: %s", version, err)
                continue
            _write(self.current, {key: part for key, part in dashboard.items() if key != "home"})
            for folder in passed:
                shutil.rmtree(folder, ignore_errors=True)
            return dashboard
        return None
