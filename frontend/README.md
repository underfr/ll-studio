# LL Studio front end

Public site and back office of the LL Studio portfolio, built with Nuxt 4.5 (Vue 3, TypeScript), Tailwind CSS 4 and daisyUI 5. The public pages are rendered on the server; the back office is rendered in the browser.

Installation and the whole stack are described in the [root README](../README.md). This file explains how the application is organized and the concepts to know before changing it.

## Structure

```text
frontend/
├── app/
│   ├── app.vue                 root: layout and page
│   ├── error.vue               error page (404, 500), in the site layout
│   ├── assets/css/tokens.css   Tailwind and daisyUI setup: theme, breakpoints, shared classes
│   ├── components/             auto-imported components
│   │   ├── App*.vue            shared pieces: header, footer, cards, field, lightbox, filters...
│   │   ├── Home*.vue           sections of the home page
│   │   ├── Gallery*.vue        gallery controls
│   │   └── Admin*.vue          back-office pieces
│   ├── composables/            useApi, useApiResources, useSession, usePublicNavigation, useAdminNavigation
│   ├── layouts/                default (public site) and admin (back office)
│   ├── middleware/             admin.global.ts, the back-office route guard
│   ├── pages/                  one file per route (file-based routing)
│   ├── plugins/api.ts          $api, the $fetch instance of the API
│   ├── types/api.ts            types of the API resources (JSON-LD)
│   └── utils/focus.ts          focus helpers for dialogs and menus
├── public/                     static files (robots.txt, favicon)
└── nuxt.config.ts              route rules, runtime configuration, head, fonts
```

## Routes

