#!/bin/sh
# Waits until a URL answers with a success status, or gives up.
#
#   sh docker/scripts/wait-for-url.sh <url> [timeout in seconds, default 300]
#   INSECURE=1 sh docker/scripts/wait-for-url.sh https://... # self-signed certificate
#
# Used by the CI after starting a stack: containers being up does not mean
# that Composer, pnpm, the Nuxt development server or the routes of Traefik
# are ready.
set -eu

url=${1:?usage: wait-for-url.sh <url> [timeout]}
timeout=${2:-300}
elapsed=0

insecure=
if [ "${INSECURE:-0}" = 1 ]; then
    insecure=--insecure
fi

# shellcheck disable=SC2086
until curl --silent --fail --output /dev/null --max-time 30 $insecure "$url"; do
    if [ "$elapsed" -ge "$timeout" ]; then
        echo "$url did not answer within ${timeout}s." >&2
        exit 1
    fi
    sleep 5
    elapsed=$((elapsed + 5))
done

echo "$url answers after ${elapsed}s."
