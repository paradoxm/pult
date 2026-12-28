"""Find the AI Agent add-on on this Home Assistant, so that nobody types its address and token."""

from __future__ import annotations

import logging

from homeassistant.core import HomeAssistant
from homeassistant.helpers.hassio import is_hassio

_LOGGER = logging.getLogger(__name__)
PORT = 7682


async def find(hass: HomeAssistant) -> tuple[str, str] | None:
    """Its address and API token, or None without the add-on. The token is empty until it is set."""
    if not is_hassio(hass):
        return None
    from aiohasupervisor import SupervisorError
    from homeassistant.components.hassio import get_supervisor_client

    try:
        addons = get_supervisor_client(hass).addons
        # The part before the name depends on the repository the add-on was installed from.
        slug = next((a.slug for a in await addons.list() if a.slug.endswith("_ai_agent")), None)
        if slug is None:
            return None
        info = await addons.addon_info(slug)
    except SupervisorError as err:
        _LOGGER.warning("Could not ask the Supervisor about AI Agent: %s", err)
        return None
    return f"http://{info.hostname}:{PORT}", str(info.options.get("api_token") or "")
