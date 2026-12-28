"""Set up in the browser. The AI is optional: with no address the dashboard works without it."""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.config_entries import ConfigEntry, ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import (
    SelectSelector,
    SelectSelectorConfig,
    TextSelector,
    TextSelectorConfig,
    TextSelectorType,
)

from . import addon
from .agent import Agent, AgentError
from .const import (
    CONF_AGENT,
    CONF_MODEL,
    CONF_TOKEN,
    CONF_URL,
    DEFAULT_AGENT,
    DEFAULT_MODEL,
    DOMAIN,
    MODELS,
)

EXAMPLE_URL = "http://homeassistant.local:7682"


def _schema(current: dict[str, Any], by_hand: bool) -> vol.Schema:
    # Without the hints a browser fills these two with a saved login and password.
    url = TextSelectorConfig(type=TextSelectorType.URL, autocomplete="url")
    token = TextSelectorConfig(type=TextSelectorType.PASSWORD, autocomplete="new-password")
    address = {
        vol.Optional(
            CONF_URL, description={"suggested_value": current.get(CONF_URL, "")}
        ): TextSelector(url),
        vol.Optional(
            CONF_TOKEN, description={"suggested_value": current.get(CONF_TOKEN, "")}
        ): TextSelector(token),
    }
    return vol.Schema(
        {
            **(address if by_hand else {}),
            vol.Required(CONF_AGENT, default=current.get(CONF_AGENT, DEFAULT_AGENT)): SelectSelector(
                SelectSelectorConfig(options=["claude", "antigravity"])
            ),
            vol.Required(CONF_MODEL, default=current.get(CONF_MODEL, DEFAULT_MODEL)): SelectSelector(
                SelectSelectorConfig(options=MODELS, custom_value=True)
            ),
        }
    )


async def _problem(hass: HomeAssistant, data: dict[str, Any]) -> str | None:
    if not data.get(CONF_URL):
        return None
    if not data[CONF_URL].startswith(("http://", "https://")):
        return "the address must start with http://"
    agent = Agent(
        async_get_clientsession(hass),
        data[CONF_URL],
        data.get(CONF_TOKEN, ""),
        data[CONF_AGENT],
        data[CONF_MODEL],
    )
    try:
        await agent.health()
    except AgentError as err:
        return str(err)
    return None


class PultConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if found := await addon.find(self.hass):
            return await self.async_step_addon(token=found[1])
        errors, reason = {}, ""
        if user_input is not None:
            reason = await _problem(self.hass, user_input) or ""
            if not reason:
                return self.async_create_entry(title="Pult", data={}, options=user_input)
            errors["base"] = "agent"
        return self.async_show_form(
            step_id="user",
            data_schema=_schema(user_input or {}, by_hand=True),
            errors=errors,
            description_placeholders={"reason": reason, "example": EXAMPLE_URL},
        )

    async def async_step_addon(
        self, user_input: dict[str, Any] | None = None, token: str = ""
    ) -> ConfigFlowResult:
        """The add-on is on this home: nothing to type. A missing token can be set later."""
        if user_input is not None:
            return self.async_create_entry(title="Pult", data={}, options=user_input)
        return self.async_show_form(
            step_id="addon",
            data_schema=_schema({}, by_hand=False),
            errors={} if token else {"base": "token_missing"},
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        return PultOptionsFlow()


class PultOptionsFlow(OptionsFlow):
    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        errors, reason = {}, ""
        if user_input is not None:
            reason = await _problem(self.hass, user_input) or ""
            if not reason:
                return self.async_create_entry(data=user_input)
            errors["base"] = "agent"
        return self.async_show_form(
            step_id="init",
            data_schema=_schema(user_input or dict(self.config_entry.options), by_hand=True),
            errors=errors,
            description_placeholders={"reason": reason, "example": EXAMPLE_URL},
        )
