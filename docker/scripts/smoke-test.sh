#!/bin/sh
# Smoke test of a running production stack, from the outside, over HTTPS.
# Run it after each deployment; the CI runs it on a throwaway stack.
#
#   sh docker/scripts/smoke-test.sh example.com
#   INSECURE=1 sh docker/scripts/smoke-test.sh llstudio.localhost   # self-signed certificate
#
# It checks the redirection to HTTPS, the security headers, the server-side
# rendering of the site, the API (database included) and the CORS rules.
set -eu

domain=${1:?usage: smoke-test.sh <domain>}
site="https://$domain"
api="https://api.$domain"

curl_options="--silent --show-error --max-time 30"
if [ "${INSECURE:-0}" = 1 ]; then
    curl_options="$curl_options --insecure"
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failures=0

pass() { echo "ok    $1"; }
fail() {
    echo "FAIL  $1" >&2
    failures=$((failures + 1))
    # On GitHub Actions, also as an annotation, readable without the log.
    if [ "${GITHUB_ACTIONS:-}" = true ]; then
        echo "::error title=Smoke test::$1"
    fi
}

# On GitHub Actions, shows a saved response as an annotation when a check failed.
annotate_response() {
    if [ "${GITHUB_ACTIONS:-}" = true ] && [ "$failures" -gt 0 ]; then
        content=$( (cat "$work/$1.headers"; head -c 600 "$work/$1.body") | tr -d '\r' \
            | sed 's/%/%25/g' | awk '{ printf "%s%%0A", $0 }')
        echo "::warning title=Response $1::$content"
    fi
}

# request <name> <url> [curl options...]: saves the headers and the body, and
# prints the status code.
request() {
    name=$1
    url=$2
    shift 2
    : > "$work/$name.headers"
    : > "$work/$name.body"
    # shellcheck disable=SC2086
    status=$(curl $curl_options --dump-header "$work/$name.headers" --output "$work/$name.body" \
        --write-out '%{http_code}' "$@" "$url") || true
    echo "${status:-000}"
}

has_header() { grep -qi "^$2:" "$work/$1.headers"; }
header_matches() { grep -i "^$2:" "$work/$1.headers" | grep -qiE "$3"; }

# --- Plain HTTP is redirected to HTTPS ---------------------------------------
for host in "$domain" "api.$domain"; do
    code=$(request "redirect-$host" "http://$host/")
    if echo "$code" | grep -qE '^30[178]$' && header_matches "redirect-$host" location "^location: https://$host/"; then
        pass "http://$host/ redirects to HTTPS ($code)"
    else
        fail "http://$host/ should redirect to HTTPS, got $code"
    fi
done

# --- Public site, rendered by the Nuxt server --------------------------------
code=$(request site "$site/")
[ "$code" = 200 ] && pass "$site/ answers 200" || fail "$site/ answers $code"

if grep -q "api.$domain" "$work/site.body"; then
    pass "the served HTML points to the public API origin"
else
    fail "the served HTML does not mention api.$domain (NUXT_PUBLIC_API_BASE)"
fi

header_matches site strict-transport-security 'max-age=[1-9]' && pass "HSTS" || fail "HSTS header missing"
header_matches site content-security-policy "default-src 'self'" && pass "Content-Security-Policy" || fail "Content-Security-Policy missing"
header_matches site x-content-type-options nosniff && pass "X-Content-Type-Options" || fail "X-Content-Type-Options missing"
header_matches site x-frame-options deny && pass "X-Frame-Options" || fail "X-Frame-Options missing"
has_header site referrer-policy && pass "Referrer-Policy" || fail "Referrer-Policy missing"
has_header site x-powered-by && fail "X-Powered-By is exposed" || pass "no X-Powered-By header"

# --- API -----------------------------------------------------------------------
code=$(request entrypoint "$api/api" --header 'Accept: application/ld+json')
[ "$code" = 200 ] && pass "$api/api answers 200" || fail "$api/api answers $code"
header_matches entrypoint strict-transport-security 'max-age=[1-9]' && pass "HSTS on the API" || fail "HSTS header missing on the API"

# Reads the database: fails if MySQL is unreachable or the schema is missing.
code=$(request photos "$api/api/photos" --header 'Accept: application/ld+json')
[ "$code" = 200 ] && pass "$api/api/photos answers 200" || fail "$api/api/photos answers $code"

# --- CORS: the public site may call the API with its cookie --------------------
request preflight "$api/api/login" --request OPTIONS \
    --header "Origin: $site" \
    --header 'Access-Control-Request-Method: POST' \
    --header 'Access-Control-Request-Headers: content-type' > /dev/null
if header_matches preflight access-control-allow-origin "^access-control-allow-origin: $site\s*$" \
    && header_matches preflight access-control-allow-credentials true; then
    pass "CORS allows $site with credentials"
else
    fail "CORS does not allow $site with credentials"
fi

request foreign "$api/api/login" --request OPTIONS \
    --header 'Origin: https://attacker.example' \
    --header 'Access-Control-Request-Method: POST' > /dev/null
has_header foreign access-control-allow-origin \
    && fail "CORS allows https://attacker.example" \
    || pass "CORS refuses another origin"

# -------------------------------------------------------------------------------
if [ "$failures" -gt 0 ]; then
    for name in "redirect-$domain" site entrypoint photos preflight; do
        annotate_response "$name"
    done
    echo "$failures check(s) failed." >&2
    exit 1
fi
echo "All checks passed."
