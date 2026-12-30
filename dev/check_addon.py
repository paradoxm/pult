"""The road with the add-on, which the throwaway home cannot have. Run it with dev/check_addon.sh."""

import asyncio
import json
import sys
import tempfile
import time
from pathlib import Path
from types import SimpleNamespace as Fake
from unittest.mock import AsyncMock, patch

sys.path.insert(0, "/config")
import aiohttp  # noqa: E402
from aiohasupervisor import SupervisorError  # noqa: E402
from aiohttp import web  # noqa: E402
from homeassistant.core import CoreState  # noqa: E402
from homeassistant.util.file import WriteError  # noqa: E402

from custom_components.pult import Pult, addon, agent, automate, config_flow, ws_try  # noqa: E402
from custom_components.pult.workspace import InvalidDashboard  # noqa: E402


async def refusal(work) -> tuple[str, str]:
    try:
        await work
    except agent.AgentError as err:
        return err.code, str(err)
    raise AssertionError("it was not refused")


async def other_end() -> None:
    """What may be at the address instead of a working AI Agent."""

    async def endless(request):
        return web.json_response({"id": "j", "status": "running", "partial": "still at it"})

    async def cancel(request):
        cancelled.append(request.match_info["id"])
        return web.json_response({})

    async def stranger(request):
        return web.json_response(["another", "service"])

    cancelled: list[str] = []
    app = web.Application()
    app.add_routes([web.get("/health", stranger), web.post("/jobs/{id}/cancel", cancel), web.route("*", "/{path:.*}", endless)])
    runner = web.AppRunner(app, shutdown_timeout=0)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    url = f"http://127.0.0.1:{site._server.sockets[0].getsockname()[1]}"
    async with aiohttp.ClientSession() as session:
        works = agent.Agent(session, url, "k", "claude", "opus")
        assert (await refusal(works.health()))[0] == "failed"
        assert not await works.say("too early", {})
        told = []
        with patch.object(agent, "MAX_POLLS", 2):
            job = works.change("p", "g", {"layout.json": "{}"}, {}, lambda *what: told.append(what))
            assert (await refusal(job))[0] == "timeout"
        assert told == [("still at it", None)] * 2
        assert cancelled == ["j"], "work nobody waits for must not go on spending the plan"
        await runner.cleanup()
        with patch.object(agent, "LOST_PAUSE", 0.01):
            assert (await refusal(works._patient("/jobs/j")))[0] == "offline"


async def stopped_while_writing() -> None:
    """Stop comes while a proposal is on its way to the disk."""
    hass = Fake(
        config=Fake(path=lambda name: "/tmp/" + name, config_dir="/tmp/no-automations"), data={"pult": set()},
        states=Fake(async_all=lambda: [Fake(entity_id="light.a")]),
        async_add_executor_job=lambda job, *more: asyncio.get_running_loop().run_in_executor(None, job, *more),
    )
    pult = Pult(hass, Fake(options={"url": "http://a"}))
    dashboard = {"layout": {}, "theme": {}, "modules": {}}
    started, written = asyncio.Event(), []
    loop = asyncio.get_running_loop()

    def propose(made, note):
        loop.call_soon_threadsafe(started.set)
        time.sleep(0.3)
        written.append(note["said"])

    pult.files = Fake(
        load_proposal=lambda: None, load=lambda: dashboard, builtin=dict, propose=propose,
        check=lambda *what: None, save_talk=lambda talk: None,
    )
    change = AsyncMock(return_value=("Done.", {"theme.json": "{}"}))
    with (
        patch.object(agent.Agent, "change", change), patch("custom_components.pult.check_fields"),
        patch("custom_components.pult.async_get_clientsession"), patch("custom_components.pult.automate.er.async_get"),
        patch("custom_components.pult.home.entities", return_value=[]), patch("custom_components.pult.home.abilities", return_value=[]),
    ):
        task = asyncio.create_task(pult._change(None, {}))
        await asyncio.wait_for(started.wait(), 5)
        task.cancel()
        await asyncio.sleep(0.05)
        assert pult.lock.locked(), "nobody may read what is half written"
        await asyncio.wait({task})
    assert written == ["Done."] and not pult.lock.locked()
    assert task.cancelled() and pult.talk[-1] == {"who": "event", "text": "stop"}


