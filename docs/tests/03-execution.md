# Running the tests

How to run the three suites, what to prepare, the known pitfalls, how to check traceability, and the results of each campaign. The cases themselves are described in [02-test-plan.md](02-test-plan.md), the rules they verify in [01-business-rules.md](01-business-rules.md).

## One-time setup

The Docker stack must be running. From the repository root:

```bash
sh backend/tests/prepare-environment.sh
```

This script creates the `llstudio_test` database with the `root` account, and copies the JWT passphrase into `backend/.env.test.local`. Run it again whenever the database volume is recreated.

For the end-to-end tests, install the `e2e/` project once on the host machine:

```bash
cd e2e && pnpm install
```

## Running the suites

| Suite | Command, from the repository root | Duration |
|---|---|---|
| PHPUnit, unit and functional | `docker compose -f docker/docker-compose.yml exec php vendor/bin/phpunit` | about 45 s |
| PHPUnit with coverage | `docker compose -f docker/docker-compose.yml exec php php -d pcov.enabled=1 vendor/bin/phpunit --coverage-text` | about 50 s |
| Vitest | `docker compose -f docker/docker-compose.yml exec frontend pnpm test` | about 3 s |
| Cypress, headless | `cd e2e && pnpm test` | about 20 s |
| Cypress, interactive | `cd e2e && pnpm open` | |
| Traceability check | `node docs/tests/check-traceability.mjs` | under 1 s |

**Warning: `pnpm test` in `e2e/` reloads the fixtures, which erases the development database** (decision D2 of the plan), and resets the counters of the login rate limiter. The interactive mode does neither.

## Traceability check

`docs/tests/check-traceability.mjs` checks the links between the rules, the plan and the tests. It needs Node 20 or later, has no dependencies and does not need the Docker stack. From the repository root:

```bash
node docs/tests/check-traceability.mjs
```

What it reads:

- **the rules** of [01-business-rules.md](01-business-rules.md): every `RG-` id in the ID column (or first column) of a table, or at the start of a heading, like RG-DRT-01 for the permission matrix. Rules in the "Points pending decision" section, the `RG-Q-*` ids, are pending; all the others are established;
- **the cases** of [02-test-plan.md](02-test-plan.md): every row whose ID column holds a `CT-` id, in a table that has a **Rules** column, and the `RG-` ids of that column. The other tables of the plan (order of work, report template) only mention cases and are ignored;
- **the tests**: `backend/tests/**/*.php`, `frontend/tests/**/*.ts` and `e2e/cypress/**/*.ts`, searched for `CT-<level>-<number>` ids. A range in a title, such as `CT-FB-80 to 83`, counts for each case it contains. An id that only appears in a comment does not count as a test, but it is still checked against the plan. File names play no part: only the ids written inside the files count.

It prints a summary (rules, established rules, cases, case ids found in the tests), then the list of each kind of problem, and exits with code 1 if:

- a case of the plan has no test;
- a test carries a case id that is absent from the plan;
- an established rule is verified by no case;
- a case refers to no rule, or to a rule that does not exist;
- a rule or a case id is defined twice.

