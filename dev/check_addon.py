"""The road with the add-on, which the throwaway home cannot have. Run it with dev/check_addon.sh."""

import asyncio
import json
import sys
from pathlib import Path
from types import SimpleNamespace as Fake
from unittest.mock import AsyncMock, patch

sys.path.insert(0, "/config")
from aiohasupervisor import SupervisorError  # noqa: E402

from custom_components.pult import Pult, addon, agent, config_flow  # noqa: E402


async def main() -> None:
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
        hass.async_add_executor_job = AsyncMock(return_value={})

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
