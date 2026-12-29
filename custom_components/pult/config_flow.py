"""Set up in the browser. The AI is optional: with no address the dashboard works without it."""

from __future__ import annotations

import logging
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

_LOGGER = logging.getLogger(__name__)
LINKS = {
    "example": "http://homeassistant.local:7682",
    "install": "https://my.home-assistant.io/redirect/supervisor_add_addon_repository/"
    "?repository_url=https%3A%2F%2Fgithub.com%2Fparadoxm%2Fha-addon-ai-agent",
    "about": "https://github.com/paradoxm/ha-addon-ai-agent",
}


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


async def _find(hass: HomeAssistant) -> tuple[str, str] | None:
    try:
        return await addon.find(hass)
    except LookupError:
        return None


async def _problem(hass: HomeAssistant, data: dict[str, Any]) -> str | None:
    """A key of `error` in the translations, or None when the AI can be used."""
    if not data.get(CONF_URL):
        return None
    if not data[CONF_URL].startswith(("http://", "https://")):
        return "address"
    agent = Agent(
        async_get_clientsession(hass),
        data[CONF_URL],
        data.get(CONF_TOKEN, ""),
        data[CONF_AGENT],
        data[CONF_MODEL],
    )
    try:
        health = await agent.health()
    except AgentError as err:
        _LOGGER.warning("AI Agent cannot be used: %s", err)
        return err.code
    if "version" in health and not health["version"]:
        return "not_installed"
    return None if health.get("logged_in", True) else "not_signed_in"


async def _addon_form(
    flow: ConfigFlow | OptionsFlow, current: dict[str, Any]
) -> ConfigFlowResult:
    url, token = await _find(flow.hass) or ("", "")
    data = {CONF_AGENT: DEFAULT_AGENT, CONF_MODEL: DEFAULT_MODEL, **current}
    step_id, problem = "addon_no_token", None
    if token:
        problem = await _problem(flow.hass, {**data, CONF_URL: url, CONF_TOKEN: token})
        step_id = "addon_problem" if problem else "addon"
    return flow.async_show_form(
        step_id=step_id,
        data_schema=_schema(current, by_hand=False),
        errors={"base": problem} if problem else {},
    )


class PultConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if await _find(self.hass):
            return await self.async_step_addon()
        errors = {}
        if user_input is not None:
            problem = await _problem(self.hass, user_input)
            if not problem:
                return self.async_create_entry(title="Pult", data={}, options=user_input)
            errors["base"] = problem
        return self.async_show_form(
            step_id="user",
            data_schema=_schema(user_input or {}, by_hand=True),
            errors=errors,
            description_placeholders=LINKS,
        )

    async def async_step_addon(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """The add-on is on this home: nothing to type. What is wrong with it can be mended later."""
        if user_input is not None:
            return self.async_create_entry(title="Pult", data={}, options=user_input)
        return await _addon_form(self, {})

    async_step_addon_problem = async_step_addon_no_token = async_step_addon

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        return PultOptionsFlow()


class PultOptionsFlow(OptionsFlow):
    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if not self.config_entry.options.get(CONF_URL) and await _find(self.hass):
            return await self.async_step_addon()
        errors = {}
        if user_input is not None:
            problem = await _problem(self.hass, user_input)
            if not problem:
                return self.async_create_entry(data=user_input)
            errors["base"] = problem
        return self.async_show_form(
            step_id="typed" if self.config_entry.options.get(CONF_URL) else "init",
            data_schema=_schema(user_input or dict(self.config_entry.options), by_hand=True),
            errors=errors,
            description_placeholders=LINKS,
        )

    async_step_typed = async_step_init

    async def async_step_addon(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """The add-on is on this home: there is no address to show, only whether it answers."""
        if user_input is not None:
            return self.async_create_entry(data=user_input)
        return await _addon_form(self, dict(self.config_entry.options))

    async_step_addon_problem = async_step_addon_no_token = async_step_addon
