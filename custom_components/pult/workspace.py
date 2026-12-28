"""The dashboard as files: what is on screen, what the AI proposed, and older versions.

Nothing here lives in the integration's own folder, which an update replaces.
"""

from __future__ import annotations

import json
import re
import shutil
from pathlib import Path
from typing import Any

COLUMNS = 12
MAX_ROWS = 12
MAX_MODULE_BYTES = 64 * 1024
MAX_WIDGETS = 200
KEEP_VERSIONS = 50

NAME = re.compile(r"[a-z][a-z0-9_-]{0,39}")
ENTITY = re.compile(r"[a-z0-9_]+\.[a-z0-9_]+")
THEME_KEY = re.compile(r"[a-z][a-z0-9-]{0,30}")
# A theme value lands inside a <style> element, so nothing that could end a declaration.
THEME_VALUE = re.compile(r"[^;{}<>\\@]{1,200}")

BUILTIN = Path(__file__).parent / "modules"


class InvalidDashboard(Exception):
    """The files do not make a dashboard. The message is written for the AI and the user."""


def _need(ok: Any, message: str) -> None:
    if not ok:
        raise InvalidDashboard(message)


def _int(value: Any, low: int, high: int) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and low <= value <= high


def check_layout(layout: Any, modules: set[str], entities: set[str] | None = None) -> None:
    """Refuse a layout the panel could not draw. `entities` is None when they may be missing."""
    _need(isinstance(layout, dict), "layout.json must be an object")
    pages = layout.get("pages")
    _need(isinstance(pages, list) and pages, "layout.json needs a non-empty list `pages`")
    page_ids: set[str] = set()
    widget_ids: set[str] = set()
    for page in pages:
        _need(isinstance(page, dict), "every page must be an object")
        pid = page.get("id")
        _need(isinstance(pid, str) and NAME.fullmatch(pid), f"bad page id {pid!r}")
        _need(pid not in page_ids, f"page id {pid!r} is used twice")
        page_ids.add(pid)
        _need(isinstance(page.get("title"), str), f"page {pid!r} needs a `title`")
        _need(isinstance(page.get("widgets"), list), f"page {pid!r} needs a list `widgets`")
        for widget in page["widgets"]:
            _need(isinstance(widget, dict), f"a widget on page {pid!r} is not an object")
            wid = widget.get("id")
            _need(isinstance(wid, str) and NAME.fullmatch(wid), f"bad widget id {wid!r}")
            _need(wid not in widget_ids, f"widget id {wid!r} is used twice")
            widget_ids.add(wid)
            module = widget.get("module")
            _need(
                isinstance(module, str) and module in modules,
                f"widget {wid!r} uses module {module!r}, which does not exist",
            )
            _need(_int(widget.get("w"), 1, COLUMNS), f"widget {wid!r}: `w` must be 1–{COLUMNS}")
            _need(_int(widget.get("h"), 1, MAX_ROWS), f"widget {wid!r}: `h` must be 1–{MAX_ROWS}")
            _need(
                isinstance(widget.get("options", {}), dict),
                f"widget {wid!r}: `options` must be an object",
            )
            bind = widget.get("bind", {})
            _need(isinstance(bind, dict), f"widget {wid!r}: `bind` must be an object")
            for slot, bound in bind.items():
                for entity in bound if isinstance(bound, list) else [bound]:
                    _need(
                        isinstance(entity, str) and ENTITY.fullmatch(entity),
                        f"widget {wid!r}, slot {slot!r}: {entity!r} is not an entity id",
                    )
                    _need(
                        entities is None or entity in entities,
                        f"widget {wid!r}, slot {slot!r}: there is no entity {entity!r}",
                    )
    _need(len(widget_ids) <= MAX_WIDGETS, f"more than {MAX_WIDGETS} widgets")


def check_theme(theme: Any) -> None:
    """Refuse a theme that is more than a list of CSS values."""
    _need(isinstance(theme, dict), "theme.json must be an object")
    for key, value in theme.items():
        _need(THEME_KEY.fullmatch(key), f"bad theme key {key!r}")
        _need(
            isinstance(value, str)
            and THEME_VALUE.fullmatch(value)
            and "url(" not in value.lower(),
            f"theme value of {key!r} must be a plain CSS value",
        )


def check_module(name: str, source: str) -> None:
    """Refuse a module file that cannot be one. What it draws is the sandbox's business."""
    _need(NAME.fullmatch(name), f"bad module name {name!r}")
    _need(len(source.encode()) <= MAX_MODULE_BYTES, f"module {name!r} is over 64 KB")
    _need("pult.module(" in source, f"module {name!r} never calls pult.module(…)")


def _read(folder: Path) -> dict[str, Any]:
    return {
        "layout": json.loads((folder / "layout.json").read_text("utf-8")),
        "theme": json.loads((folder / "theme.json").read_text("utf-8")),
        "modules": {p.stem: p.read_text("utf-8") for p in sorted(folder.glob("modules/*.js"))},
    }


def _write(folder: Path, dashboard: dict[str, Any]) -> None:
    """Beside the target first, so that a power cut leaves the old one or the new one."""
    fresh = folder.with_name(folder.name + ".new")
    old = folder.with_name(folder.name + ".old")
    shutil.rmtree(fresh, ignore_errors=True)
    (fresh / "modules").mkdir(parents=True)
    for key in ("layout", "theme"):
        text = json.dumps(dashboard[key], ensure_ascii=False, indent=2)
        (fresh / f"{key}.json").write_text(text + "\n", "utf-8")
    for name, source in dashboard["modules"].items():
        (fresh / "modules" / f"{name}.js").write_text(source, "utf-8")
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
        if not (self.proposal / "layout.json").is_file():
            return None
        proposal = _read(self.proposal)
        proposal["note"] = json.loads((self.proposal / "note.json").read_text("utf-8"))
        return proposal

    def versions(self) -> list[int]:
        if not self.history.exists():
            return []
        return sorted(int(p.name) for p in self.history.iterdir() if p.name.isdigit())

    def check(self, dashboard: dict[str, Any], entities: set[str] | None = None) -> None:
        for name, source in dashboard["modules"].items():
            check_module(name, source)
        check_theme(dashboard["theme"])
        names = set(dashboard["modules"]) | {p.stem for p in BUILTIN.glob("*.js")}
        check_layout(dashboard["layout"], names, entities)

    def propose(self, dashboard: dict[str, Any], note: dict[str, Any]) -> None:
        _write(self.proposal, dashboard)
        (self.proposal / "note.json").write_text(json.dumps(note, ensure_ascii=False), "utf-8")

    def drop_proposal(self) -> None:
        shutil.rmtree(self.proposal, ignore_errors=True)

    def save(self, dashboard: dict[str, Any]) -> None:
        """Make it the dashboard and keep the one it replaces."""
        self.check(dashboard)
        versions = self.versions()
        self.history.mkdir(parents=True, exist_ok=True)
        shutil.copytree(self.current, self.history / str(versions[-1] + 1 if versions else 1))
        for stale in versions[: max(0, len(versions) + 1 - KEEP_VERSIONS)]:
            shutil.rmtree(self.history / str(stale), ignore_errors=True)
        _write(self.current, dashboard)

    def undo(self) -> bool:
        versions = self.versions()
        if not versions:
            return False
        last = self.history / str(versions[-1])
        _write(self.current, _read(last))
        shutil.rmtree(last, ignore_errors=True)
        return True
