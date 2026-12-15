# Back-end audit, December 2026

Audit of the back end (Symfony 8.1 and API Platform 4.3), done for issue #48 on
12 December 2026, on the branch `fix/security-updates-and-back-end-audit`, then
completed by `fix/48-pnpm-audit-tar` (pnpm overrides) and
`chore/48-code-quality-tooling` (coding standard, empty PHPStan baseline, no CDN
download in the build). It covers the dependency advisories (with the front-end
lockfile, which ships in the same release), static analysis and coding standard,
the test suites and their coverage, and a few manual security checks on the local
API.

How to run it again, in the `php` container: `composer back-end-audit`
(advisories, coding standard, then PHPStan). In the `frontend` container:
`pnpm audit`. The CI job "Dependency audit" runs both audits and fails on a high
or critical advisory; the job "Back-end (lint)" runs PHP CS Fixer and PHPStan.

## 1. Dependency advisories

Rule for this update: patch releases only. Symfony stays on 8.1 and Nuxt on 4.5,
so that nothing changes in behaviour a few days before the oral.

| Audit | Before (`main`) | After the update | After the overrides |
| --- | --- | --- | --- |
| `composer audit` | **58** advisories in 21 packages (14 high, 33 medium, 11 low) | **0** | **0** |
| `pnpm audit` (advisory and package pairs) | **140** (6 critical, 64 high) | **38** (0 critical, 21 high) | **11** (0 high: 8 moderate, 3 low) |

| Package | Before | After |
| --- | --- | --- |
| Symfony components | 8.1.1 | 8.1.14 (latest 8.1 patch of each component) |
| API Platform | 4.3.17 | 4.3.23 |
| Twig | 3.28.0 | 3.31.1 |
| lcobucci/jwt | 5.6.0 | 5.6.2 |
| Doctrine ORM | 3.6.7 | 3.6.9 |
| Nuxt | 4.5.0 | 4.5.2 |
| Vue | 3.5.40 | 3.5.47 |
| Vite | 8.1.5 | 8.3.8 (pinned, see F2) |
| vue-router | 5.2.0 | 5.2.0 (kept, see F5) |
| tar (override) | 7.5.24 | 8.1.7 |
| minimatch under readdir-glob (override) | 10.2.6 | 11.0.12 |
| css-what (override) | 7.0.0 | 8.1.0 |

**Overrides.** Three build tools stayed on a vulnerable release because their
parent asks for the previous major version, so `frontend/pnpm-workspace.yaml`
forces the patched one:

- `tar` (21 high, 1 moderate): nuxt > nitropack > @vercel/nft > @mapbox/node-pre-gyp.
- `minimatch` (2 moderate): nitropack > archiver > readdir-glob.
- `css-what` (3 moderate): cssnano > postcss-svgo > svgo, css-select.

Checks: the frozen install and `nuxt build` pass; the client stylesheet is the
same byte for byte (svgo optimises 9 SVG images in it), and the JavaScript chunks
differ only by name, as between any two builds; readdir-glob lists the same files
as `find`; the production image builds, its server answers 200, and none of the
three packages is in it (the Nitro output carries 15 traced packages, none of them).

What is left:

- **Nuxt:** 11 pairs (8 advisories, none high), all fixed only in Nuxt 4.6. See F1.
- **doctrine/common** is abandoned: it comes with API Platform. Reported, accepted.

## 2. Static analysis and coding standard

PHPStan 2.4 with the Symfony and Doctrine extensions, on `src/`
(`backend/phpstan.dist.neon`). **Level 6**, the minimum set by #48, passes with
**no baseline**. The first pass found 4 errors at that level, now fixed:

- `instanceof` always true in `PhotoUploadProcessor` and
  `UserPasswordHasherProcessor`: the processor generics already state the class
  of `$data`, so the test is gone.
- `Album::$category` and `Photo::$category` are nullable in PHP while the column
  is not. This is on purpose: a request without a category must reach the
  `NotNull` constraint (422 with a French message), not fail on a type error.
  phpstan-doctrine is told so (`allowNullablePropertyForRequiredField`).