async def half_written() -> None:
    """The files of the person's own automations, when something is wrong with them or with the disk."""
    with tempfile.TemporaryDirectory() as folder:
        scripts, automations = Path(folder, "scripts.yaml"), Path(folder, "automations.yaml")
        scripts.write_text("old:\n  alias: Old\n", "utf-8")
        automations.write_text("- id: a\n  alias: First\n- id: a\n  alias: Second\n- alias: No id\n", "utf-8")
        hass = Fake(
            config=Fake(config_dir=folder),
            async_add_executor_job=lambda job, *more: asyncio.get_running_loop().run_in_executor(None, job, *more),
        )
        before = scripts.read_text("utf-8")
        change = {"scripts": {"old": {"alias": "New"}}, "automations": {"a": {"alias": "Mine"}}}
        real, full = automate.write_utf8_file_atomic, [True]

        def write(path, text):
            if path == str(automations) and full:
                full.pop()
                raise WriteError("no space left")
            real(path, text)

        with patch.object(automate, "_settle", AsyncMock(return_value=[])):
            with patch.object(automate, "write_utf8_file_atomic", write):
                try:
                    await automate.apply(hass, change)
                    raise AssertionError("it must say that nothing is saved")
                except WriteError:
                    pass
            assert scripts.read_text("utf-8") == before, "one file must not stay changed without the other"
            back = await automate.apply(hass, change)
            assert [item["alias"] for item in automate.load_yaml(str(automations))] == ["Mine", "Second", "No id"]
            await automate.apply(hass, back)
            assert [item["alias"] for item in automate.load_yaml(str(automations))] == ["First", "Second", "No id"]


async def not_the_system() -> None:
    """An add-on has a switch, when the person has enabled it, and an automation must not reach it."""
    entries = {"switch.addon": Fake(platform="hassio", domain="switch", disabled_by=None), "switch.lamp": Fake(platform="demo", domain="switch", disabled_by=None)}
    registry = Fake(entities=entries, async_get=entries.get, async_get_entity_id=lambda *what: None)
    hass = Fake(states=Fake(get=lambda one: Fake(entity_id=one)))

    async def passes(target, old=None):
        config = {"alias": "A", "actions": [{"action": "switch.turn_off", **target}]}
        try:
            await automate.check(hass, {"automations": {"a": config}}, {"automations": {"a": {"alias": "A", "actions": [old]}} if old else {}})
        except InvalidDashboard:
            return False
        return True

    reach = lambda hass, aim: Fake(referenced=set(aim.entity_ids), indirectly_referenced=set())  # noqa: E731
    everything, guess = {"target": {"entity_id": "all"}}, {"target": {"entity_id": "{{ states.switch | map(attribute='entity_id') | list }}"}}
    with (
        patch.object(automate, "_valid", AsyncMock(return_value={})), patch.object(automate.er, "async_get", return_value=registry),
        patch.object(automate, "async_extract_referenced_entity_ids", reach),
        patch.object(automate.er, "async_validate_entity_ids", lambda registry, ids: _plain(ids)),
    ):
        assert await passes({"target": {"entity_id": "switch.lamp"}})
        assert not await passes({"target": {"entity_id": "switch.addon"}})
        assert not await passes(everything) and not await passes(guess)
        assert await passes(guess, {"action": "switch.turn_off", **guess}), "what the person wrote stays"
        assert not await passes(everything, {"action": "switch.turn_off", **guess}), "and opens no way to more"
        assert not await passes({"action": "scene.apply", "data": {"entities": {"switch.addon": "off"}}})
        entries["switch.addon"].disabled_by = "integration"
        assert await passes(everything) and await passes(guess), "a home without such switches loses nothing"


def _plain(ids):
    if any("." not in one for one in ids):
        raise automate.vol.Invalid("not an entity")
    return ids


async def still_starting() -> None:
    """Until Home Assistant has started, the old automations are about to be turned on again."""
    told = []
    pult = Fake(trial=None, lock=asyncio.Lock())
    connection = Fake(send_error=lambda *what: told.append(what[1]), send_result=lambda *what: told.append("done"), user=Fake(is_admin=True))
    with patch("custom_components.pult._pult", return_value=pult):
        for state in (CoreState.not_running, CoreState.starting):
            await ws_try.__wrapped__.__wrapped__(Fake(state=state), connection, {"id": 1, "what": "listen", "of": ""})
    assert told == ["starting", "starting"], told


