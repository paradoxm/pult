#!/bin/sh
cd "$(dirname "$0")" || exit 1
docker run --rm -w / -v "$PWD/../custom_components:/config/custom_components:ro" -v "$PWD/check_addon.py:/check.py:ro" \
  --entrypoint python3 ghcr.io/home-assistant/home-assistant:2026.12.3 /check.py
