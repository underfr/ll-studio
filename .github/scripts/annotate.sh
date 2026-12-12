#!/bin/sh
# Turns its standard input into one GitHub annotation.
#
#   some-command | sh .github/scripts/annotate.sh <error|warning|notice> "<title>"
#
# Annotations can be read from the run summary and from the public API,
# whereas the full log of a job requires signing in.
set -u

level=$1
title=$2

# Colour codes removed, then the encoding of the workflow commands: % first,
# then the line breaks.
content=$(sed 's/\x1b\[[0-9;]*m//g' | tr -d '\r' | sed 's/%/%25/g' | awk '{ printf "%s%%0A", $0 }')

if [ -n "$content" ]; then
    echo "::$level title=$title::$content"
fi
