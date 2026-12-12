# syntax=docker/dockerfile:1

###############################################################################
# base: PHP 8.4 FPM and the extensions shared by every environment
###############################################################################
FROM php:8.4-fpm-alpine AS base

# install-php-extensions handles the system dependencies of each extension
COPY --from=mlocati/php-extension-installer:latest \
     /usr/bin/install-php-extensions /usr/local/bin/

RUN apk add --no-cache git unzip icu-data-full \
 && install-php-extensions \
        pdo_mysql \
        intl \
        opcache \
        zip \
        gd \
        exif \
        apcu

COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer

ENV COMPOSER_ALLOW_SUPERUSER=1 \
    COMPOSER_MEMORY_LIMIT=-1

WORKDIR /app

###############################################################################
# dev: sources bind-mounted, dependencies installed on start
###############################################################################
FROM base AS dev

ENV APP_ENV=dev \
    APP_DEBUG=1

# Code coverage driver for PHPUnit, for development only.
# It is installed disabled (see app.dev.ini) and only turned on for a
# measurement: php -d pcov.enabled=1 vendor/bin/phpunit --coverage-text
RUN install-php-extensions pcov

COPY docker/php/conf.d/app.ini      /usr/local/etc/php/conf.d/zz-app.ini
COPY docker/php/conf.d/app.dev.ini  /usr/local/etc/php/conf.d/zz-app-dev.ini

COPY docker/php/docker-entrypoint.sh /usr/local/bin/docker-entrypoint
RUN chmod +x /usr/local/bin/docker-entrypoint

ENTRYPOINT ["docker-entrypoint"]
CMD ["php-fpm"]

###############################################################################
# prod: sources, dependencies and warmed-up cache baked into the image
###############################################################################
FROM base AS prod

ENV APP_ENV=prod \
    APP_DEBUG=0

COPY docker/php/conf.d/app.ini      /usr/local/etc/php/conf.d/zz-app.ini
COPY docker/php/conf.d/app.prod.ini /usr/local/etc/php/conf.d/zz-app-prod.ini

# Separate dependency layer: only replayed when composer.* changes
COPY backend/composer.json backend/composer.lock backend/symfony.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist \
 && composer clear-cache

COPY backend/ ./

# The repository only holds the .env.example template: .env is derived from
# it, then every .env file is compiled into .env.local.php, which Symfony
# reads without parsing anything. The real values (secrets, database URL)
# are environment variables set by docker/compose.prod.yaml: they take
# precedence over that file.
#
# config/jwt and public/uploads are mounted as volumes. Creating them here,
# owned by www-data, gives a fresh volume the same owner.
RUN cp .env.example .env \
 && composer dump-autoload --classmap-authoritative --no-dev \
 && composer dump-env prod \
 && composer run-script --no-dev post-install-cmd \
 && mkdir -p var/cache var/log config/jwt public/uploads/photos \
 && chown -R www-data:www-data var config/jwt public/uploads

COPY docker/php/docker-entrypoint.prod.sh /usr/local/bin/docker-entrypoint
RUN chmod +x /usr/local/bin/docker-entrypoint

USER www-data

ENTRYPOINT ["docker-entrypoint"]
CMD ["php-fpm"]

###############################################################################
# nginx: production web server of the API. It ships the public/ folder built
# by the prod stage (assets of the bundles); the uploaded photos come from
# the uploads volume. Defined here so that it can copy from that stage.
###############################################################################
FROM nginx:1.29-alpine AS nginx

COPY docker/nginx/prod.conf /etc/nginx/conf.d/default.conf
COPY --from=prod /app/public /app/public
