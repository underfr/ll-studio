# LL Studio API

REST API of the LL Studio portfolio, built with Symfony 8.1 and API Platform 4.3 on PHP 8.4 and MySQL 8.4. It serves the photographs, albums and categories to the Nuxt front end, receives the contact messages and authenticates the back office.

Installation and the whole stack are described in the [root README](../README.md). This file explains how the API is organized and the concepts to know before changing it.

## Structure

```text
backend/
├── bin/console                 Symfony console
├── config/
│   ├── packages/               bundle configuration (api_platform, security, doctrine, vich_uploader...)
│   ├── jwt/                    JWT key pair, generated on the first start, ignored by git
│   ├── routes.yaml             login, refresh and logout routes
│   └── services.yaml           service defaults and the demo password parameter
├── fixtures/photos/            reference images copied by the fixtures
├── migrations/                 Doctrine migrations, one per schema change
├── public/
│   ├── index.php               front controller
│   └── uploads/photos/         uploaded images, served directly by Nginx
└── src/
    ├── Command/                CreateAdminCommand (app:create-admin)
    ├── DataFixtures/           AppFixtures, the development data set
    ├── Doctrine/               VisibleContentExtension and Filter/VisibleContentFilter
    ├── Entity/                 Album, Category, ContactMessage, Photo, User, RefreshToken
    ├── EventListener/          LoginFailureListener, VisibleContentFilterListener
    ├── Factory/                Foundry factories used by the fixtures and the tests
    ├── OpenApi/                LogoutOpenApiFactory
    ├── Repository/             one Doctrine repository per entity
    ├── Security/               ContentVisibility, Role, Voter/ContentVoter
    ├── Serializer/             MultipartDecoder, UploadedFileDenormalizer, PhotoContentUrlNormalizer
    └── State/                  CurrentUserProvider, PhotoUploadProcessor, UserPasswordHasherProcessor
```

The resources are declared with PHP attributes on the entities: operations, security expressions, serialization groups, filters and OpenAPI descriptions all live next to the fields they describe.

## Data model

| Entity | Table | Role |
|---|---|---|
| `Category` | `category` | theme used as a filter (Paysage, Spectacle...); unique name and slug |
| `Photo` | `photo` | photograph with its title, alternative text, file and visibility; belongs to one category, has an owner |
| `Album` | `album`, `album_photo` | series of photos on one subject, with an optional cover; belongs to one category, has an owner |
| `ContactMessage` | `contact_message` | message sent from the contact page, with its read flag |
| `User` | `user` | account with roles (`ROLE_USER`, `ROLE_ADMIN`) |
| `RefreshToken` | `refresh_token` | refresh tokens of open sessions, not exposed by the API |

## Key concepts

### Content visibility

Photos and albums have a `visible` flag. A hidden item must not leak anywhere: not in a list, not by its identifier, not inside an album, not in a counter. The rule, defined once in `Security/ContentVisibility`, is:

- the administrator sees everything;
- a logged-in account also sees its own hidden content, so it can edit it again;
- everyone else sees visible content only.

Two mechanisms apply it, on purpose:

- **`Doctrine/VisibleContentExtension`** constrains the root query that API Platform builds for collections and items. A hidden photo requested by its identifier answers 404. It runs inside the API Platform provider, so it cannot be skipped.
- **`Doctrine/Filter/VisibleContentFilter`** is a Doctrine SQL filter, applied to every query on a photo or an album: joins, lazy-loaded collections (`Album::$photos`), and the counters `photoCount`. It is enabled per request by `EventListener/VisibleContentFilterListener`, once the firewall knows who the caller is.

Consequence: during an HTTP request, what a repository returns depends on who sent it. The filter is disabled in the console, so commands and fixtures see everything.

### Permissions and the content voter

Operations are protected one by one with `security` expressions on the resources; there is no global restriction on `/api`, so the public gallery needs no token. Editing and deleting a photo or an album goes through `Security/Voter/ContentVoter` (`CONTENT_EDIT`, `CONTENT_DELETE`): the administrator may always, otherwise only the owner of the content may. Categories, messages and accounts are reserved to the administrator, except that an account can read and update itself (`/api/me`).

### Photo upload

`POST /api/photos` accepts `multipart/form-data`: the image in `imageFile`, the other fields as form fields (an IRI for `category`, JSON for structured values).

1. `Serializer/MultipartDecoder` turns the form fields and files of the request into data for the serializer.
2. `Serializer/UploadedFileDenormalizer` hands the uploaded file to the entity unchanged.
3. The constraints of `Photo::$imageFile` check the file: JPEG, PNG or WebP, at most 8 MB, between 800 × 600 and 8000 × 8000 pixels, and really decodable (a renamed text file is refused).
4. `State/PhotoUploadProcessor` credits the photo to the logged-in account, then the Doctrine processor saves it.
5. VichUploader writes the file to `public/uploads/photos` under a unique name during the flush, and deletes the old file when a photo is replaced or removed.
6. On output, `Serializer/PhotoContentUrlNormalizer` fills `contentUrl` (`/uploads/photos/...`), which Nginx serves without going through PHP.

The 8 MB limit is lower than the PHP and Nginx ones, so that an oversized file gets a readable validation error instead of a 413.

### Authentication: JWT and refresh cookie

