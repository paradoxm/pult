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


def _schema(current: dict[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            vol.Optional(
                CONF_URL, description={"suggested_value": current.get(CONF_URL, "")}
            ): TextSelector(TextSelectorConfig(type=TextSelectorType.URL)),
            vol.Optional(
                CONF_TOKEN, description={"suggested_value": current.get(CONF_TOKEN, "")}
            ): TextSelector(TextSelectorConfig(type=TextSelectorType.PASSWORD)),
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
        errors, reason = {}, ""
        if user_input is not None:
            reason = await _problem(self.hass, user_input) or ""
            if not reason:
                return self.async_create_entry(title="Pult", data={}, options=user_input)
            errors["base"] = "agent"
        return self.async_show_form(
            step_id="user",
            data_schema=_schema(user_input or {}),
            errors=errors,
            description_placeholders={"reason": reason, "example": EXAMPLE_URL},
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
            data_schema=_schema(user_input or dict(self.config_entry.options)),
            errors=errors,
            description_placeholders={"reason": reason, "example": EXAMPLE_URL},
        )
