"""Names shared by the integration."""

DOMAIN = "pult"

CONF_URL = "url"
CONF_TOKEN = "token"
CONF_AGENT = "agent"
CONF_MODEL = "model"

DEFAULT_AGENT = "claude"
# An alias, not a version: the add-on's CLI resolves it to the newest Opus.
DEFAULT_MODEL = "opus"
MODELS = ["opus", "sonnet", "haiku", "default"]
