#!/bin/sh
# A throwaway Home Assistant with demo devices on http://127.0.0.1:8124 (test / test-only).
cd "$(dirname "$0")" || exit 1
docker stop -t 3 pult-test >/dev/null 2>&1
for _ in 1 2 3 4 5 6 7 8 9 10; do docker inspect pult-test >/dev/null 2>&1 || break; sleep .5; done
docker run -d -e PULT_LANG --rm --name pult-test -p 127.0.0.1:8124:8123 \
  -v "$PWD/ha/configuration.yaml:/seed.yaml:ro" -v "$PWD/../custom_components:/config/custom_components:ro" \
  -v "$PWD/fake_agent.py:/fake_agent.py:ro" --entrypoint sh ghcr.io/home-assistant/home-assistant:2026.12.3 \
  -c 'sed "s/language: ru/language: ${PULT_LANG:-ru}/" /seed.yaml > /config/configuration.yaml; python3 /fake_agent.py >/tmp/fake.log 2>&1 & exec python3 -m homeassistant -c /config' >/dev/null || exit 1
for _ in $(seq 60); do curl -sf -o /dev/null -m 2 http://127.0.0.1:8124/api/onboarding && break; sleep .5; done
uv run -q --with aiohttp python setup.py "${1:-/tmp/ha_tokens.json}"
