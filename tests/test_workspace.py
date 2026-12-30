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
    "value", ["red;} body{display:none", "</style><script>", "url(https://x)", "URL(x)", "", 5, 'image-set("http://x/?door=open" 1x)', '-webkit-image-set("a" 1x)', "src(x)", "red //x"]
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


def test_a_full_disk_leaves_undo_working(files, monkeypatch):
    first = files.load()
    files.save({**first, "layout": layout(w=5)})

    def cut_short(_, target):
        target.mkdir()
        raise OSError("No space left on device")

    with monkeypatch.context() as patch, pytest.raises(OSError):
        patch.setattr(workspace.shutil, "copytree", cut_short)
        files.save({**first, "layout": layout(w=6)})
    assert files.undo()
    assert files.load() == first


def test_undo_passes_over_a_damaged_version(files):
    first = files.load()
    files.save({**first, "layout": layout(w=5)})
    files.save({**first, "layout": layout(w=6)})
    (files.history / "2" / "layout.json").write_text("{")
    assert files.undo()
    assert files.load() == first
    assert files.versions() == []


def test_one_edit_is_one_version(files):
    first = files.load()
    files.save({**first, "layout": layout(w=5)})
    files.save({**first, "layout": layout(w=6)}, keep=False)
    assert files.undo()
    assert files.load() == first


def test_a_theme_never_lacks_what_the_panel_needs(files):
    whole = files.load()["theme"]
    (files.current / "theme.json").write_text('{"bg": "#111111", "surface": "#222222"}')
    assert files.load()["theme"] == {**whole, "bg": "#111111", "surface": "#222222"}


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


def test_a_damaged_proposal_leaves_the_dashboard(files):
    files.propose(files.load(), {"asked": ["x"], "said": "y"})
    (files.proposal / "note.json").write_text("{")
    assert files.load_proposal() is None


def test_a_power_cut_between_the_two_renames_is_mended(files):
    files.current.rename(files.current.with_name("current.old"))
    assert files.exists()
    files.check(files.load())


def test_every_builtin_module_is_accepted():
    for name, source in Workspace.builtin().items():
        workspace.check_module(name, source)
    workspace.check_theme(json.loads((workspace.BUILTIN / "theme.json").read_text()))


def test_widgets_can_stand_anywhere_and_windows_open(files):
    base = {"module": "clock", "bind": {}}
    corner = {"on": "a", "at": "top-right", "size": [64, 64]}
    made = layout(place={"x": 3, "y": 2}, show={"entity": "event.bell", "stay": 20})
    made["pages"][0]["widgets"].append({**base, "id": "b", "place": corner})
    made["pages"].append({"id": "more", "title": "More", "hidden": True, "widgets": []})
    made["windows"] = [
        {
            "id": "bell",
            "title": "Door",
            "w": 8,
            "show": {"entity": "sensor.noise", "above": 40.5},
            "widgets": [{**base, "id": "c", "w": 8, "h": 5}],
        }
    ]
    made["pinned"] = [{**base, "id": "d", "place": {"pin": "bottom", "size": [200, 60]}}]
    files.save({**files.load(), "layout": {**made, "tabs": "left", "ai": "left"}})


@pytest.mark.parametrize(
    ("change", "why"),
    [
        ({"place": {"x": 13, "y": 1}}, "place.x"),
        ({"place": {"x": 1}}, "place.y"),
        ({"place": {"x": 12, "y": 1}}, "reach over"),
        ({"place": {"x": 1, "y": 1, "pin": "top"}}, "exactly one"),
        ({"place": {"pin": "middle", "size": [50, 50]}}, "middle"),
        ({"place": {"pin": "top"}}, "place.size"),
        ({"place": {"on": "a", "at": "top", "size": [50, 50]}}, "stands by itself"),
        ({"place": {"on": "gone", "at": "top", "size": [50, 50]}}, "gone"),
        ({"show": {"entity": "light.a"}}, "above"),
        ({"show": {"entity": "light.a", "state": 1}}, "text"),
        ({"show": {"entity": "light.a", "above": "1"}}, "number"),
        ({"show": {"entity": "light.a", "state": "on", "stay": -1}}, "stay"),
        ({"show": {"entity": "nope", "state": "on"}}, "entity id"),
    ],
)
def test_a_place_or_condition_that_means_nothing_is_refused(files, change, why):
    with pytest.raises(Invalid, match=why):
        files.check({**files.load(), "layout": layout(**change)})


@pytest.mark.parametrize(
    "change",
    [
        {"tabs": "middle"},
        {"ai": "top"},
        {"windows": {}},
        {"pages": [{"id": "home", "title": "X", "hidden": True, "widgets": []}]},
        {"windows": [{"id": "x", "title": "X", "widgets": [{"id": "z", "module": "clock", "place": {"pin": "top", "size": [60, 60]}}]}]},
        {"windows": [{"id": "home", "title": "X", "widgets": []}]},
        {"windows": [{"id": "x", "title": "X", "w": 0, "widgets": []}]},
        {"windows": [{"id": "x", "title": "X", "w": 4, "widgets": [{"id": "z", "module": "clock", "w": 5, "h": 1}]}]},
        {"pinned": [{"id": "z", "module": "clock", "w": 1, "h": 1}]},
        {"pinned": [{"id": "z", "module": "button", "place": {"pin": "top", "size": [60, 60]}, "options": {"open": "gone"}}]},
    ],
)
def test_a_frame_of_the_dashboard_that_means_nothing_is_refused(files, change):
    with pytest.raises(Invalid):
        files.check({**files.load(), "layout": {**layout(), **change}})


