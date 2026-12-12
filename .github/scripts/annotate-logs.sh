#!/bin/sh
# Prints the end of each container log as a GitHub annotation, after a failed
# job. Annotations can be read from the run summary and the public API,
# whereas the full log requires signing in.
#
#   sh .github/scripts/annotate-logs.sh "<docker compose command>" [lines]
set -u

compose=$1
lines=${2:-30}

for service in $($compose config --services); do
    content=$($compose logs --no-color --no-log-prefix --tail="$lines" "$service" 2>&1 \
        | tr -d '\r' | sed 's/%/%25/g' | awk '{ printf "%s%%0A", $0 }')
    echo "::warning title=Logs of $service::$content"
done