async def main() -> None:
    await not_the_system()
    await still_starting()
    await other_end()
    await half_written()
    await stopped_while_writing()
    hass = Fake(config=Fake(components={"hassio"}, path=lambda name: "/tmp/" + name), data={})
    client = Fake(addons=Fake(list=AsyncMock(), addon_info=AsyncMock()))
    with patch("homeassistant.components.hassio.get_supervisor_client", return_value=client):
        client.addons.list.return_value = [Fake(slug="core_mosquitto")]
        assert await addon.find(hass) is None
        client.addons.list.return_value.append(Fake(slug="1234abcd_home_ai_agent"))
        assert await addon.find(hass) is None
        client.addons.list.return_value.append(Fake(slug="1234abcd_ai_agent"))
        client.addons.addon_info.return_value = Fake(hostname="ab12-ai-agent", options={"api_token": "k"})
        assert await addon.find(hass) == ("http://ab12-ai-agent:7682", "k")

        def flow():
            made = config_flow.PultConfigFlow()
            made.hass, made.flow_id, made.handler, made.context = hass, "f", "pult", {}
            return made

        health = patch.object(config_flow.Agent, "health", AsyncMock(return_value={"logged_in": True}))
        patch.object(config_flow, "async_get_clientsession").start()
        health.start()
        form = await flow().async_step_user()
        assert form["step_id"] == "addon" and not form["errors"]
        made = await flow().async_step_addon({"agent": "claude", "model": "opus"})
        assert made["type"] == "create_entry" and made["options"] == {"agent": "claude", "model": "opus"}
        assert {str(key) for key in form["data_schema"].schema} == {"agent", "model"}
        entry = Fake(options={"agent": "antigravity", "model": "sonnet"})
        with patch.object(config_flow.PultOptionsFlow, "config_entry", entry):
            settings = config_flow.PultOptionsFlow()
            settings.hass, settings.flow_id, settings.handler = hass, "o", "e"
            form = await settings.async_step_init()
            assert form["step_id"] == "addon" and not form["errors"]
            assert form["data_schema"]({}) == {"agent": "antigravity", "model": "sonnet"}
            saved = await settings.async_step_addon({"agent": "claude", "model": "opus"})
            assert saved["data"] == {"agent": "claude", "model": "opus"}
            entry.options = {"url": "http://far:7682"}
            assert (await settings.async_step_init())["step_id"] == "typed"
            form = await settings.async_step_typed({"url": "far:7682", "agent": "claude", "model": "opus"})
            assert form["errors"] == {"base": "address"}
            suggested = {str(key): key.description for key in form["data_schema"].schema if key.description}
            assert suggested["url"] == {"suggested_value": "far:7682"}, "what was typed must not be lost"
        health.stop()
        down = AsyncMock(side_effect=config_flow.AgentError("offline", "no route"))
        with patch.object(config_flow.Agent, "health", down):
            form = await flow().async_step_user()
            assert form["step_id"] == "addon_problem"
            assert form["errors"] == {"base": "offline"}
        with patch.object(config_flow.Agent, "health", AsyncMock(return_value={"logged_in": False})):
            assert (await flow().async_step_user())["step_id"] == "addon_problem"
        for language in ("en", "ru"):
            words = json.loads(Path(f"/config/custom_components/pult/translations/{language}.json").read_text("utf-8"))
            for part in ("config", "options"):
                assert {"address", "offline", "token", "failed", *agent.CODES} == set(words[part]["error"])
        with patch.object(config_flow.Agent, "health", AsyncMock(return_value={"version": None, "logged_in": True})):
            assert (await flow().async_step_user())["errors"] == {"base": "not_installed"}
        client.addons.addon_info.return_value.options = {}
        assert (await flow().async_step_user())["step_id"] == "addon_no_token"

        slow = Pult(hass, Fake(options={}))
        hass.async_create_background_task = lambda work, name: asyncio.create_task(work)
        hass.data["pult"] = {(told := []).append}
        slow.files = Fake(load=dict, builtin=dict, load_proposal=dict, versions=list)
        hass.async_add_executor_job = AsyncMock(return_value={"proposal": None, "current": {"layout": {}}})

        async def busy():
            await asyncio.sleep(3)
            return [Fake(slug="1234abcd_ai_agent")]

        client.addons.list.side_effect = busy
        client.addons.addon_info.return_value.options = {"api_token": "k"}
        assert not (await slow.snapshot())["ai"] and not told
        await asyncio.sleep(1.5)
        assert told == [{"type": "changed"}]
        assert (await asyncio.wait_for(slow.snapshot(), 2.5))["ai"]
        client.addons.list.side_effect = SupervisorError("restarts")
        await slow.search
        assert (await slow.snapshot())["ai"]
        client.addons.list.side_effect = None

        typed = Pult(hass, Fake(options={"url": "http://far:7682", "token": "t"}))
        assert await typed.connection() == ("http://far:7682", "t")
        client.addons.list.side_effect = SupervisorError("down")
        try:
            await addon.find(hass)
            raise AssertionError
        except LookupError:
            assert (await flow().async_step_user())["step_id"] == "user"
    hass.config.components = set()
    assert await addon.find(hass) is None
    assert await config_flow._problem(hass, {"url": "me@example.com"}) == "address"
    print("ok")


asyncio.run(main())