Output on 15 December 2026, after the tests of the upload fields (#95):

```text
Traceability check

Rules:             169 (157 established, 12 pending decision)
Cases:             191 (2 linked to a pending decision: CT-FB-63, CT-FB-91)
Ids in the tests:  191 distinct case ids in 65 files

OK: every case has a test, every test id is in the plan, every established rule is verified by a case.
```

The campaigns of 16 October report 127 established rules. The script counted 129 before the campaign of 14 December: RG-ADM-12 was added afterwards (#67), and RG-DRT-01, the permission matrix, is defined by a heading rather than by a table row, so the count made at the time left it out.

## Known pitfalls

Each of these situations was met while writing the tests.

| Situation | Explanation | What to do |
|---|---|---|
| PHPUnit refuses to start: `Tests aborted: the resolved environment is "dev"` | Safety net in `tests/bootstrap.php`: outside the test environment, the tests would wipe the development database. It happened once. | Run PHPUnit with its configuration, never with `--no-configuration`. |
| A change in `config/packages/test/` seems to be ignored | The compiled test container has not been rebuilt. | Delete `backend/var/cache/test`, then run again. |
| Adding a dependency to the front end | `node_modules` is a named volume, and pnpm would create a store inside the repository. | In the container: `pnpm add -D --store-dir=/pnpm/store <package>`. |
| pnpm 11 refuses to run Cypress | pnpm blocks install scripts that have not been approved. | The approval of Cypress is versioned in `e2e/pnpm-workspace.yaml`, nothing to do. |
| One PHPUnit test marked as incomplete | This is intended: it verifies the established part of a rule and flags the part pending decision. | See RG-Q-05 below. RG-Q-01 was decided in #88. |
| `pnpm test` answers `vitest: not found` in the front-end container | `node_modules` is a volume shared by all branches: when the front-end container is recreated while `main` is checked out, its install removes the test dependencies. | On the `tests` branch, in the container: `pnpm install --frozen-lockfile --store-dir=/pnpm/store`. |
| After the 16 October synchronization, Vitest fails on every file from the second run onward (`Failed to resolve import ./diagnostics/core.js`) | Vitest 5.0.5, pulled in when the lock file was regenerated, caches transforms in which a path becomes invalid on the next run. | Test tools pinned to exact versions (Vitest 5.0.3, happy-dom 20.14.5, @nuxt/test-utils 4.3.3, @vue/test-utils 2.5.1), which also prevents a regeneration from silently upgrading them. |
| Vitest fails the same way after a production build run in the container | The build writes into caches that the test environment reuses. | In the container: `rm -rf node_modules/.cache/vite node_modules/.vitest-cache node_modules/.vite-temp`. |
| Failed login attempts pile up during the end-to-end tests | `/api/login` locks an identifier after 5 failures in 15 minutes. CT-E2E-16 causes one on purpose at each run. | Nothing to do: the successful login that follows resets the counter. |
| An end-to-end spec leaves data behind that breaks the specs after it | The specs run one after the other, in alphabetical order, on the same database. | A spec that creates, changes or deletes data calls `cy.task('resetData')` in its `after()` hook, which reloads the fixtures and resets the rate limiters. |
| A component test that chooses a file fails with `The "obj" argument must be an instance of Blob` | The `URL.createObjectURL` of Node only takes its own `Blob`, not the `File` of happy-dom. | Stub `URL.createObjectURL` and `URL.revokeObjectURL` in the test, as `AdminPhotos.test.ts` does. |
| `findByRole('status')` finds several elements in a real browser | The route announcer of Nuxt (`NuxtRouteAnnouncer`) is a status region too, outside `<main>`. Component tests do not mount it. | Look for the status of the page inside the main landmark: `cy.findByRole('main').findByRole('status')`. |
| `cy.logInAsAdmin` never sees the login form | `cy.adminToken` calls `/api/login` with `cy.request`, which keeps the refresh cookie in the browser: the page then opens the session silently. | `cy.logInAsAdmin` clears the cookies first. |
| In a component test, the route has not changed yet after a click or a `navigateTo` of the page | A navigation goes through the asynchronous route guard: one `flushPromises()` is not enough, and a click on a `NuxtLink` does not navigate in happy-dom. | Wait for the route with `vi.waitFor()`, or check the `href` of the link, then call `await navigateTo()` in the test. |

## Synchronization of 15 December 2026, after #95

Synchronization with `main` after pull request #103: the text fields of a photo upload are kept exactly as sent, `visible` alone is converted, and a field sent as a list is refused with a 400.

- **What broke**: nothing. CT-CF-62 compared the fields with `toContain`, so as to accept the JSON encoding used as a workaround; it now checks the exact values. The upload helper of the functional tests sends booleans as `true` or `false`, as the back office does, and no longer encodes anything in JSON.
- **Additions**: RG-PHO-17, checked by CT-FB-44 to CT-FB-46. Without the fix, 8 of these 9 tests fail: 7 on the texts, 1 on the lists, which gave a 500. CT-E2E-20 already checks in a real browser that a photo titled « 2024 » keeps its title.

| Level | Tests | Result |
|---|---|---|
| PHP, unit and functional | 256 | green, 1 pending decision (RG-Q-05) |
| Front-end unit and component | 190 | all green |
| End to end | 26 | all green, in the CI |
| **Total** | **472** | **all 191 cases of the plan are covered** |

## Results of the 14 December 2026 campaign, back office content management (#98)

Branch `tests`, after its synchronization with `main` at commit `3549d1d` (pull request #87), then at `fde6186` for the fix of #100 (pull request #102). The campaign covers the features delivered on `main` in December: photo upload and management (#90, #92), albums and categories (#93), the contact page and its rate limit (#91), the inbox and its unread counter (#94, #97). The refusal to delete a category in use was already covered by CT-FB-63.

### Additions

| Batch | Rules | Cases |
|---|---|---|
| Rate limit of the contact form | RG-MSG-06 | CT-FB-75 |
| Photo screens | RG-BPH-01 to RG-BPH-07 | CT-UF-18, CT-CF-60 to CT-CF-66, CT-E2E-20 |
| Album and category screens, shared dialogs | RG-BAL-01 to RG-BAL-07, RG-ADM-13 | CT-UF-19, CT-UF-20, CT-CF-70 to CT-CF-76, CT-E2E-21 |
| Contact page | RG-CTC-01 to RG-CTC-04 | CT-UF-21, CT-CF-80 to CT-CF-83, CT-E2E-22 |
| Inbox and unread counter | RG-BMS-01 to RG-BMS-07 | CT-UF-22, CT-CF-90 to CT-CF-94, CT-E2E-22, CT-E2E-23 |

That is 27 new rules and 33 new cases. Two points pending decision are answered: RG-Q-10, decided by #91 (rate limit and trap field), and in part RG-Q-06 (the back office suggests the slugs, the API still requires them).

- **Levels**: the client checks are unit tests; the screens are component tests against a mocked session, where every request and every focus move can be observed; the end-to-end journeys go through the real API, to check what only it can tell (a title « 2024 » stored as a string, a hidden photo answering 404 to visitors, the 409 of a category in use, the photos kept after an album is deleted, the counter after a real marking).
- **Rate limit**: the test environment lifts the `contact_message` limit, since the other tests send many messages from one address. CT-FB-75 puts the configured policy back in the container of that test only, read from `config/packages/rate_limiter.yaml`, so that a change of the limit shows in the test.
- **Data of the end-to-end tests**: the new journeys create, change and delete content. Their specs reload the fixtures when they end (`resetData` task), and the counts they depend on (unread messages, photos) are read from the API.
- **Defect revealed** (#100): in a real browser, « Masquer » or « Publier » on a row of `/admin/photos` loses the keyboard focus, against RG-BPH-05 and the specification of #92. The button is disabled during the request, and Chromium takes the focus away from a disabled element; happy-dom does not, which is why CT-CF-65 passes. The test was not loosened: the fix went through `main` (#101: the button is no longer disabled, a second click during the request is ignored), then reached `tests` through #102. The campaign was then run again on top of it.
- **Multipart decoder** (#95): a title such as « 2024 » only reaches the API intact because the form encodes its fields. CT-E2E-20 checks the stored title, not the encoding, so it stays valid when #95 is fixed.

| Level | Tests | Result |
|---|---|---|
| PHP, unit and functional | 247 | green, 1 pending decision (RG-Q-05) |
| Front-end unit and component | 190 | all green |
| End to end | 26 | all green, in the CI of pull request #99 |
| **Total** | **463** | **all 188 cases of the plan are covered** |

PHPUnit and Vitest were run three times in a row, with the same result each time. Cypress ran in the CI only: it reloads the fixtures of the development database, and the development stack ran on other ports during the campaign.

### Mutation testing

Nine defects were introduced temporarily into the application code, never committed, then removed:

| Defect introduced | Detected by |
|---|---|
| A file of exactly 8,000,000 bytes is refused | CT-UF-18 |
| The trap field no longer stops the sending | CT-CF-83 |
| Opening an unread message no longer marks it as read | CT-CF-91 (3 tests) |
| The address of the reply link is no longer encoded | CT-CF-93 |
| Taking the cover photo out of an album keeps it as the cover | CT-CF-75 |
| Hiding a photo sends the whole photo instead of `visible` alone | CT-CF-65 (2 tests) |
| The slug of an edited category follows its name | CT-CF-71 |
| The unread counter counts the items of the page instead of `totalItems` | CT-UF-22 (3 tests) |
| The rate limit is counted for all senders together instead of per address | CT-FB-75 |

## Synchronization of 14 December 2026, after #76 to #97

Synchronization with `main` at commit `3549d1d`, through pull request #87 (opened on 12 December, then brought up to date). Merges without conflict. `main` brought the CI and the production stack (#76), the English codebase (#78), the security updates and the back-end audit (#77, #80), the quality tooling (#85), the photo MCP server (#82, #84), generated demo images (#86), then the back office content management: photo upload and photo management (#90, #92), albums and categories (#93), the refusal to delete a category in use (#89), the public contact page (#91) and the inbox (#94, #97).

- **What broke**: CT-E2E-19 looked for the link named exactly "Messages" in the mobile menu. Since #94 the link also carries the unread badge, so its accessible name is "Messages 2 non lus" with the fixtures. The behavior is right; the test now matches a name that starts with "Messages". The other tests rely on roles, labels and hook classes, which the pages kept.
- **Decision applied**: RG-Q-01 was decided in #88 (409 with a French message). CT-FB-63 now checks the code and the message, and is no longer incomplete; RG-CAT-04 and the plan say so.
- **Not covered yet**: the new back office screens (photos, albums, categories, inbox), the contact form and the rate limit of `POST /api/contact_messages` have no tests on this branch. The business rules and the cases to cover are listed in the description of each pull request (#90 to #94); writing them is the next campaign. RG-Q-02 (file of a hidden photo reachable by its direct URL) is tracked as a known limit.
- **Runs**: PHPUnit and Vitest locally, Cypress in the CI of #87 (locally, the development stack runs on other ports this time and the end-to-end campaign would have reset the data being reviewed).

| Level | Tests | Result |
|---|---|---|
| PHP, unit and functional | 246 | green, 1 pending decision (RG-Q-05) |
| Front-end unit and component | 113 | all green |
| End to end | 19 | all green in the CI of #87, after the fix of CT-E2E-19 |

## Synchronization of 16 October 2026, after #33

Synchronization with `main` at commit `2e571c3`: fixes from the accessibility audit (#33, pull request #73). Merge without conflict.

- **What changed in the application**: primary buttons in deep gold, bright gold kept for text over photos, stronger overlays on the hero banners and tiles, more visible field borders, a pause button on the category marquee, a few text sizes increased.
- **What broke**: nothing. The tests rely on roles, accessible names and hook classes (`.marquee`, `.tile__category`, `field--error`, which had French names at the time), which did not change, and never on colors. The new pause button of the marquee is not part of any tested keyboard journey.
- **Three consecutive runs**, each one identical to the table below.

| Level | Tests | Result |
|---|---|---|
| PHP, unit and functional | 246 | green, including 2 pending decision |
| Front-end unit and component | 113 | all green |
| End-to-end | 19 | all green |
| **Total** | **378** | **all 155 cases of the plan are covered** |

## Synchronization of 16 October 2026, after #68 and #71

Synchronization with `main` at commits `5d313d2` (public site migrated to daisyUI, #68) then `74aa78d` (fix #71). Merges without conflict.

- **What broke**: 5 Vitest tests out of 113, all on details of the previous implementation of the lightbox and of the mobile menu. The lightbox became a native `<dialog>`, without an explicit `role` attribute or a lock through `body.style.overflow`, and is no longer teleported; the mobile menu relies on the daisyUI `drawer`. The assertions were rewritten without being loosened: CT-CF-20 now checks that the whole site becomes inert, CT-CF-01 and CT-CF-05 that the dialog is really open as a modal.
- **Defect revealed**: CT-CF-01 uncovered a regression from #68. A lightbox mounted already open never called `showModal()` and stayed invisible. Fixed on `main` through issue #71, without touching the test.
- **Scrolling**: it is now locked by the daisyUI stylesheet, which the Vitest environment does not apply. CT-E2E-03 and CT-E2E-08 check it in a real browser. A mutation that removes the `modal` class from the lightbox is detected by CT-E2E-08.
- **Flaky test fixed**: during the three runs, CT-FB-42 failed once out of 246, unrelated to daisyUI. The hidden photo of the test received a title drawn by Faker, which could sort before « Aurore boréale » (a fixture title) and break the sort by title. The title is now fixed, and the test checks the complete sort order. Diagnosis confirmed by replaying the faulty seed (`FOUNDRY_FAKER_SEED=831281`): the old test fails, the new one passes.

| Level | Tests | Result |
|---|---|---|
| PHP, unit and functional | 246 | green, including 2 pending decision |
| Front-end unit and component | 113 | all green |
| End-to-end | 19 | all green |
| **Total** | **378** | **all 155 cases of the plan are covered** |

## Synchronization of 16 October 2026, after #67

Synchronization with `main` at commit `951fc79`: Tailwind CSS and daisyUI foundation, back office migrated (#67).

- **Lock file**: in conflict, as foreseen by the plan. The `main` version was taken, the test dependencies reinstalled in the container, then the test tools pinned (see the pitfalls).
- **What broke**: 4 Vitest tests out of 110, because two blocks of the public site were renamed so that they no longer carry the name of a daisyUI component: `.hero` became `.ouverture` (today `.hero-banner`, CT-CF-34), and `.menu__*` became `.menu-mobile__*` (today `.mobile-menu__*`, CT-CF-20). Selectors updated, assertions unchanged. The layout, login and field tests passed without changes thanks to the hook classes that were kept.
- **Additions**: CT-CF-56 and CT-E2E-19 for the mobile navigation panel of the back office (RG-ADM-12), which replaces the horizontally scrolling bar.
- **Mutations**: focus given before daisyUI has made the panel visible is only detected by CT-E2E-19, which justifies this test in a real browser; content that is never made inert is detected by CT-CF-56.
- **Login rate limiter**: on the third consecutive run, the journeys that sign in failed with a 429. The campaigns of the day, mutations included, had exceeded the attempt threshold from the same address: this is RG-AUTH-06 doing its job. Tests must not depend on what ran before them: the Cypress configuration now clears the rate limiter cache before each campaign, as the PHP tests do before each test. Since then, nine consecutive runs have been green. One isolated failure, just after this fix, could not be diagnosed because its output was not kept, and it has not happened again.

| Level | Tests | Result |
|---|---|---|
| PHP, unit and functional | 246 | green, including 2 pending decision |
| Front-end unit and component | 113 | all green |
| End-to-end | 19 | all green |
| **Total** | **378** | **all 155 cases of the plan are covered** |

## Results of the 16 October 2026 campaign

Branch `tests`, after synchronization with `main` at commit `c484590`, which delivers iteration 7: administrator creation command (#47), admin layout (#26), cookie-based session with `/api/me` and logout (#62), login screen and route guard (#25).

| Level | Tests | Result |
|---|---|---|
| PHP unit | 34 | all green |
| API functional | 212 | green, including 2 pending decision |
| Front-end unit and component | 110 | all green |
| End-to-end | 18 | all green |
| **Total** | **374** | **all 153 cases of the plan are covered** |

The scripted traceability check confirmed that every case of the plan has its test, that no test carries an id absent from the plan, and that the 127 established rules are verified by at least one case. That script was not committed at the time; its committed successor is `docs/tests/check-traceability.mjs`, described above. Each suite was run three times in a row with the same result.

### What the synchronization broke

Before any addition, the synchronization alone made **two tests out of 305** fail: CT-FB-11 and CT-FB-16 read the refresh token from the body of `/api/login`. This is not an application defect but **a deliberate contract change** decided on 16 October (#62): the token moves into an `HttpOnly` cookie. In line with the rule of the plan, the rule was revised first (RG-AUTH-01, RG-AUTH-03, new RG-AUTH-11), then the two tests were rewritten to check the cookie. They were not loosened: CT-FB-16 still checks single use, now through the cookie.

The 59 existing Vitest tests and the 15 existing Cypress journeys passed without changes.

### Additions

| Batch | Cases |
|---|---|
| API session: cookie, logout, `/api/me`, CORS, documentation | CT-UB-15, CT-FB-26 to CT-FB-29, CT-FB-92, one more row in the CT-FB-21 matrix |
| `app:create-admin` command (named `app:creer-admin` at the time) | CT-FB-85 to CT-FB-87 |
| Front-end session: return after login, in-memory token, replayed 401, single refresh, logout | CT-UF-09 to CT-UF-15 |
| Back office navigation and route guard | CT-UF-16, CT-UF-17 |
| Form field, login screen, layout | CT-CF-50 to CT-CF-55 |
| Back office journeys | CT-E2E-16 to CT-E2E-18 |

### PHP code coverage

The three classes added by the iteration, `CreateAdminCommand`, `CurrentUserProvider` and `LogoutOpenApiFactory` (the first and the last had French names at the time), are 100% covered. Coverage of `src/` without the fixtures and the kernel goes from 86.8% to **88.5%**; coverage of the whole of `src/`, fixtures included, from 58.1% to 61.8%.

### Mutation testing

Four defects were introduced temporarily into the application code, never committed, then removed:

| Defect introduced | Detected by |
|---|---|
| The refresh token cookie is no longer `HttpOnly` | CT-FB-26 |
| Each expired request starts its own refresh | CT-UF-13 |
| The return parameter accepts any path | CT-UF-09, CT-UF-17, CT-CF-53 (8 tests) |
| The route guard no longer checks the `ROLE_ADMIN` role | CT-UF-17 |

## Results of the 8 October 2026 campaign

Branch `tests`, after synchronization with `main` at commit `4e21828`.

| Level | Tests | Result |
|---|---|---|
| PHP unit | 32 | all green |
| API functional | 199 | green, including 2 pending decision |
| Front-end unit and component | 59 | all green |
| End-to-end | 15 | all green |
| **Total** | **305** | **all 126 cases of the plan are covered** |

Each suite was run three times in a row with the same result, as the plan requires to close a phase. The PHP suite was also run with the two Faker seeds that made it fail before the fix.

### PHP code coverage

| Scope | Lines covered |
|---|---|
| `src/Security/`, `src/Doctrine/`, `src/EventListener/`, `src/State/` | 100% |
| `src/Serializer/` | 96% |
| `src/Entity/` | 77% |
| `src/` without the development fixtures and the kernel | 86.8% |
| The whole of `src/` | 58.1% |

The last figure is pulled down by `AppFixtures.php`, 175 statements that the tests never run, by design: each test builds its own data.

### Mutation testing

To make sure that the tests really detect a regression, five defects were introduced temporarily into the application code, never committed, then removed. The error page defect was tried against both suites:

| Defect introduced | Detected by |
|---|---|
| The gallery no longer starts again from the first batch when the filter changes | CT-CF-31 |
| The error page shows the technical message of Nuxt | CT-CF-41, CT-E2E-13 |
| The lightbox no longer returns focus | CT-CF-05 |
| The lightbox navigation no longer wraps around | CT-CF-02 |
| `robots.txt` no longer excludes `/admin` | CT-E2E-15 |

### What the tests revealed

| Finding | Follow-up |
|---|---|
| Deleting a category that is still in use returns a **500** (RG-Q-01) | Decided in #88 and fixed on `main` (PR #89): 409 with a French message. CT-FB-63 is complete since 14 December 2026. |
| `Accept: application/json` returns **406**, contrary to what the API documentation announces (RG-Q-05) | Pending decision. |
| `Photo.php` imported the VichUploader attributes from a deprecated namespace | Fixed on `main`, issue #59. |
| The PHP tests booted the kernel in the development environment | Fixed in `phpunit.dist.xml`, safety net added. |
| Duplicate category names made the PHP suite fail intermittently | Faker generator shared across the test environment. |
