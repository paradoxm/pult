"""The road with the add-on, which the throwaway home cannot have. Run it with dev/check_addon.sh."""

import asyncio
import sys
from types import SimpleNamespace as Fake
from unittest.mock import AsyncMock, patch

sys.path.insert(0, "/config")
from aiohasupervisor import SupervisorError  # noqa: E402

from custom_components.pult import Pult, addon, config_flow  # noqa: E402


async def main() -> None:
    hass = Fake(config=Fake(components={"hassio"}, path=lambda name: "/tmp/" + name))
    client = Fake(addons=Fake(list=AsyncMock(), addon_info=AsyncMock()))
    with patch("homeassistant.components.hassio.get_supervisor_client", return_value=client):
        client.addons.list.return_value = [Fake(slug="core_mosquitto")]
        assert await addon.find(hass) is None
        client.addons.list.return_value.append(Fake(slug="ab12_ai_agent"))
        client.addons.addon_info.return_value = Fake(hostname="ab12-ai-agent", options={"api_token": "k"})
        assert await addon.find(hass) == ("http://ab12-ai-agent:7682", "k")

        def flow():
            made = config_flow.PultConfigFlow()
            made.hass, made.flow_id, made.handler, made.context = hass, "f", "pult", {}
            return made

        form = await flow().async_step_user()
        assert form["step_id"] == "addon" and not form["errors"]
        assert {str(key) for key in form["data_schema"].schema} == {"agent", "model"}
        client.addons.addon_info.return_value.options = {}
        assert (await flow().async_step_user())["errors"] == {"base": "token_missing"}

        typed = Pult(hass, Fake(options={"url": "http://far:7682", "token": "t"}))
        assert await typed.connection() == ("http://far:7682", "t")
        client.addons.list.side_effect = SupervisorError("down")
        assert await addon.find(hass) is None
    hass.config.components = set()
    assert await addon.find(hass) is None
    assert await config_flow._problem(hass, {"url": "me@example.com"})
    print("ok")


asyncio.run(main())
