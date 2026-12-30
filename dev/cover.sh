#!/bin/sh
# Runs Python inside the image of Home Assistant and counts the lines of Pult that ran.
cd /config && pip install -q coverage >/dev/null 2>&1 && COVERAGE_FILE=/cov/python exec python3 -m coverage run "$@"