- `POST /api/login` (firewall `login`) checks the email and the password and returns a **JWT access token**, valid for 1 hour, in the response body. Login is throttled: 5 failures in 15 minutes per account and per IP address lock it, and `EventListener/LoginFailureListener` turns that lock into a **429** with a `Retry-After` header.
- The same response sets the **refresh token** in a cookie: `HttpOnly` (no script can read it), `SameSite=Strict`, path `/api/token`, valid for 30 days. It is single use: each refresh replaces it with a new one, valid for 30 more days. It is never in the response body, and the database only stores its hash.
- `POST /api/token/refresh` exchanges the cookie for a new access token, without the password. Each account keeps at most 5 open sessions.
- `POST /api/token/invalidate` deletes the refresh token and clears the cookie. It works without an access token, which has usually expired by then. `OpenApi/LogoutOpenApiFactory` documents this route, which no controller declares.
- Every other route reads the access token from the `Authorization: Bearer` header; the `api` firewall is stateless.

### Back-office session

The front end keeps the access token in the memory of the browser tab only. On a page load, it calls `/api/token/refresh` to get a new one from the cookie; when a request answers 401, it refreshes once and retries. `GET /api/me` (`State/CurrentUserProvider`) tells the front end who is logged in and whether the account is an administrator. Accounts without `ROLE_ADMIN` are refused by the back office.

### Accounts and passwords

`User::$plainPassword` is write only: `State/UserPasswordHasherProcessor` hashes it, then forgets it. The first administrator of an installation is created with `app:create-admin`, since creating an account through the API already requires an administrator.

## Commands

From the repository root, the commands run in the PHP container:

```bash
docker compose -f docker/docker-compose.yml exec php php bin/console <command>
```

| Command | Purpose |
|---|---|
| `doctrine:migrations:migrate --no-interaction` | apply the pending migrations |
| `doctrine:migrations:diff` | generate a migration from the entity changes; review it before committing |
| `doctrine:schema:validate` | check that the mapping and the database agree |
| `doctrine:fixtures:load --no-interaction` | reset the database with the development data set |
| `app:create-admin [email] [first-name] [last-name]` | create an administrator account; the password is always asked interactively |
| `lint:container` | check the service container |
| `lint:yaml config --parse-tags` | check the YAML configuration |
| `debug:router` | list the routes |
| `cache:clear` | clear the cache of the current environment |

`php bin/console` rather than `bin/console`: a Windows checkout may give `bin/console` CRLF line endings, which break its shebang inside the Linux container.

To open a shell in the container: `docker compose -f docker/docker-compose.yml exec php sh`. Composer runs there too: `composer require <package>`.

### Quality checks

Composer scripts, in the same container (`docker compose -f docker/docker-compose.yml exec php composer <script>`). The CI job "Back-end (lint)" runs the same checks on every push.

| Script | Purpose |
|---|---|
| `composer cs-check` | coding standard with PHP CS Fixer (`.php-cs-fixer.dist.php`: Symfony rule set, strict types in every file); lists the files to fix with their diff, changes nothing |
| `composer cs-fix` | fixes the coding standard in place |
| `composer phpstan` | static analysis of `src/` at level 6 (`phpstan.dist.neon`), with no baseline; on a fresh checkout, run `php bin/console cache:warmup` first |
| `composer audit` | security advisories of the locked dependencies |
| `composer back-end-audit` | the three checks in a row: advisories, coding standard, PHPStan |

The results of the last audit are in [docs/back-end-audit.md](../docs/back-end-audit.md).

The tests (`vendor/bin/phpunit`) live on the `tests` branch; see the [root README](../README.md#tests).

## Environment variables

Symfony reads `.env` (created from `.env.example` on the first start), then `.env.local`, then the real environment variables, which win. Under Docker, `docker/docker-compose.yml` injects the values marked "Compose".

| Variable | Source | Purpose |
|---|---|---|
| `APP_ENV`, `APP_DEBUG` | Compose (`docker/.env`) | environment (`dev`, `test`, `prod`) and debug mode |
| `APP_SECRET` | `.env.local`, generated by the entrypoint | secret of the framework |
| `DATABASE_URL` | Compose, built from the `MYSQL_*` values of `docker/.env` | MySQL connection |
| `CORS_ALLOW_ORIGIN` | Compose | regular expression of the origins allowed to call the API (the front end) |
| `DEFAULT_URI` | `.env` | absolute URL used by console commands |
| `JWT_SECRET_KEY`, `JWT_PUBLIC_KEY` | `.env` | paths of the key pair in `config/jwt/` |
| `JWT_PASSPHRASE` | `.env.local`, generated by the entrypoint | passphrase of the private key |
| `MESSENGER_TRANSPORT_DSN` | `.env` | Messenger transport (Doctrine) |
| `MAILER_DSN` | `.env` | mail transport, `null://null` in development |
| `FIXTURES_ADMIN_PASSWORD` | `.env.local`, optional | password of the demo administrator (default in `config/services.yaml`) |

No secret is versioned: `.env.example` only holds empty placeholders, and the entrypoint writes the generated secrets to `.env.local`, which git ignores.

## Conventions

- `declare(strict_types=1)`, typed properties and return types everywhere. Services, factories and fixtures are `final` (and `readonly` when they hold no state); entities and repositories are not, since Doctrine extends them.
- Formatting follows the Symfony rule set of PHP CS Fixer: run `composer cs-fix` before committing, the CI fails on any difference. New code must pass PHPStan level 6 without a baseline.
- English for code, comments and PHPDoc; French for every message a user can read (validation messages, errors, command output).
- PHPDoc on every class and every public or protected method, with precise array types (`array<string, mixed>`, `list<string>`) and `@throws` when an exception leaves the method. Comments explain why, not what.
- One migration per schema change, never edited once merged. A rename is written by hand (see `Version20261212120000`) so that data is kept.
- Validation lives on the entities, so the API and `app:create-admin` apply the same rules.
