# LL Studio

[![CI](https://github.com/underfr/ll-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/underfr/ll-studio/actions/workflows/ci.yml)

Portfolio of a photographer: a public site that shows photographs, albums and categories, a contact form, and a back office to manage the content. The project is built for the *Concepteur Développeur d'Applications* (CDA) certification.

The code, the comments and the documentation are in English. The text shown to visitors and to the administrator is in French, like the site itself.

## Contents

- [Features](#features)
- [Technical stack](#technical-stack)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Usage](#usage)
- [Tests](#tests)
- [Quality and audits](#quality-and-audits)
- [Continuous integration](#continuous-integration)
- [Deployment](#deployment)
- [Work method](#work-method)
- [Documentation](#documentation)
- [Author](#author)

## Features

**Public site** (rendered on the server, indexable):

- home page with the latest photograph, the categories, featured albums and an about block;
- gallery of every published photograph, filtered by category, in masonry or grid mode, with a full-screen lightbox navigable with the keyboard;
- list of the albums, filtered by category, and one page per album;
- contact page;
- accessibility (skip link, focus management, contrast checked against WCAG AA) and SEO (titles, descriptions, `robots.txt`) built in from the start.

**Back office** (rendered in the browser only, not indexed):

- login with an email address and a password, locked for 15 minutes after 5 failures;
- dashboard with one entry per section: photos, albums, categories, messages. The management screens are being built (issues #27 to #30, #42).

**REST API**:

- photos, albums, categories, contact messages and user accounts, in JSON-LD (Hydra) or plain JSON;
- paginated collections with search, sorting and date filters;
- photo upload in `multipart/form-data`, with format and size checks;
- JWT authentication, with the refresh token in an HttpOnly cookie;
- hidden content stays invisible to visitors at every depth of the API: lists, items, nested relations and counters.

**Photo import tool** (`photo-mcp/`, on the photographer's machine):

- local MCP server that indexes a large photo library, spots exact copies, bursts and blurry shots, and shows contact sheets to an MCP client such as Claude;
- the client proposes the selection and writes the titles, alternative texts and descriptions; the user approves;
- export to WebP within the limits of the API (metadata and GPS position removed) and upload through the API, into the right category and albums.

## Technical stack

| Layer | Technology | Version |
|---|---|---|
| API | PHP | 8.4 |
| | Symfony | 8.1 |
| | API Platform | 4.3 |
| | Doctrine ORM / Migrations | 3.6 / 4.0 |
| | LexikJWTAuthenticationBundle, GesdinetJWTRefreshTokenBundle | 3.2, 3.0 |
| | VichUploaderBundle | 2.10 |
| Database | MySQL | 8.4 |
| Front end | Nuxt (Vue 3, server-side rendering) | 4.5 |
| | Tailwind CSS, daisyUI | 4.3, 5.7 |
| Runtime | Node.js, pnpm | 24, 10 (in the container) |
| Web server | Nginx (in front of PHP-FPM) | 1.29 |
| Environment | Docker Compose | v2 |
| Photo import tool | Node.js, MCP TypeScript SDK, sharp (libvips), Vitest | 24, 1.32, 0.35, 5.1 |
| Tests (`tests` branch) | PHPUnit, Foundry | 13, 2 |
| | Vitest, Vue Test Utils, Cypress | 5.0, 2.5, 16.1 |

## Architecture

```mermaid
flowchart LR
    visitor([Visitor or administrator<br/>web browser])

    subgraph docker [Docker Compose network]
        frontend["frontend<br/>Nuxt 4 server<br/>:3000"]
        nginx["nginx<br/>:8000"]
        php["php<br/>PHP-FPM 8.4<br/>Symfony + API Platform"]
        database[("database<br/>MySQL 8.4")]
    end

    visitor -- "pages (HTML rendered on the server)" --> frontend
    visitor -- "API calls from the browser<br/>JSON-LD, JWT, refresh cookie" --> nginx
    frontend -- "API calls during server rendering<br/>http://nginx" --> nginx
    nginx -- "/api, FastCGI" --> php
    nginx -- "/uploads, static files" --> uploads["photo files<br/>backend/public/uploads"]
    php -- "Doctrine ORM" --> database
    php -- "VichUploader" --> uploads
```

- **Nuxt renders the public pages on the server**: the HTML sent to the visitor already contains the photographs, which helps indexing and the first display. The back office (`/admin`) is rendered in the browser only.
- **The browser and the Nuxt server both call the API**: the browser through the published port (`http://localhost:8000`), the Nuxt server through the internal Docker network (`http://nginx`).
- **Nginx serves the uploaded images directly** from `backend/public/uploads/photos`; only `/api` reaches PHP.
- **Authentication is stateless on the API side**: a short-lived JWT (1 hour) kept in the memory of the browser tab, and a refresh token (30 days) in an HttpOnly, `SameSite=Strict` cookie that only the API reads.

## Repository layout

```text
ll-studio/
├── backend/               Symfony API: entities, security, serialization (see backend/README.md)
│   ├── config/            bundle configuration, routes, security
│   ├── fixtures/photos/   reference images of the development data set
│   ├── migrations/        Doctrine migrations
│   ├── public/            front controller; uploads/ receives the photos
│   └── src/               application code
├── frontend/              Nuxt site and back office (see frontend/README.md)
│   ├── app/               pages, layouts, components, composables, middleware
│   └── public/            static files (robots.txt, favicon)
├── docker/                Docker Compose stack, Dockerfiles, Nginx configuration
├── photo-mcp/             local MCP server to sort and publish photos (see photo-mcp/README.md)
├── docs/                  operations, deployment, audits, test and audit plan
└── .github/workflows/     continuous integration
```

The automated tests and their documentation live on the [`tests`](https://github.com/underfr/ll-studio/tree/tests) branch (see [Tests](#tests)).

## Prerequisites

- **Git**.
- **Docker** with **Docker Compose v2** (Docker Desktop on Windows and macOS, Docker Engine on Linux).
- Free ports on the host: **3000** (site), **8000** (API) and **3306** (MySQL). They can be changed in `docker/.env`.

Nothing else is needed on the host: PHP, Composer, Node.js and pnpm run inside the containers. Node.js 24 and pnpm are only needed on the host to run the end-to-end tests of the `tests` branch.

## Installation

All the commands run from the repository root.

**1. Clone the repository.**

```bash
git clone https://github.com/underfr/ll-studio.git
cd ll-studio
```

**2. Create the environment file of the Docker stack.**

```bash
cp docker/.env.example docker/.env
```

The default values work as they are on a development machine. `backend/.env` and the secrets of the installation (`APP_SECRET`, `JWT_PASSPHRASE`, JWT key pair) are created automatically on the first start of the PHP container, in files that git ignores: no secret goes through the repository.

**3. Build and start the stack.**

```bash
docker compose -f docker/docker-compose.yml up -d --build
```

The first start takes a few minutes: the PHP container installs the Composer dependencies and generates the JWT keys, and the front-end container installs the pnpm dependencies. Follow the progress with `docker compose -f docker/docker-compose.yml logs -f php frontend`; the site is ready when the `frontend` log shows the Nuxt URL.

**4. Create the database schema.**

Console commands are run as `php bin/console` rather than `bin/console`: on Windows, git may check `bin/console` out with CRLF line endings, which breaks its shebang inside the Linux container.

```bash
docker compose -f docker/docker-compose.yml exec php php bin/console doctrine:migrations:migrate --no-interaction
```

**5. Load the demo data.**

```bash
docker compose -f docker/docker-compose.yml exec php php bin/console doctrine:fixtures:load --no-interaction
```

This loads real portfolio content (seven categories, twelve photographs with their image files, two albums, contact messages) and a demo administrator account:

| Email | Password |
|---|---|
| `admin@ll-studio.test` | `Demo-LLStudio-2026!` |

The password is a development value, set in `backend/config/services.yaml` and overridable with `FIXTURES_ADMIN_PASSWORD` in `backend/.env.local`. Fixtures are never loaded in production.

**6. Optional: create your own administrator account.**

```bash
docker compose -f docker/docker-compose.yml exec php php bin/console app:create-admin
```

The command asks for the email address, the first name, the last name and the password (typed twice, hidden). See [docs/operations.md](docs/operations.md).

**7. Open the application.**

| What | URL |
|---|---|
| Public site | http://localhost:3000 |
| Back office | http://localhost:3000/admin (login page: http://localhost:3000/admin/login) |
| API entry point | http://localhost:8000/api |
| API documentation (Swagger UI) | http://localhost:8000/api/docs |

To stop the stack: `docker compose -f docker/docker-compose.yml down`. Add `-v` to also delete the database and the dependency volumes.

## Usage

### Public site

Browse the home page, the gallery (`/gallery`) and the albums (`/albums`). The gallery state lives in the URL, so every view can be shared: `/gallery?category=spectacle&view=grid` shows the "Spectacle" category in grid mode. A click on a photograph opens the lightbox; the arrow keys move between photos and Escape closes it.

### Back office

Log in at http://localhost:3000/admin/login with the demo account or the one created by `app:create-admin`. Only accounts with the administrator role get in. The session survives a page reload (the refresh cookie gives a new access token) and ends after 30 days without activity or on logout. When the session expires, the login page explains why and brings you back to the page you were on.

### API

The Swagger UI at http://localhost:8000/api/docs documents and lets you try every operation. Reading published content needs no account:

```bash
curl http://localhost:8000/api/photos
curl "http://localhost:8000/api/albums?category.slug=spectacle"
```

Write operations need a token. Log in, then send the token in the `Authorization` header:

```bash
curl -X POST http://localhost:8000/api/login \
     -H "Content-Type: application/json" \
     -d '{"email": "admin@ll-studio.test", "password": "Demo-LLStudio-2026!"}'

curl http://localhost:8000/api/me -H "Authorization: Bearer <token>"
```

| Resource | Routes | Access |
|---|---|---|
| Photos | `/api/photos` | read: everyone (hidden photos only for their owner and the administrator); write: administrator or owner |
| Albums | `/api/albums` | same rules as photos |
| Categories | `/api/categories` | read: everyone; write: administrator |
| Contact messages | `/api/contact_messages` | send: everyone; read, mark as read, delete: administrator |
| Accounts | `/api/users`, `/api/me` | administrator, or the account itself |
| Authentication | `/api/login`, `/api/token/refresh`, `/api/token/invalidate` | public |

### Photo import (MCP server)

`photo-mcp/` is a local MCP server for the photographer's library: it indexes the folders, groups copies and bursts, shows contact sheets to Claude, which proposes the selection and writes the texts, then converts the chosen photos to WebP and publishes them through the API, only after an explicit agreement. It runs on the host, not in Docker:

```bash
cd photo-mcp
pnpm install && pnpm build
cp .env.example .env    # photo folders, and the administrator account to publish
```

Claude Code started from the repository root finds it through `.mcp.json`. Configuration, tools, workflow and command line: [photo-mcp/README.md](photo-mcp/README.md).

## Tests

The automated tests are kept on the [`tests`](https://github.com/underfr/ll-studio/tree/tests) branch, regularly synchronized with `main`. They are written from **business rules** rather than from the code: 129 established rules, 155 test cases, each test tagged with the id of the case it verifies.

| Suite | Scope | Command, from the repository root |
|---|---|---|
| PHPUnit | API: unit and functional tests on a dedicated test database | `docker compose -f docker/docker-compose.yml exec php vendor/bin/phpunit` |
| Vitest | front end: composables, middleware, components and pages | `docker compose -f docker/docker-compose.yml exec frontend pnpm test` |
| Cypress | end to end, in a real browser against the running stack | `cd e2e && pnpm test` |
| Traceability | every case has a test, every rule has a case | `node docs/tests/check-traceability.mjs` |

To run them:

```bash
git switch tests
sh backend/tests/prepare-environment.sh   # once: test database and JWT passphrase
cd e2e && pnpm install                    # once: Cypress on the host
```

Warning: the Cypress suite reloads the fixtures, which resets the development database. Everything is detailed in `docs/tests/03-execution.md` on the `tests` branch, and the overall strategy in [docs/test-and-audit-plan.md](docs/test-and-audit-plan.md).

## Quality and audits

The same checks run in CI on every push. Locally, from the repository root, in the containers of the development stack:

| Check | API (`docker compose -f docker/docker-compose.yml exec php ...`) | Front end (`docker compose -f docker/docker-compose.yml exec frontend ...`) |
|---|---|---|
| Formatting | `composer cs-check` (PHP CS Fixer, Symfony rule set); fix with `composer cs-fix` | `pnpm lint` (ESLint, Nuxt rules); fix with `pnpm lint:fix` |
| Static analysis and types | `composer phpstan` (PHPStan level 6, no baseline) | `pnpm typecheck` (vue-tsc) |
| Dependency advisories | `composer audit` | `pnpm audit --audit-level=high` |
| All the API checks in a row | `composer back-end-audit` | |

- **Back-end audit**: security, dependencies and static analysis of the API, in [docs/back-end-audit.md](docs/back-end-audit.md).
- **Test and audit plan**: what is checked (functional tests, accessibility, performance, security, compatibility), with which tools and when, in [docs/test-and-audit-plan.md](docs/test-and-audit-plan.md).
- **Conventions**: `declare(strict_types=1)` and typed properties in PHP, TypeScript in the front end, PHPDoc and JSDoc on every class, public method, composable and component. The formatting is checked by PHP CS Fixer and ESLint (details in [backend/README.md](backend/README.md#quality-checks) and [frontend/README.md](frontend/README.md#commands)).

## Continuous integration

The [CI workflow](.github/workflows/ci.yml) runs on every push, on the pull requests to `main` and `tests`, and every Monday: Composer validation, `lint:container`, `lint:yaml`, PHP CS Fixer and PHPStan on the API, ESLint, vue-tsc and the production build of the front end, type check, tests and build of the photo MCP server, audit of the PHP and JavaScript dependencies, the test suites when the branch contains them, and a build of the production stack checked by a smoke test over HTTPS. Results are on the [Actions page](https://github.com/underfr/ll-studio/actions/workflows/ci.yml).

## Deployment

Production runs on the same Docker images, behind Traefik with HTTPS. The full procedure (server installation, settings and secrets, first start, backups, updates, rollback, troubleshooting) is in [docs/deployment.md](docs/deployment.md).

## Work method

- **One issue per need**, on the GitHub project board, with acceptance criteria.
- **One branch per issue**, named after it: `feat/22-lightbox`, `feat/36-37-ci-and-production-compose`, `refactor/39-english-codebase`.
- **One pull request per branch**, reviewed against the issue, merged into `main` once the CI is green. The PR description closes its issue (`Closes #25`).
- **Conventional commits in English**: `feat(front): ...`, `fix(back): ...`, `docs: ...`, `refactor!: ...` for a breaking change.
- **Code and documentation in English**, text shown to users in French.

## Documentation

| Document | Content |
|---|---|
| [backend/README.md](backend/README.md) | structure of the API, key concepts, commands, environment variables |
| [frontend/README.md](frontend/README.md) | structure of the Nuxt application, key concepts, commands, environment variables |
| [photo-mcp/README.md](photo-mcp/README.md) | photo import MCP server: configuration, tools, workflow, command line |
| [docs/operations.md](docs/operations.md) | operations on an installation (administrator account) |
| [docs/deployment.md](docs/deployment.md) | production deployment |
| [docs/back-end-audit.md](docs/back-end-audit.md) | audit of the API |
| [docs/test-and-audit-plan.md](docs/test-and-audit-plan.md) | test and audit strategy |
| `docs/tests/` on the `tests` branch | business rules, test plan, execution reports |

## Author

Loïck Laurent ([@underfr](https://github.com/underfr)), photographer and developer, for the CDA certification.
