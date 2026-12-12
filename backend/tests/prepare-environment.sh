#!/bin/sh
#
# Prepares the PHPUnit test environment. Run it from the host machine, once,
# with the Docker stack started, then again after every re-creation of the
# database volume:
#
#     sh backend/tests/prepare-environment.sh
#
# Two operations the tests cannot do themselves:
#
# 1. Create the test database. The official MySQL image only grants the
#    application user rights on its own database: the root account creates
#    the database suffixed with _test and opens it to that user.
#
# 2. Provide the JWT passphrase. In the test environment, Symfony does not
#    load .env.local, where the entrypoint wrote it: it is copied into
#    .env.test.local, which is loaded in test and not versioned.
set -eu

cd "$(dirname "$0")/../.."
compose="docker compose -f docker/docker-compose.yml"

$compose exec -T database sh -c '
    mysql -uroot -p"$MYSQL_ROOT_PASSWORD" 2>/dev/null <<SQL
CREATE DATABASE IF NOT EXISTS \`${MYSQL_DATABASE}_test\`
    CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON \`${MYSQL_DATABASE}_test\`.* TO "${MYSQL_USER}"@"%";
FLUSH PRIVILEGES;
SQL
    echo "Database ${MYSQL_DATABASE}_test ready."
'

$compose exec -T php sh -c '
    grep "^JWT_PASSPHRASE=" .env.local > .env.test.local
    echo "JWT passphrase copied into .env.test.local."
'
