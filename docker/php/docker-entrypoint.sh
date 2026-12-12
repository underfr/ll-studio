#!/bin/sh
set -e

if [ "$1" = "php-fpm" ]; then

    # 1. Symfony configuration. The repository only holds .env.example: the
    #    actual .env file is derived from it here and stays out of the
    #    repository.
    if [ ! -f .env ]; then
        echo "[entrypoint] .env missing, copying it from .env.example..."
        cp .env.example .env
    fi

    # 2. Secrets specific to this installation, written to .env.local, which
    #    is not versioned. Each clone therefore generates its own: no secret
    #    ever goes through git.
    if ! grep -qs '^APP_SECRET=..*' .env.local; then
        echo "[entrypoint] generating APP_SECRET..."
        printf 'APP_SECRET=%s\n' "$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')" >> .env.local
    fi

    if ! grep -qs '^JWT_PASSPHRASE=..*' .env.local; then
        echo "[entrypoint] generating JWT_PASSPHRASE..."
        printf 'JWT_PASSPHRASE=%s\n' "$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')" >> .env.local
        # The passphrase changes: the existing keys could no longer be
        # decrypted, so they are generated again at step 4.
        rm -f config/jwt/private.pem config/jwt/public.pem
    fi

    # 3. In development the sources are mounted from the host: vendor/ lives
    #    in a named volume and must be (re)installed on the first start.
    if [ ! -f vendor/autoload_runtime.php ]; then
        echo "[entrypoint] vendor/ missing, installing the Composer dependencies..."
        composer install --prefer-dist --no-interaction --no-progress
    fi

    # 4. JWT key pair, also kept out of the repository (config/jwt/*.pem).
    if [ ! -f config/jwt/private.pem ]; then
        echo "[entrypoint] generating the JWT key pair..."
        php bin/console lexik:jwt:generate-keypair --skip-if-exists --no-interaction
    fi
fi

mkdir -p var/cache var/log
chown -R www-data:www-data var 2>/dev/null || true

exec docker-php-entrypoint "$@"
