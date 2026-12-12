#!/bin/sh
# Prints the end of each container log as a GitHub annotation, after a failed
# job.
#
#   sh .github/scripts/annotate-logs.sh "<docker compose command>" [lines]
set -u

compose=$1
lines=${2:-30}
here=$(dirname "$0")

for service in $($compose config --services); do
    $compose logs --no-color --no-log-prefix --tail="$lines" "$service" 2>&1 \
        | sh "$here/annotate.sh" warning "Logs of $service"
done
