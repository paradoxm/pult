"""The files of a dashboard: what is refused, and that nothing kept is ever lost."""

import importlib.util
import json
from pathlib import Path

import pytest

SOURCE = Path(__file__).parents[1] / "custom_components" / "pult" / "workspace.py"
spec = importlib.util.spec_from_file_location("workspace", SOURCE)
workspace = importlib.util.module_from_spec(spec)
spec.loader.exec_module(workspace)
Workspace, Invalid = workspace.Workspace, workspace.InvalidDashboard


def layout(**widget):
    base = {"id": "a", "module": "clock", "w": 4, "h": 1, "bind": {}}
    return {"pages": [{"id": "home", "title": "Home", "widgets": [{**base, **widget}]}]}


@pytest.fixture
def files(tmp_path):
    made = Workspace(tmp_path / "pult")
    made.create(layout())
    return made


def test_the_starting_dashboard_is_valid(files):
    files.check(files.load())


@pytest.mark.parametrize(
    "bad",
    [
        layout(module="nope"),
        layout(module="../clock"),
        layout(w=13),
        layout(w=True),
        layout(h=0),
        layout(id="A b"),
        layout(bind={"x": "not an entity"}),
        layout(bind={"x": 5}),
        layout(options=[]),
        {"pages": []},
        {"pages": [{"id": "x", "title": "X", "widgets": [{}]}]},
        [],
    ],
)
def test_a_layout_the_panel_cannot_draw_is_refused(files, bad):
    with pytest.raises(Invalid):
        files.check({**files.load(), "layout": bad})


def test_an_entity_that_does_not_exist_is_refused_only_when_asked(files):
    made = {**files.load(), "layout": layout(bind={"x": "light.gone"})}
    files.check(made)
    with pytest.raises(Invalid, match="light.gone"):
        files.check(made, {"light.here"})


@pytest.mark.parametrize(
    "value", ["red;} body{display:none", "</style><script>", "url(https://x)", "URL(x)", "", 5]
)
def test_a_theme_is_only_values(files, value):
    with pytest.raises(Invalid):
        files.check({**files.load(), "theme": {"light": value}})


@pytest.mark.parametrize(
    ("name", "source"),
    [("../x", "pult.module({})"), ("ok", "alert(1)"), ("ok", "pult.module(" + "x" * 70000)],
)
def test_a_module_must_be_one(files, name, source):
    with pytest.raises(Invalid):
        files.check({**files.load(), "modules": {name: source}})


def test_saving_keeps_the_old_one_and_undo_returns_it(files):
    old = files.load()
    new = {**old, "layout": layout(w=6), "modules": {"moon": "pult.module({})"}}
    files.save(new)
    assert files.load() == new
    assert files.undo()
    assert files.load() == old
    assert not files.undo()


def test_a_refused_dashboard_changes_nothing(files):
    old = files.load()
    with pytest.raises(Invalid):
        files.save({**old, "layout": layout(w=99)})
    assert files.load() == old
    assert files.versions() == []


def test_only_so_many_versions_are_kept(files, monkeypatch):
    monkeypatch.setattr(workspace, "KEEP_VERSIONS", 3)
    for width in range(1, 8):
        files.save({**files.load(), "layout": layout(w=width)})
    assert files.versions() == [5, 6, 7]


def test_a_proposal_is_apart_from_the_dashboard(files):
    old = files.load()
    files.propose({**old, "layout": layout(w=9)}, {"asked": ["wider"], "said": "Done"})
    assert files.load() == old
    assert files.load_proposal()["note"]["asked"] == ["wider"]
    files.drop_proposal()
    assert files.load_proposal() is None


def test_a_power_cut_between_the_two_renames_is_mended(files):
    files.current.rename(files.current.with_name("current.old"))
    assert files.exists()
    files.check(files.load())


def test_every_builtin_module_is_accepted():
    for name, source in Workspace.builtin().items():
        workspace.check_module(name, source)
    workspace.check_theme(json.loads((workspace.BUILTIN / "theme.json").read_text()))
