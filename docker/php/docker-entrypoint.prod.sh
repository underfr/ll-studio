#!/bin/sh
# Entrypoint of the production image (target "prod" of docker/php/Dockerfile).
#
# Sources, dependencies and cache are already in the image. On start, this
# script only refuses to run without real secrets, and creates the JWT key
# pair the first time, in the jwt_keys volume.
set -e

if [ "$1" = "php-fpm" ]; then

    # 1. Secrets come from docker/.env.prod. An empty value or the
    #    placeholder of the template would make every token forgeable.
    for name in APP_SECRET JWT_PASSPHRASE; do
        eval "value=\${$name:-}"
        if [ -z "$value" ] || [ "$value" = "change-me" ]; then
            echo "[entrypoint] $name is missing: set a random value in docker/.env.prod." >&2
            exit 1
        fi
    done

    # 2. JWT key pair, encrypted with JWT_PASSPHRASE. It stays in its volume
    #    across updates; deleting it signs every administrator out.
    if [ ! -f config/jwt/private.pem ]; then
        echo "[entrypoint] generating the JWT key pair..."
        php bin/console lexik:jwt:generate-keypair --skip-if-exists --no-interaction
    fi
fi

exec docker-php-entrypoint "$@"
