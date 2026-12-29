"""Find the AI Agent add-on on this Home Assistant, so that nobody types its address and token."""

from __future__ import annotations

import logging
import re

from homeassistant.core import HomeAssistant
from homeassistant.helpers.hassio import is_hassio

_LOGGER = logging.getLogger(__name__)
PORT = 7682
# The part before the name depends on the repository the add-on was installed from.
SLUG = re.compile(r"([0-9a-f]{8}|local)_ai_agent")


async def find(hass: HomeAssistant) -> tuple[str, str] | None:
    """Its address and API token, or None without the add-on. The token is empty until it is set.

    LookupError when the Supervisor cannot say.
    """
    if not is_hassio(hass):
        return None
    from aiohasupervisor import SupervisorError
    from homeassistant.components.hassio import get_supervisor_client

    try:
        addons = get_supervisor_client(hass).addons
        slug = next((a.slug for a in await addons.list() if SLUG.fullmatch(a.slug)), None)
        if slug is None:
            return None
        info = await addons.addon_info(slug)
    except SupervisorError as err:
        _LOGGER.warning("Could not ask the Supervisor about AI Agent: %s", err)
        raise LookupError from err
    return f"http://{info.hostname}:{PORT}", str(info.options.get("api_token") or "")
