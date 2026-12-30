#!/bin/sh
# COVER=<folder> counts which lines ran.
cd "$(dirname "$0")" || exit 1
run="python3 /check.py"
set --
if [ -n "$COVER" ]; then
  run="sh /cover.sh /check.py"
  set -- -v "$COVER:/cov" -v "$PWD/cover.sh:/cover.sh:ro" -v "$PWD/../.coveragerc:/config/.coveragerc:ro"
fi
docker run --rm -w / "$@" -v "$PWD/../custom_components:/config/custom_components:ro" -v "$PWD/check_addon.py:/check.py:ro" \
  --entrypoint "" ghcr.io/home-assistant/home-assistant:2026.12.3 $run