| Level | Errors | What is reported |
| --- | --- | --- |
| 0 to 6 | 0 | |
| 7 to 8 | 2 | `User::getUserIdentifier()` may return an empty string; the `MultipartDecoder` callback expects a string but can receive an array (F3, fixed since) |
| 9 to 10 | 4 | `CreateAdminCommand` passes `mixed` console input to the password hasher |

PHP CS Fixer 3.95 checks the coding standard of the whole back end
(`backend/.php-cs-fixer.dist.php`): the Symfony rule set, plus
`declare(strict_types=1)` in every file. The code already followed it: the first
pass changed 9 files, without changing behaviour (strict types in the 4 files that
lacked them, sorted imports, single quotes, one global class import).

## 3. Tests and coverage

The suites ran on this branch merged locally with `origin/tests` (merge not
pushed), against a fresh database loaded with the fixtures.

| Suite | Result |
| --- | --- |
| PHPUnit 13.2 | 246 tests, 494 assertions, all green (2 marked incomplete on purpose) |
| Vitest | 113 / 113 |
| Cypress | 19 / 19, in 8 specs |

These results need 7 test files adapted to the new library versions (F5).

Line coverage of `src/` (PHPUnit with pcov):

| Folder | Lines covered |
| --- | --- |
| Command, Doctrine, EventListener, OpenApi, Security, State | 100 % |
| Factory | 98.4 % (60 / 61) |
| Serializer | 95.8 % (23 / 24) |
| Entity | 76.9 % (133 / 173): `Category` 40 %, `User` 64 % |
| Repository | 50 % (5 / 10): `UserRepository::upgradePassword()` |
| DataFixtures, Kernel | 0 % (demo data, framework boot) |
| **All of `src/`** | **61.8 %** (361 / 584), **88.5 %** without fixtures and kernel |

Manual checks on the local API:

- A refresh token works once: replaying a used token gives 401.
- Photo upload: an anonymous request gets 401; an admin request with an array
  field got 500 (F3), and gets 400 since #95.

## 4. Findings, by severity

| # | Severity | Finding | Follow-up |
| --- | --- | --- | --- |
| F1 | Medium | Advisories fixed only in Nuxt 4.6. The ones that touch this site: the message and data of an unhandled server-rendering error reach the browser, and the `/admin` route rules (client-only rendering, `X-Robots-Tag`) are skipped for a case variant such as `/ADMIN` (no data exposed: the server never holds a token). | Issue to create: upgrade to Nuxt 4.6 after the oral, with the full test pass, then drop the pins and overrides it makes useless |
| F2 | Medium | The in-range update broke the production build: Vite 8.4 brings Rolldown 1.4, while Nuxt 4.5.2 needs Rolldown 1.2. | Fixed: Vite `~8.3.8` and Rolldown `~1.2.19` pinned as dev dependencies; remove the pins with F1 |
| F3 | Low | `MultipartDecoder` answers 500 (`TypeError`) when a form field is sent as an array (`title[]=...`). Only an admin can reach it, and production shows no detail, but it should be a 400. | Fixed (#95): a field sent as an array gets a 400 that names it. The text fields are also kept exactly as sent, where a title such as `2024` used to become a number and be refused |
| F4 | Low | 4 PHPStan errors frozen in a baseline at level 6, 8 at level 9 (section 2). | Fixed: the baseline is empty and removed. 2 errors remain at level 7 and 8, 4 at level 9: fix them, then raise the level to 8 |
| F5 | Low | Tests that depend on library details: Symfony 8.1.14 matches cookies by path and rewords French validation messages; vue-router 5.7 restores the scroll position from `sessionStorage`; one Cypress helper waited for Vue to mount, not for Nuxt hydration to end (a race that also happens before the update). | Patch for the `tests` branch (7 files) handed over; vue-router kept on 5.2.0 until the end-to-end test is adapted |
| F6 | Low | Every `composer install` (CI jobs, production image) downloaded `@hotwired/turbo` and `@hotwired/stimulus` from cdn.jsdelivr.net through the `importmap:install` auto-script, so an outage of the CDN failed the build. The API uses neither: it renders no page, and Swagger UI ships its assets through `assets:install`. | Fixed: AssetMapper, Turbo and Stimulus removed with their recipes; `/api/docs` still answers 200 with all its assets, in dev and prod |