def test_a_module_of_ones_own_called_button_may_have_any_options(files):
    own = {"button": "pult.module({slots: {}});"}
    files.check({**files.load(), "layout": layout(module="button"), "modules": own})
    with pytest.raises(Invalid, match=r"options\.open"):
        files.check({**files.load(), "layout": layout(module="button")})


def test_a_proposal_cut_short_does_not_lock_the_dashboard(files):
    files.propose(files.load(), {"asked": ["x"], "said": "y"})
    assert files.load_proposal()["note"]["asked"] == ["x"]
    (files.proposal / "note.json").unlink()
    assert files.load_proposal() is None
    files.drop_proposal()
    assert not files.proposal.exists()


def test_a_revision_tells_dashboards_apart(files):
    same, other = files.load(), {**files.load(), "layout": layout(w=5)}
    assert workspace.revision(same) == workspace.revision(files.load())
    assert workspace.revision(same) != workspace.revision(other)


@pytest.mark.parametrize(
    "change",
    [
        {"place": {"on": "b", "at": "top", "size": [50, 50], "ofset": [1, 1]}},
        {"show": {"entity": "light.a", "state": "on", "attribute": "x"}},
        {"colour": "red"},
    ],
)
def test_the_ai_is_told_of_a_field_nobody_reads(files, change):
    odd = list(change.get("place") or change.get("show") or change)[-1]
    with pytest.raises(Invalid, match=odd):
        workspace.check_fields(layout(**change))
    workspace.check_fields(layout(look={"surface": "#111"}, place={"x": 1, "y": 1}))


def test_a_look_is_only_values(files):
    files.check({**files.load(), "layout": layout(look={"surface": "linear-gradient(#111, #000)"})})
    with pytest.raises(Invalid, match="look"):
        files.check({**files.load(), "layout": layout(look={"surface": "url(https://x)"})})


def test_a_style_is_kept_and_undone_with_the_rest(files):
    old = files.load()
    assert "style" not in old
    files.save({**old, "style": "Rounder."})
    assert files.load()["style"] == "Rounder."
    files.undo()
    assert files.load() == old
    with pytest.raises(Invalid, match="style"):
        files.check({**old, "style": "x" * 9000})


def test_the_conversation_outlives_a_restart(files):
    assert files.load_talk() == []
    files.save_talk([{"who": "user", "text": "сделай крупнее"}])
    assert Workspace(files.current.parent).load_talk()[0]["text"] == "сделай крупнее"
    files.talk.write_text("{")
    assert files.load_talk() == []


@pytest.mark.parametrize(
    ("change", "why"),
    [
        ({"screen": "tv"}, "phone or wide"),
        ({"confirm": "yes"}, "true or false"),
        ({"behind": {}}, "camera"),
        ({"behind": {"camera": "light.a"}}, "a camera"),
        ({"behind": {"camera": "camera.a", "image": "/local/a.png"}}, "camera"),
        ({"behind": {"image": "https://x/a.png"}}, "/local/"),
        ({"behind": {"image": "/local/../secrets.png"}}, "/local/"),
        ({"behind": {"image": "/local/a.html"}}, "/local/"),
        ({"behind": {"camera": "camera.a", "fit": "wide"}}, "fit"),
        ({"place": {"pin": "top", "size": [50, 50], "offset": [1]}}, "offset"),
        ({"place": {"pin": "top", "spot": [5, 5], "size": [50, 50]}}, "spot"),
        ({"place": {"on": "a", "spot": [5, 101], "size": [50, 50]}}, "percent"),
    ],
)
def test_a_picture_or_screen_that_means_nothing_is_refused(files, change, why):
    with pytest.raises(Invalid, match=why):
        files.check({**files.load(), "layout": layout(**change)})


def test_pictures_screens_and_offsets(files):
    made = layout(behind={"image": "/local/план дома.svg", "fit": "contain"}, screen="wide")
    made["pages"][0]["behind"] = {"camera": "camera.a"}
    made["pages"].append({"id": "small", "title": "Phone", "screen": "phone", "widgets": []})
    files.check({**files.load(), "layout": made})
    workspace.check_fields(made)
    made["pages"].pop(0)
    made["pages"].append({"id": "wall", "title": "Wall", "screen": "wide", "widgets": []})
    files.check({**files.load(), "layout": made})
    made["pages"][-1]["hidden"] = True
    with pytest.raises(Invalid, match="every screen"):
        files.check({**files.load(), "layout": made})


def test_an_odd_field_from_before_does_not_stop_the_ai(files):
    old = layout(title="Hall")
    workspace.check_fields(layout(title="Hall", w=3), old)
    with pytest.raises(Invalid, match="colour"):
        workspace.check_fields(layout(title="Hall", colour="red"), old)


@pytest.mark.parametrize("text", ["null", "{}", '["x"]', '[{"who": 1, "text": "a"}]'])
def test_a_conversation_of_a_wrong_shape_is_forgotten(files, text):
    files.talk.write_text(text)
    assert files.load_talk() == []