| Route | Page | Rendering |
|---|---|---|
| `/` | home | server |
| `/gallery` | every published photo; `?category=<slug>` filters, `?view=grid` switches to grid mode | server |
| `/gallery/<slug>` | permanent redirect (301) to `/albums/<slug>`, kept for old links | server |
| `/albums` | published albums; `?category=<slug>` filters | server |
| `/albums/<slug>` | one album and its photos; unknown slug answers 404 | server |
| `/contact` | contact page (the form comes with issue #41) | server |
| `/admin/login` | back-office login; `?redirect=` returns to the requested page, `?reason=expired` or `?reason=denied` explains why the visitor is here | browser |
| `/admin` | dashboard | browser |
| `/admin/photos` | photo list: thumbnails, filters `?title=`, `?category=<slug>`, `?visible=true\|false`, `?page=`; publish or hide, delete after confirmation | browser |
| `/admin/photos/new` | photo upload: file checked in the browser, preview, metadata | browser |
| `/admin/photos/<id>` | photo edition: title, alternative text, description, category, visibility | browser |
| `/admin/albums`, `/admin/categories`, `/admin/messages` | management screens, being built | browser |

## Key concepts

### Server rendering for the site, browser rendering for the back office

Public pages fetch their data during server rendering: the HTML sent to the visitor already contains the photos, which helps indexing and the first display. `nuxt.config.ts` turns server rendering off for `/admin` and `/admin/**` and adds a `X-Robots-Tag: noindex` header: the back office needs no indexing, and the Nuxt server never handles a token.

### Calling the API

- `plugins/api.ts` provides `$api`, a `$fetch` instance with the API base URL and the `Accept: application/ld+json` header. During server rendering it uses `NUXT_API_BASE_SERVER` (the nginx container, inside the Docker network); in the browser it uses `NUXT_PUBLIC_API_BASE`.
- `composables/useApi.ts` wraps `useFetch` around `$api` (`useApiFetch`), and exposes `mediaUrl()`, which turns a `contentUrl` into an absolute image URL, and `apiErrorMessage()`, which extracts a readable message from an API error.
- `composables/useApiResources.ts` has one composable per resource: `usePhotos`, `usePhoto`, `useAlbums`, `useAlbum`, `useCategories`. Parameters are passed as getters, so the request runs again when the route changes.
- Collections are typed as `JsonLdCollection<T>` (`member`, `totalItems`), as returned by API Platform.

### State in the URL

The gallery and the albums keep their filter and display mode in the query string (`/gallery?category=spectacle&view=grid`), not in component state. Every view can be shared, indexed and reached with the back and forward buttons. The filter links (`AppCategoryFilters`) and the view toggle (`GalleryViewToggle`) are plain links that change the query string.

### Back-office session

`composables/useSession.ts` holds the session, shared by the whole back office:

- the **access token** lives only in memory (`useState`), never in `localStorage`, so a script injected in the page cannot read it from storage;
- the **refresh token** stays in an HttpOnly cookie that only the API reads;
- `restore()` asks the API for a new access token from the cookie when the page loads, then loads the account (`/api/me`);
- `request()` sends the access token, and on a 401 refreshes it once and retries. If the refresh fails, the session has expired: the visitor goes to `/admin/login?reason=expired` with a `redirect` back to the current page;
- `login()` and `logout()` call `/api/login` and `/api/token/invalidate`; `isAdmin` tells whether the account has `ROLE_ADMIN`.

`middleware/admin.global.ts` guards every `/admin` route: without a session, it sends the visitor to the login page; with a session that is not an administrator, it closes it and shows `?reason=denied`. The guard is a convenience: the API checks the token and the role on every operation anyway.

### Design system

`assets/css/tokens.css` is the single source of the visual identity:

- a daisyUI theme, `llstudio`, with the colors of the Figma mockups (contrast checked against WCAG AA);
- the breakpoints of the mockups as Tailwind variants: `tablet:` (600 px) and `desktop:` (900 px);
- the three typefaces: Cormorant Garamond (`font-display`, headings), Space Mono (`font-mono`, interface), Archivo (`font-sans`, text);
- a few shared classes, such as `eyebrow` (the small uppercase line above a heading) and `skip-link`.

Components combine Tailwind utilities and daisyUI classes. Each one also carries a readable BEM class (`tile__caption`, `lightbox__photo`, `site-header`) that the tests use as a stable selector.

### Accessibility

- a skip link to `#main-content` on every page, and page changes announced to screen readers by `NuxtRouteAnnouncer`;
- dialogs (lightbox, mobile menu) keep the focus inside (`utils/focus.ts`), close with Escape and give the focus back to the element that opened them;
- every image has an alternative text from the API; form errors are linked to their field and announced;
- `lang="fr"` on the document, since the visible text is French.

## Commands

The development server runs in the `frontend` container, started by `docker compose -f docker/docker-compose.yml up -d` from the repository root, at http://localhost:3000 with hot reload. Other commands run in the same container:

```bash
docker compose -f docker/docker-compose.yml exec frontend pnpm <script>
```

| Script | Purpose |
|---|---|
| `pnpm dev` | development server (already started by the container) |
| `pnpm build` | production build in `.output/` |
| `pnpm preview` | serve the production build locally |
| `pnpm generate` | static generation (not used: the site needs server rendering) |
| `pnpm lint` | ESLint (`eslint.config.mjs`): the recommended Nuxt rules and the formatting (4 spaces, single quotes, no semicolons) |
| `pnpm lint:fix` | fixes what ESLint can fix |
| `pnpm typecheck` | type check with vue-tsc of the four TypeScript projects that Nuxt generates (app, server, shared, node) |

`pnpm lint` and `pnpm typecheck` read `.nuxt`, written by `nuxt prepare`, which `pnpm install` runs. The CI job "Front-end (build)" runs both before the production build. TypeScript is held at 6.0: TypeScript 7 no longer ships the JavaScript API that vue-tsc builds on.

`node_modules` lives in a named Docker volume. To add a dependency, run in the container `pnpm add --store-dir=/pnpm/store <package>`, so that pnpm does not create a store inside the repository.

Outside Docker, with Node.js 24 and pnpm: copy `.env.example` to `.env`, then `pnpm install` and `pnpm dev`. The API must be reachable at the URLs of `.env`.

The tests (`pnpm test` with Vitest) live on the `tests` branch; see the [root README](../README.md#tests).

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `NUXT_PUBLIC_API_BASE` | `http://localhost:8000` | API origin as seen from the visitor's browser; it appears in the served HTML |
| `NUXT_API_BASE_SERVER` | `http://nginx` under Docker | API origin as seen from the Nuxt server during server rendering |

Under Docker, both come from `docker/.env`. Outside Docker, from `frontend/.env` (see `.env.example`).

## Conventions

- TypeScript everywhere, `<script setup lang="ts">` in components; props and emits are declared with types and documented on those types.
- `pnpm lint` and `pnpm typecheck` pass with zero errors; `pnpm lint:fix` before committing fixes the formatting.
- English for code, comments and JSDoc; French for every text a visitor or the administrator reads (labels, titles, `aria-label`, `alt`, page titles, messages).
- JSDoc on every composable, exported function, plugin, middleware and component, explaining why rather than what.
- Components are auto-imported and named by area: `App*` shared, `Home*` home page, `Gallery*` gallery, `Admin*` back office.
- Public URLs are in English (`/gallery`, `/admin/login`), as are query parameters and their values.
