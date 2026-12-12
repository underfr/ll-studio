# Back-end audit, December 2026

Audit of the back end (Symfony 8.1 and API Platform 4.3), done for issue #48 on
12 December 2026, on the branch `fix/security-updates-and-back-end-audit`. It
covers the dependency advisories (with the front-end lockfile, which ships in the
same release), static analysis, the test suites and their coverage, and a few
manual security checks on the local API.

How to run it again, in the `php` container: `composer back-end-audit`
(advisories, then PHPStan). In the `frontend` container: `pnpm audit`.

## 1. Dependency advisories

Rule for this update: patch releases only. Symfony stays on 8.1 and Nuxt on 4.5,
so that nothing changes in behaviour a few days before the oral.

| Audit | Before (`main`) | After |
| --- | --- | --- |
| `composer audit` | **58** advisories in 21 packages (14 high, 33 medium, 11 low) | **0** |
| `pnpm audit` (advisory and package pairs) | **140** (6 critical, 64 high) | **38** (0 critical, 21 high) |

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

What is left after the update:

- **Nuxt:** 11 pairs (8 advisories, none high), all fixed only in Nuxt 4.6. See F1.
- **tar, minimatch, css-what** (21 high, 3 moderate): build tools under `nitropack`
  (file tracing, archiving) and `cssnano`. They run at build time and are not in
  the server that is deployed. Accepted.
- **doctrine/common** is abandoned: it comes with API Platform. Reported, accepted.

## 2. Static analysis (PHPStan)

PHPStan 2.4 with the Symfony and Doctrine extensions, on `src/`
(`backend/phpstan.dist.neon`). **Level 6**, the minimum set by #48, passes: the 4
errors the current code raises at that level are frozen in
`backend/phpstan-baseline.neon`, so that any new code is held to level 6.

| Level | Errors | New errors at this level |
| --- | --- | --- |
| 0 to 3 | 2 | `Album::$category` and `Photo::$category` are nullable in PHP, the column is not (a `NotNull` constraint guards it) |
| 4 to 6 | 4 | `instanceof` always true in `PhotoUploadProcessor` and `UserPasswordHasherProcessor` |
| 7 to 8 | 6 | `User::getUserIdentifier()` may return an empty string; the `MultipartDecoder` callback expects a string but can receive an array (F3) |
| 9 to 10 | 8 | `CreerAdminCommand` passes `mixed` console input to the password hasher |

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
  field gets 500 (F3).

## 4. Findings, by severity

| # | Severity | Finding | Follow-up |
| --- | --- | --- | --- |
| F1 | Medium | Advisories fixed only in Nuxt 4.6. The ones that touch this site: the message and data of an unhandled server-rendering error reach the browser, and the `/admin` route rules (client-only rendering, `X-Robots-Tag`) are skipped for a case variant such as `/ADMIN` (no data exposed: the server never holds a token). | Issue to create: upgrade to Nuxt 4.6 after the oral, with the full test pass |
| F2 | Medium | The in-range update broke the production build: Vite 8.4 brings Rolldown 1.4, while Nuxt 4.5.2 needs Rolldown 1.2. | Fixed: Vite `~8.3.8` and Rolldown `~1.2.19` pinned as dev dependencies; remove the pins with F1 |
| F3 | Low | `MultipartDecoder` answers 500 (`TypeError`) when a form field is sent as an array (`title[]=...`). Only an admin can reach it, and production shows no detail, but it should be a 400. | Issue to create: reject non-text fields with a 400, add a functional test |
| F4 | Low | 4 PHPStan errors frozen in the baseline at level 6, 8 at level 9 (section 2). | Issue to create: fix them, empty the baseline, then aim for level 8. If a file in the baseline is renamed, regenerate the baseline |
| F5 | Low | Tests that depend on library details: Symfony 8.1.14 matches cookies by path and rewords French validation messages; vue-router 5.7 restores the scroll position from `sessionStorage`; one Cypress helper waited for Vue to mount, not for Nuxt hydration to end (a race that also happens before the update). | Patch for the `tests` branch (7 files) handed over; vue-router kept on 5.2.0 until the end-to-end test is adapted |
