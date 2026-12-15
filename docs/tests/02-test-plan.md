# LL Studio test plan

This plan describes how to verify the rules of [01-business-rules.md](01-business-rules.md): with which tools, in which environment, on which data, and which test cases to write. Each case points to the rules it verifies, which makes it possible to check that no rule is forgotten.

It covers issues #31 (API tests) and #32 (front-end tests), and provides the outline of the test data set (*jeu d'essai*) required by #51.

## 1. Scope

**Included**: the Symfony API as it exists today, the Nuxt public site (home page, gallery, albums, album page, lightbox, navigation, error pages, contact page) and the back office: since iteration 7, its access (login screen, session, route guard, admin layout, administrator creation command), and since December 2026, its management screens: photos (#29, #27), albums and categories (#28), inbox (#42).

**Excluded**, because they do not exist yet: album order and highlighting (#30), the legal notice (#43). The accessibility (#33) and performance (#35) audits are separate workstreams.

## 2. Organization of the `tests` branch

- The `tests` branch was created on 8 October 2026 from `main` (`35c0e0f`) and pushed to GitHub.
- **It is never merged into `main`** and is never the subject of a pull request.
- It is updated after each change on `main`, by merging:

  ```bash
  git checkout tests
  git fetch origin
  git merge origin/main
  ```

  Merge rather than rebase: the branch is published, and a rebase would rewrite its history at every synchronization, which would require a force push.

- **The branch only adds tests and test configuration. It never changes application code.** If a test reveals a defect or a testability need, the fix goes through an issue and a branch off `main`, then reaches `tests` at the next synchronization. This is what keeps merges free of conflicts.
- Test configuration lives in dedicated files whenever possible (`config/packages/test/`, `.env.test`, standalone `e2e/` project), so as not to touch the files that `main` changes.
- Two shared files are unavoidable: `frontend/package.json` and `frontend/pnpm-lock.yaml`, which receive the Vitest dependencies. On a conflict in a lock file, take the `main` version, then reinstall the test dependencies in the container to regenerate it. A lock file is never merged by hand.
- One commit per coherent batch, with an English message (the earliest commits of the branch are in French).

**Point of attention.** Since these tests never reach `main`, they only protect `main` if they are run after each synchronization. The CI planned in issue #37 must therefore target the `tests` branch, and the certification file must point to it, since `main` will contain no trace of these tests.

## 3. Test levels and tools

| Level | What it verifies | Tools | Where it runs |
|---|---|---|---|
| Back-end unit | an isolated class: voter, filter, listener, processor, entity | PHPUnit (`TestCase`, or `KernelTestCase` when a Symfony service is needed) | `php` container |
| API functional | an HTTP request handled by the full Symfony kernel, database included | PHPUnit, API Platform's `ApiTestCase`, Foundry | `php` container and `llstudio_test` database |
| Front-end unit | functions and composables | Vitest | `frontend` container |
| Front-end component | a mounted component or page, its rendering and its interactions, with a mocked API | Vitest, `@nuxt/test-utils`, `@vue/test-utils`, `happy-dom` | `frontend` container |
| End-to-end | a visitor's journey in a real browser, on the full application | Cypress, `@testing-library/cypress` | host machine, see 4.3 |

Visibility rules (RG-VIS) are tested **at the functional level only**. The visibility filter is only enabled during an HTTP request: a test that queried Doctrine directly would see hidden content and give a false sense of security.

## 4. Execution environment

Examining the current environment revealed several obstacles, handled by phase 0 (section 9).

### 4.1 Back end

| Finding | Consequence | Planned measure |
|---|---|---|
| Doctrine already suffixes the database name with `_test` in the test environment. | The tests use `llstudio_test`. | Nothing to change. |
| The official MySQL image only grants the application user rights on `llstudio`. | It cannot create `llstudio_test`. | The database is created and the rights are granted by the `root` account, once, through a documented command. |
| In the test environment, Symfony does not load `.env.local`. Yet this is where the entrypoint writes `JWT_PASSPHRASE`. | No login would work in the tests. | A setup script writes a non-versioned `.env.test.local` containing the passphrase. |
| The login rate limiter keeps its state in a cache. | A test that causes failures would lock out the following ones. | In the test environment, an in-memory cache adapter, reset every time the kernel boots (`config/packages/test/`). |
| VichUploader writes to `public/uploads/photos`. | Upload tests would pollute the development images. | In the test environment, the destination is under `var/`, emptied after each upload test. |
| Foundry is installed, with its `ResetDatabase` and `Factories` traits. | Tests are isolated without any extra dependency. | Each test builds its own data. The development fixtures are not used by the PHP tests. |
| `phpunit.dist.xml` fails the suite on the slightest deprecation. | The first run may reveal existing deprecations. | This setting is kept; any deprecation found becomes an issue on `main`. |
| The PHP image has neither `pcov` nor `xdebug`. | No code coverage measurement. | Decision to be made, section 11. |

Reference images for the upload tests, stored in `backend/tests/fixtures/images/`: a 1800 × 1200 JPEG, a PNG, a WebP, a GIF, a PDF, a 799 × 600 image, an 800 × 599 one, one of exactly 800 × 600, an 8001 × 800 one, and a text file renamed to `.jpg`. The file over 8 MB is generated on the fly and is not versioned.

### 4.2 Front end, Vitest

- Development dependencies added: `vitest`, `@nuxt/test-utils`, `@vue/test-utils`, `happy-dom`. They are installed **inside the container**, since `node_modules` is a named volume.
- Configuration in a dedicated `frontend/vitest.config.ts` file, in the `nuxt` environment. `nuxt.config.ts` is not modified.
- No network calls: the API composables are replaced by test doubles (`mockNuxtImport`), or the `$api` instance is mocked to observe the URLs called.
- Non-exported functions, such as building the query string, are verified through the public composables that use them, so as not to modify application code.

### 4.3 End-to-end, Cypress

| Finding | Consequence |
|---|---|
| The `frontend` container image is based on Alpine. | Cypress does not run in it. |
| In a dedicated Cypress container, the browser would call the API on `localhost:8000`, which would point to the container itself. | The images and the calls made by the browser would fail. |
| The host machine has Node 24 and pnpm. | Cypress can run there, against `http://localhost:3000`, with the current configuration. |

**Recommendation**: a standalone `e2e/` project at the repository root, with its own `package.json`, run on the host machine against the running Docker stack. It does not depend on the front end and therefore never conflicts with `frontend/package.json`. Running it in a container (`cypress/included`, dedicated stack) will be handled with the CI of issue #37.

Writing rules specific to Cypress:

- Elements are selected by role, accessible name and text with Testing Library, never by CSS class or `data-cy` attribute. Adding `data-cy` attributes would modify application code, and selecting by role also checks that the interface is accessible.
- No fixed waits (`cy.wait(1000)`). Tests wait for an intercepted request or for an element.
- Expectations that depend on the data are computed from the API whenever possible, rather than hard-coded.

## 5. Test data

**PHP tests**: each test builds its data with the Foundry factories (`PhotoFactory::new()->hidden()`, `UserFactory::new()->admin()`, etc.) on a reset database. No test depends on another.

**Vitest tests**: data built inside the test, in the JSON-LD format of the API.

**Cypress tests**: the reference fixture set, reloaded before each campaign by `doctrine:fixtures:load`. The back office journeys (CT-E2E-20 to CT-E2E-23) create, change and delete content: their specs reload the set again when they end (`resetData` task of `e2e/cypress.config.ts`), so that the specs after them find it intact, and they read the counts they depend on from the API. This set contains (category names are fixture content, in French):

| Item | Content |
|---|---|
| Categories | 7: Animaux, Astronomie, Divers, Paysage, Portrait, Spectacle, Voiture |
| Photos | 12, of which 2 are hidden, so **10 published**: Spectacle 5 published out of 6, Voiture 3, Animaux 2, Astronomie 0 out of 1 |
| Hidden photo no. 8 | the only Astronomie photo, in no album |
| Hidden photo no. 9 | Spectacle, in the Puy du Fou 2024 album |
| Album Puy du Fou 2024 | Spectacle, 7 photos of which 1 is hidden, so **6 visible** |
| Album Nogaro 2024 | Voiture, 3 photos |
| Contact messages | 4, of which 2 are unread |
| Account | `admin@ll-studio.test`, administrator |

## 6. Writing conventions

- **Identifiers**: `CT-<level>-<number>` (CT is the French abbreviation for test case). Levels: `UB` back-end unit, `FB` API functional, `UF` front-end unit, `CF` front-end component, `E2E` end-to-end.
- **Traceability**: each test carries its case id in its title, for example `CT-FB-03 · an anonymous visitor does not see the hidden photo of an album`. In PHP through the `#[TestDox]` attribute, in Vitest and Cypress in `describe` and `it`. A test that covers several consecutive cases names the range, for example `CT-FB-80 to 83`. The `docs/tests/check-traceability.mjs` script checks these links (see [03-execution.md](03-execution.md)).
- **One test, one behavior.** The title describes the expected behavior, in English.
- **Tree**:

  ```text
  backend/tests/
    Unit/            Entity, Security, Doctrine, EventListener, State
    Functional/Api/  Visibility, Authentication, Permissions, Photo, Album,
                     Category, ContactMessage, Account, CrossCutting
    Functional/Command/  CreateAdminCommand
    fixtures/images/
  frontend/tests/
    unit/
    components/
  e2e/
    cypress/e2e/
  ```

- Priorities: **P0** security, visibility and authentication; **P1** functional rules; **P2** convenience.

## 7. Test cases

### 7.1 Back-end unit (CT-UB)

| ID | Rules | Scenario | Expected result | Priority |
|---|---|---|---|---|
| CT-UB-01 | RG-DRT-05 | `getRoles()` on an account without a role, with `ROLE_ADMIN`, then with `ROLE_USER` already present | always contains `ROLE_USER`, never twice | P1 |
| CT-UB-02 | RG-DRT-05 | `isAdmin()` with and without `ROLE_ADMIN` | true only with it | P1 |
| CT-UB-03 | RG-USR-04 | `getFullName()` with a first and a last name, then with one of them empty | first name and last name separated by a single space, with no stray space | P2 |
| CT-UB-04 | RG-DRT-05 | `Role::values()` and `label()` | both roles, French labels | P2 |
| CT-UB-05 | RG-DRT-01 | `ContentVoter`, edit and delete attributes, on a photo then an album: anonymous, admin, owner, other account, content without an author | denied, granted, granted, denied, denied | P0 |
| CT-UB-06 | RG-DRT-01 | `ContentVoter` with an unknown attribute, then a subject that is neither a photo nor an album | abstains | P1 |
| CT-UB-07 | RG-VIS-01, RG-VIS-03 | `VisibleContentFilter`: unrelated entity, photo without the owner parameter, photo with it | empty string; condition on `visible`; condition `visible` OR `owner_id` equal to the identifier | P0 |
| CT-UB-08 | RG-VIS-02, RG-VIS-03 | `VisibleContentFilterListener`: admin, account, anonymous, sub-request | filter disabled; enabled with the owner; enabled without; no action | P0 |
| CT-UB-09 | RG-AUTH-06 | `LoginFailureListener` with a 15-minute lockout | 429, `code` field set to 429 in the body, `Retry-After: 900` | P0 |
| CT-UB-10 | RG-AUTH-06 | `LoginFailureListener` with another exception, then a lockout without a duration | response unchanged; 429 without `Retry-After` | P1 |
| CT-UB-11 | RG-USR-02, RG-USR-03, RG-AUTH-09 | `UserPasswordHasherProcessor` with then without `plainPassword` | password hashed and `plainPassword` erased; password unchanged | P0 |
| CT-UB-12 | RG-DRT-06 | `PhotoUploadProcessor` with a signed-in account | author equal to the signed-in account | P0 |
| CT-UB-13 | RG-PHO-14 | `Photo::setImageFile()` with a file | modification date set | P2 |
| CT-UB-14 | RG-ALB-02, RG-CAT-02 | slug pattern on `puy-du-fou-2024`, `nogaro`, `2024`, `Puy`, `a b`, `-a`, `a-`, `a--b`, `été` | only the first three values are accepted | P1 |
| CT-UB-15 | RG-AUTH-13 | `CurrentUserProvider` with a signed-in account, without an account, then with a user that is not a `User` entity | the account; refusal in the other two cases, never `null` | P0 |

### 7.2 API functional (CT-FB)

**Visibility, P0**

| ID | Rules | Scenario | Expected result |
|---|---|---|---|
| CT-FB-01 | RG-VIS-01 | Anonymous, `GET` of a hidden photo | 404 |
| CT-FB-02 | RG-VIS-01 | Anonymous, `GET /api/photos` with 2 published photos and 1 hidden | 2 items, `totalItems` 2 |
| CT-FB-03 | RG-VIS-01, RG-VIS-04 | Anonymous, `GET` of an album with 2 published photos and 1 hidden | `photos` does not contain the hidden one, `photoCount` 2 |
| CT-FB-04 | RG-VIS-05 | Anonymous, `GET /api/albums`, album whose cover is hidden | `coverPhoto` null |
| CT-FB-05 | RG-VIS-04 | Anonymous, `GET /api/categories`, category whose only photo is hidden | `photoCount` 0 |
| CT-FB-06 | RG-VIS-01, RG-VIS-06 | Anonymous, hidden album: `GET` of the album, then `GET /api/photos?albums.slug=` | 404, then `totalItems` 0 |
| CT-FB-07 | RG-VIS-01 | Anonymous, `GET /api/photos?visible=false` | no items |
| CT-FB-08 | RG-VIS-02 | Admin replays CT-FB-01 to CT-FB-06 | everything is visible, full counters |
| CT-FB-09 | RG-VIS-03 | Account that owns a hidden photo, then another account | the first one sees it, with a 200 and in its album; the second one gets a 404 |
| CT-FB-10 | RG-VIS-07 | `GET /api/photos` | the `Vary` header contains `Authorization` |

**Authentication, P0**

| ID | Rules | Scenario | Expected result |
|---|---|---|---|
| CT-FB-11 | RG-AUTH-01 | Valid login | 200, `token` in the body, `refresh_token` cookie set |
| CT-FB-12 | RG-AUTH-05, RG-AUTH-08 | Wrong password, then unknown address | two identical 401 responses, « Identifiants invalides. » |
| CT-FB-13 | RG-AUTH-06 | Six failures on the same identifier | five 401 responses then a 429, `Retry-After: 900`, message in French |
| CT-FB-14 | RG-AUTH-06 | After the lockout, correct password | still 429 |
| CT-FB-15 | RG-AUTH-07 | After account A is locked, account B signs in | 200 |
| CT-FB-16 | RG-AUTH-03 | Refresh with the cookie only, without a body, then reuse of the old refresh token | 200, new access token and renewed cookie; then 401 |
| CT-FB-17 | RG-AUTH-04 | Six successive logins of the same account | at most 5 active refresh tokens; what happens to the oldest one is to be observed |
| CT-FB-18 | RG-AUTH-02 | Expired access token | 401 |
| CT-FB-19 | RG-AUTH-10 | Token whose signature has been tampered with | 401 |
| CT-FB-20 | RG-AUTH-09 | `GET`, `POST` and `PATCH` on `/api/users` | no response contains `password` or `plainPassword` |
| CT-FB-26 | RG-AUTH-11 | Valid login, inspection of the response | no `refresh_token` in the body; cookie `HttpOnly`, `SameSite=Strict`, path `/api/token`, without `Secure` in test |
| CT-FB-27 | RG-AUTH-12 | Logout with the cookie, then refresh with the old token; logout without the cookie; `GET` on the logout route | 200 and cookie cleared, then 401; 400; 405 |
| CT-FB-28 | RG-AUTH-13 | `GET /api/me` as an admin, as an account, then without a token | 200 with the IRI `/api/users/<id>` and the roles; 200 under its own IRI, without `roles`; 401 |
| CT-FB-29 | RG-AUTH-14 | CORS preflight request from `http://localhost:3000`, then from a foreign origin | origin echoed back and `Access-Control-Allow-Credentials: true`; no `Access-Control-Allow-Origin` |

**Permissions, P0**

| ID | Rules | Scenario | Expected result |
|---|---|---|---|
| CT-FB-21 | RG-DRT-01, RG-DRT-02 | Full matrix played through a data provider: each resource, each operation, each profile (28 operations, `/api/me` included) | the status set by the matrix: 200, 201, 204, 401 or 403 |
| CT-FB-22 | RG-DRT-03 | Other account, `PATCH` then `DELETE` of a hidden photo it does not own | 404, not 403 |
| CT-FB-23 | RG-DRT-04 | Non-admin account: `PATCH` of its profile with `roles: ["ROLE_ADMIN"]`, then `GET` of its profile | role unchanged; `roles` field absent from the response |
| CT-FB-24 | RG-DRT-05 | Admin creates an account with an unknown role, then with a duplicated role | 422 in both cases |
| CT-FB-25 | RG-DRT-06 | Admin uploads a photo while specifying another author | the stored author is the admin |

**Photos, P1**

| ID | Rules | Scenario | Expected result |
|---|---|---|---|
| CT-FB-30 | RG-PHO-04, RG-PHO-10, RG-PHO-12 | Upload of a 1800 × 1200 JPEG | 201, `contentUrl` under `/uploads/photos/`, file present on disk, photo published |
| CT-FB-31 | RG-PHO-05 | Upload of a PNG, then of a WebP | 201 |
| CT-FB-32 | RG-PHO-05 | Upload of a GIF, then of a PDF | 422, message about the format |
| CT-FB-33 | RG-PHO-06 | Upload of a file over 8 MB | 422, message about the file size |
| CT-FB-34 | RG-PHO-07 | Upload at 799 × 600, 800 × 599, 8001 × 800 | 422, message about the offending dimension |
| CT-FB-35 | RG-PHO-07 | Upload at exactly 800 × 600 | 201, the limits are inclusive |
| CT-FB-36 | RG-PHO-08 | Text file renamed to `.jpg` | 422 |
| CT-FB-37 | RG-PHO-01, RG-PHO-02, RG-PHO-03, RG-PHO-04 | No file; no title; 121-character title; no alternative text; no category | 422 with the expected message for each field |
| CT-FB-38 | RG-PHO-09 | The same file uploaded twice | two different `filePath` values, two files on disk |
| CT-FB-39 | RG-PHO-11 | `DELETE` of a photo attached to an album | 204, file deleted from disk, album kept without this photo |
| CT-FB-40 | RG-PHO-14, RG-COL-03 | `PATCH` of the title; `PATCH` of `createdAt`; `PATCH` sent as `application/json` | 200 and modification date changed; creation date unchanged; 415 |
| CT-FB-41 | RG-PHO-13, RG-COL-01 | 70 photos: no parameter; `itemsPerPage=60`; `itemsPerPage=100`; `pagination=false` | 24 items, newest first; 60; 60; 24 |
| CT-FB-42 | RG-PHO-16 | Each filter and each sort, one by one | only the expected items, in the expected order |
| CT-FB-43 | RG-PHO-15 | Collection, then item | `updatedAt`, `owner` and `albums` present in the item view only |
| CT-FB-44 | RG-PHO-17 | Upload with `2024`, `1.50`, `true`, `null`, `[]`, `{}`, then `"quoted"` as title, alternative text and description | 201, the three texts stored exactly as sent |
| CT-FB-45 | RG-PHO-17 | Upload with `visible` at `true`, then `false`; then `maybe`, empty and `1` | 201 with the boolean sent; 400, nothing stored |
| CT-FB-46 | RG-PHO-17 | Upload with `title`, `visible`, then `category` sent as a list | 400 with a message that names the field, nothing stored |

**Albums, P1**

| ID | Rules | Scenario | Expected result |
|---|---|---|---|
| CT-FB-50 | RG-ALB-01, RG-ALB-02, RG-ALB-03 | Valid creation; invalid slug; duplicate slug; no category; 121-character title | 201; then 422 with the expected message |
| CT-FB-51 | RG-ALB-05 | `PATCH` with a new list of photos | composition replaced, not extended |
| CT-FB-52 | RG-ALB-06 | `DELETE` of an album | 204, its photos still exist |
| CT-FB-53 | RG-ALB-04 | A photo attached to two albums | present in both |
| CT-FB-54 | RG-ALB-07 | Collection, then item | `photos` absent from the collection, present in the item view |
| CT-FB-55 | RG-ALB-08 | 15 albums | 12 per page, newest first |
| CT-FB-56 | RG-ALB-09, RG-ALB-10 | Album without a cover; then deletion of the cover photo of another album | 201 without a cover; album kept, `coverPhoto` null |
| CT-FB-57 | RG-ALB-11 | Each filter and each sort | only the expected items, in the expected order |

**Categories, P1**

| ID | Rules | Scenario | Expected result |
|---|---|---|---|
| CT-FB-60 | RG-CAT-01, RG-CAT-02 | Valid creation; duplicate name; duplicate slug; invalid slug | 201; then 422 with the expected message |
| CT-FB-61 | RG-CAT-03 | 30 categories | all returned at once, sorted by name |
| CT-FB-62 | RG-CAT-04 | `DELETE` of a category with nothing attached | 204 |
| CT-FB-63 | RG-CAT-04, RG-Q-01 | `DELETE` of a category in use | 409 with the French message in `detail`; the category is still there |

**Contact messages, P1**

| ID | Rules | Scenario | Expected result |
|---|---|---|---|
| CT-FB-70 | RG-MSG-01, RG-MSG-03 | Anonymous visitor sends a valid message | 201, `read` false |
| CT-FB-71 | RG-MSG-03 | Anonymous visitor sends a message with `read: true` | message stored as unread |
| CT-FB-72 | RG-MSG-02, RG-AUTH-08 | Each field empty or out of bounds, including a 9-character and a 5001-character message and an invalid address; then 10-character and 5000-character messages | 422 with the expected French message; then 201 at the limits |
| CT-FB-73 | RG-MSG-04 | Admin sends a `PATCH` with `read: true` and a modified subject | `read` true, subject unchanged |
| CT-FB-74 | RG-MSG-05 | 30 messages: `?read=false`, then no filter | unread ones only; 25 per page, newest first |
| CT-FB-75 | RG-MSG-06 | Limit of the other environments put back for the test: one invalid message, five valid messages, a sixth one, then one from another address | 422, then five 201 (the invalid one did not count); 429 with `Retry-After` of about an hour and the French `detail`; 201; six messages stored |

**Accounts, P1**

| ID | Rules | Scenario | Expected result |
|---|---|---|---|
| CT-FB-80 | RG-USR-01 | Creation with an existing address, then with an invalid address | 422, dedicated message for the duplicate |
| CT-FB-81 | RG-USR-02 | Creation without a password, then with 7 characters | 422 |
| CT-FB-82 | RG-USR-02, RG-USR-03 | `PATCH` with a new password, then login with the old one and the new one; `PATCH` without a password | old one refused, new one accepted; password unchanged |
| CT-FB-83 | RG-USR-04, RG-USR-05 | Creation without a first name; list of accounts | 422; list sorted by last name, correct `fullName` |
| CT-FB-84 | RG-USR-06 | Deletion of an account that authored photos and albums | photos and albums kept, without an author |
| CT-FB-85 | RG-USR-07 | `app:create-admin` with its three arguments and a confirmed password, then without arguments, answering the prompts; login of the created account | success; `ROLE_ADMIN` account, hashed password; login accepted and `GET /api/users` returns 200 |
| CT-FB-86 | RG-USR-07, RG-USR-01, RG-USR-04 | The command with an address already taken, then with an invalid address and an empty last name | exit code 2, dedicated message for the duplicate; exit code 2, two errors; no account created |
| CT-FB-87 | RG-USR-07, RG-USR-02 | The command with a different confirmation, with a 5-character password, then in non-interactive mode | exit code 2 in all three cases, with a suitable message; no account created |

**Cross-cutting**

| ID | Rules | Scenario | Expected result |
|---|---|---|---|
| CT-FB-90 | RG-COL-02 | Paginated collection spanning several pages | `member`, `totalItems` and `view.next` present |
| CT-FB-91 | RG-Q-05 | Request with `Accept: application/json` | **pending decision** |
| CT-FB-92 | RG-COL-04 | Reading the OpenAPI documentation | login, refresh without a body, logout (200 and 400 responses) and `/api/me` described |

### 7.3 Front-end unit (CT-UF)

| ID | Rules | Scenario | Expected result | Priority |
|---|---|---|---|---|
| CT-UF-01 | RG-ERR-05 | `apiErrorMessage` with two violations | both messages, separated by a space | P1 |
| CT-UF-02 | RG-ERR-05 | With `detail` only, `description` only, `title` only, then all three | the first one present, in this order of priority | P1 |
| CT-UF-03 | RG-ERR-05 | With `null`, `undefined`, a string, an object without `data`, an empty list of violations | « Le service est momentanément indisponible. » | P1 |
| CT-UF-04 | RG-TUI-03 | `mediaUrl` with `null`, `undefined`, `''`, `/uploads/a.jpg`, `uploads/a.jpg` | `''`, `''`, `''`, origin + path, origin + `/` + path | P1 |
| CT-UF-05 | RG-NAV-02 | `isActive` on `/`, `/gallery`, `/albums`, `/albums/puy-du-fou-2024`, `/albumsx` | « Accueil » (home) only on `/`; « Albums » on `/albums` and its subpage; no entry on `/albumsx` | P1 |
| CT-UF-06 | RG-NAV-01 | List of links | four entries, in the expected order and with the expected labels | P2 |
| CT-UF-07 | RG-GAL-02 | `usePhotos` with empty, `undefined`, `false`, `0` and accented parameters; URL observed on the mocked `$api` | empty and `undefined` values omitted; `false` and `0` kept; values encoded | P1 |
| CT-UF-08 | RG-SER-05 | `useAlbum` with a collection holding one album, then an empty one | `album` is that album; then `null` | P1 |
| CT-UF-09 | RG-ADM-03 | `returnPath` with back office paths, then with a missing value, a number, `//third-party.example`, an absolute address, `/gallery`, `/administrator` and the login page | path kept; `/admin` in every other case | P0 |
| CT-UF-10 | RG-ADM-06, RG-AUTH-01 | `login`, mocked `$api` | `POST /api/login` with cookies, then `/api/me` with the token; account loaded; nothing in `localStorage`, `sessionStorage` or `document.cookie` | P0 |
| CT-UF-11 | RG-ADM-07 | `request` rejected with a 401, then refresh accepted; request rejected with a 422 | replayed once with the new token; error passed on without a refresh | P0 |
| CT-UF-12 | RG-ADM-07 | `request` rejected with a 401, refresh rejected | session forgotten, back to the login page with `reason=expired` and the page that was left | P0 |
| CT-UF-13 | RG-ADM-08 | Three simultaneous requests without a token | a single refresh, the three requests carry the token obtained | P0 |
| CT-UF-14 | RG-ADM-06 | `restore` with a valid cookie, twice; without a session, twice; with an unreachable API | session reopened, then no new call; a single refresh; `false` without any error thrown | P1 |
| CT-UF-15 | RG-ADM-09 | `logout` with a failing API | `POST /api/token/invalidate` with cookies; session forgotten despite the failure | P1 |
| CT-UF-16 | RG-ADM-10 | `useAdminNavigation`: list of links; `isActive` on `/admin`, `/admin/`, `/admin/photos`, `/admin/photos/12`, `/admin/photosx`, `/gallery` | five sections in order; dashboard alone on `/admin`, Photos on its page and its subpage, none elsewhere | P2 |
| CT-UF-17 | RG-ADM-01, RG-ADM-02, RG-ADM-05 | Back office route guard, mocked session: public page; `/admin/photos` without a session, as an admin, as a plain account; login page without, then with a session | nothing; redirect with the requested page, access granted, session closed and `reason=denied`; page opened, then redirect according to RG-ADM-03 | P0 |
| CT-UF-18 | RG-BPH-01 | `photoFileError` with each format, 8,000,000 and 8,000,001 bytes, an undecodable file, 799 × 600, 800 × 599, 800 × 600, 8000 × 8000, 8001 × 8000, 8000 × 8001; `formatWeight` with 45,678 and 1,234,567 bytes | JPEG, PNG and WebP accepted, the others refused; the limits included; the message names the limit and the actual value; « 46 Ko », « 1,2 Mo » | P1 |
| CT-UF-19 | RG-BAL-01 | `slugify` with accents, spaces, punctuation and hyphens at the ends; `slugError` on an empty slug, `-a`, `a-`, `a--b`, `A`, `é`, `a b`, then on valid slugs | `aurores-boreales`, `ete-en-fete`, every suggestion valid; « Indiquez le slug. », then the message of the API | P1 |
| CT-UF-20 | RG-BAL-05 | `allMembers` on a collection of two pages | every item, the `next` link followed | P2 |
| CT-UF-21 | RG-CTC-01 | `validateContactMessage` with empty values, an address without a dot in the domain, 9 and 10 emoji, 5000 emoji and 5001 characters, names, addresses and subjects one character over their limit | the four required messages; address refused; an emoji counts as one character, limits included; « <max> caractères au maximum (actuellement <n>). » | P1 |
| CT-UF-22 | RG-BMS-03 | `useUnreadMessages().refresh()`, mocked session: an answer, a second instance, then a failure | `?read=false&itemsPerPage=1` requested, `totalItems` kept; same count everywhere; last value kept, no error thrown | P1 |

### 7.4 Front-end components and pages (CT-CF)

| ID | Rules | Scenario | Expected result | Priority |
|---|---|---|---|---|
| CT-CF-01 | RG-LBX-01, RG-LBX-06 | Lightbox opened at index 1 on 5 photos | image and alternative text, category, title, description, « 2 / 5 » counter, `role="dialog"`, `aria-modal`, label « Photographie : <titre> » | P1 |
| CT-CF-02 | RG-LBX-02 | Next from the last photo; previous from the first one; same gestures on the keyboard | index 0; index 4; same results | P1 |
| CT-CF-03 | RG-LBX-03 | A single photo | no navigation button | P1 |
| CT-CF-04 | RG-LBX-04 | Escape; click on the backdrop; click on the photo, the caption, an arrow | closed; closed; stays open in all three cases | P1 |
| CT-CF-05 | RG-LBX-05 | Opening from a focused button; Tab on the last button; Shift+Tab on the first one; closing | focus on the close button and dialog open as a modal; focus stays trapped; focus returns to the original button, dialog removed | P1 |
| CT-CF-06 | RG-LBX-07 | Opening at index 0 on 3 photos | the photos at index 2 and 1 are preloaded | P2 |
| CT-CF-07 | RG-LBX-01 | Photo without a category or a description | neither is displayed | P2 |
| CT-CF-10 | RG-TUI-01 | `AppPhotoCard` with and without a caption | « Agrandir : <titre> » button, alternative text, `open` event on click; caption only when `withCaption` is true | P1 |
| CT-CF-11 | RG-TUI-02 | `AppPhotoCard` with `priority`, then without | `eager` loading, then `lazy` | P2 |
| CT-CF-12 | RG-SER-02 | `AppAlbumCard` with 1 then 3 photos, with then without a cover | link to `/albums/<slug>`; « 1 photo », « 3 photos »; image only with a cover | P1 |
| CT-CF-13 | RG-GAL-02, RG-GAL-03 | `AppCategoryFilters` on `/gallery?view=grid&category=voiture` | « Tout » (all) leads to `/gallery?view=grid`; « Spectacle » sets `category=spectacle` and keeps `view`; `aria-current` on the active one | P1 |
| CT-CF-14 | RG-SER-01 | The same component with `base="/albums"` | links to `/albums` | P1 |
| CT-CF-15 | RG-GAL-03 | `GalleryViewToggle` on `/gallery?category=voiture` | « Grille » (grid) sets `view=grid` and keeps `category`; « Mosaïque » (masonry) removes `view` and keeps `category`; `aria-current` on the active one | P1 |
| CT-CF-20 | RG-NAV-03 | `AppMobileMenu`: opening, then closing with Escape, with a click on the overlay, with a click on a link | on opening, focus on the close button, panel with the `mobile-menu` id, site (`#__nuxt`) inert; closed in each case, focus returned, site active again | P1 |
| CT-CF-21 | RG-NAV-01, RG-NAV-05, RG-NAV-06 | `AppHeader` | four links, EN button disabled, « Admin » link, `aria-controls="mobile-menu"` on the burger | P1 |
| CT-CF-22 | RG-NAV-01, RG-NAV-07 | `AppFooter` | navigation links; Instagram block not clickable | P2 |
| CT-CF-30 | RG-GAL-01, RG-GAL-04 | Gallery, mocked API: 30 photos in total, 24 returned | « 30 photographies » and « Charger plus » (load more) button; after a click, 48 requested; button absent once everything is loaded | P1 |
| CT-CF-31 | RG-GAL-02 | Category change after a « Charger plus » | the requested quantity goes back to 24 | P1 |
| CT-CF-32 | RG-GAL-04, RG-GAL-05 | Gallery with 1 photo; click on its tile | « 1 photographie »; lightbox opened on that photo | P2 |
| CT-CF-33 | RG-SER-01 | `/albums` without any album | empty state message and « 0 série » | P1 |
| CT-CF-34 | RG-ACC-01, RG-ACC-02, RG-ACC-03, RG-ACC-04 | Home page with 5 albums and 3 categories; then without any photo, album or category | 4 albums shown, second photo in the about section, « 3 » universes; then banner without an image, album and category sections absent | P1 |
| CT-CF-35 | RG-SER-04, RG-SER-06 | Album without a cover; album without a published photo | banner on the first photo; no-photo message | P1 |
| CT-CF-40 | RG-ERR-02 | `error.vue`, 404 with `data.detail` | « Cette page n'existe pas. » and the message provided | P1 |
| CT-CF-41 | RG-ERR-02 | 404 without `detail`, with a `statusMessage` of `Page not found: /x` | generic message, `/x` absent from the page | P1 |
| CT-CF-42 | RG-ERR-03, RG-ERR-04 | 500 | « Quelque chose s'est mal passé. », fixed message, no link to the gallery | P1 |
| CT-CF-43 | RG-ERR-04 | Click on « Retour à l'accueil », then on « Voir la galerie » | `clearError` called with the expected redirect; `robots` tag set to `noindex` | P1 |
| CT-CF-50 | RG-ADM-11 | `AppField` without, then with an error; typing | linked label, attributes passed on to the input; `aria-invalid` and `aria-describedby` pointing to the message; bound value updated | P1 |
| CT-CF-51 | RG-ADM-04 | Login form submitted empty; field attributes | two messages, focus on the address, no call; `autocomplete` set to `username` and `current-password` | P1 |
| CT-CF-52 | RG-ADM-04 | Login rejected with a 401, then a 429 with and without a message, then a 500 | neutral message, address kept, password cleared and focused; API message or fallback message; unavailability message | P1 |
| CT-CF-53 | RG-ADM-02, RG-ADM-03 | Admin login from `?redirect=/admin/albums`, then from `?redirect=//third-party.example`; login of a plain account | `/admin/albums`, then `/admin`; session closed and refusal message, no navigation | P0 |
| CT-CF-54 | RG-ADM-07 | Login page with `reason=expired` | expiry message in `role="status"`, no alert | P1 |
| CT-CF-55 | RG-ADM-09, RG-ADM-10 | Layout on `/admin/photos/12`; click on « Se déconnecter » (log out) | five sections, only Photos with `aria-current`, no public header, skip link, account name; logout, then `/admin/login` | P1 |
| CT-CF-56 | RG-ADM-12 | Mobile panel: opening with the button; Escape; opening, then click on the section currently displayed | `aria-expanded`, checkbox checked, content inert, focus on « Fermer le menu »; closed, focus returned to the button; closed | P1 |
| CT-CF-60 | RG-BPH-01, RG-BPH-02 | Photo form: empty upload; GIF chosen, then the other fields filled and submitted; image of 640 × 480 | four messages, focus on the file; message at once, linked to the field, no request, focus on the file; message about the width | P1 |
| CT-CF-61 | RG-BPH-02 | Upload refused with a 422 on `title`, then on another property, then with a 500 | message under the title, focused, alert saying nothing was saved; message in the alert, no field flagged; message of the API in the alert | P1 |
| CT-CF-62 | RG-BPH-01, RG-BPH-03 | Upload page: valid file chosen, title « 2024 », category, publication unchecked, submitted | preview with name, dimensions and weight; one `POST /api/photos` in multipart with the file, title, category and visibility, no empty description; confirmation focused, form empty | P1 |
| CT-CF-63 | RG-BPH-02, RG-BPH-07 | Edition page: a hidden photo; title, description emptied and category changed, then saved; alternative text emptied; unknown photo | fields filled, image shown, no file field; JSON merge patch with `description: null`, confirmation focused, page title updated; message under the field, no request; not-found message | P1 |
| CT-CF-64 | RG-BPH-04 | Photo list on `?title=nuit&category=spectacle&visible=false&page=2` with 30 photos; filters changed and submitted | `title`, `category.slug`, `visible`, `page` and `itemsPerPage=24` sent; « Publiée » and « Masquée » badges, alternative texts; « 30 photos pour ces filtres, page 2 sur 2 »; the previous page link keeps the filters; URL with the new filters, without the page | P1 |
| CT-CF-65 | RG-BPH-05 | « Masquer » on a published photo, « Publier » on a hidden one | `PATCH` of `visible` alone in `application/merge-patch+json`; badge and label switched, focus kept on the button, status message for each | P1 |
| CT-CF-66 | RG-BPH-06 | Deletion: « Annuler »; confirmed; confirmed on the only photo of page 2; refused by the API | dialog closed, no `DELETE`; `DELETE`, row gone, message focused; first page shown; dialog still open with the message of the API, row kept | P1 |
| CT-CF-70 | RG-BAL-01, RG-BAL-02 | New category: name typed, then slug typed, then name changed; empty name and malformed slug submitted; duplicates refused by the API; valid creation | slug follows the name, then no longer; two messages, focus on the name, no request; messages under the name and the slug; `POST` in JSON-LD, dialog closed, table sorted by name, creation announced | P1 |
| CT-CF-71 | RG-BAL-01, RG-BAL-02 | Edition of a category: name changed | slug unchanged; JSON merge patch; modification announced | P1 |
| CT-CF-72 | RG-BAL-03 | Deletion of a category in use, then of an unused one | 409 message in the dialog, which stays open, row kept; row gone, announcement focused | P1 |
| CT-CF-73 | RG-ADM-13 | `AdminDialog` opened from a button; Tab on the last button, Shift+Tab on the first; Escape | open as a modal, named by its title; focus kept inside; closed, focus back on the button that opened it | P1 |
| CT-CF-74 | RG-BAL-04 | Album form submitted empty; then a slug refused by the API | three messages, focus on the title, no request; message under the slug, focused | P1 |
| CT-CF-75 | RG-BAL-01, RG-BAL-05, RG-BAL-06 | Album creation with two photos, one hidden, and a cover; edition: title changed, one photo unchecked, one checked; edition: the cover photo unchecked | whole library offered, hidden photo marked; `POST` in JSON-LD with the suggested slug, the selection and the cover; slug unchanged, JSON merge patch with the full selection; cover menu limited to the selection, cover reset and sent as `null` | P1 |
| CT-CF-76 | RG-BAL-07 | Album list with a hidden album; arrival after a save; deletion of an album | « Masqué » badge; announcement focused; dialog saying the photos are kept, then announcement focused | P1 |
| CT-CF-80 | RG-CTC-01 | Contact form submitted empty (name made of spaces); then an address without a dot and a 10-character message too short once trimmed | four messages linked to their fields, focus on « Nom », nothing sent; focus on the address, nothing sent | P1 |
| CT-CF-81 | RG-CTC-02 | Sending refused with a 422 on `email`; then a network failure, a 429 and a 500 in turn | message under the address, focused, input kept; three different messages in the alert, the API message for the 429, input kept | P1 |
| CT-CF-82 | RG-CTC-03 | Valid message with surrounding spaces; then « Écrire un autre message » | trimmed values sent; confirmation in place of the form, focused; empty form, focus on « Nom » | P1 |
| CT-CF-83 | RG-CTC-04 | Trap field; trap field filled before a valid submission | out of the keyboard order, inside an `aria-hidden` block; nothing sent, confirmation shown | P1 |
| CT-CF-90 | RG-BMS-01 | Inbox with two unread messages and one read; `?read=false` with 30 unread messages | newest first, « Non lu, » on the unread ones only; `read=false` sent, « Non lus » marked as current, « Page 1 sur 2 », next page link with `read=false` | P1 |
| CT-CF-91 | RG-BMS-02, RG-BMS-03 | Opening an unread message; « Marquer comme non lu »; opening while the marking fails | `PATCH` of `{ "read": true }` in `application/merge-patch+json`, counter refreshed, sender, address, subject and text shown, focus on its heading; `{ "read": false }`, status message, counter refreshed; message shown all the same | P1 |
| CT-CF-92 | RG-BMS-04 | Deletion cancelled; confirmed with the « Non lus » filter; refused by the API, then the dialog reopened; message already deleted elsewhere | no `DELETE`; `DELETE`, dialog closed, « Message supprimé. », filter kept, counter refreshed; error in the dialog, message kept, error cleared on reopening; treated as deleted | P1 |
| CT-CF-93 | RG-BMS-05, RG-BMS-06 | `?message=99` unknown, then another failure; sender address with `+`, `?` and a second `@`, subject with `&` | the two messages; `mailto:` links with the address encoded except its first `@`, subject « Re: <sujet> » encoded | P1 |
| CT-CF-94 | RG-BMS-03 | Back office layout with 2 unread messages, then none; dashboard with 2, 1 and 0 | « Messages 2 non lus », then « Messages »; « 2 messages non lus », « 1 message non lu », « Aucun message non lu » | P1 |

### 7.5 End-to-end (CT-E2E)

On the reference data set described in section 5, after the fixtures have been reloaded.

| ID | Rules | Journey | Expected result | Priority |
|---|---|---|---|---|
| CT-E2E-01 | RG-ACC-01, RG-ACC-02, RG-ACC-05 | Home page | hero image equal to the most recent photo according to the API; 2 featured albums; « Tout voir », « Voir la galerie », « Me réserver » and « Prendre contact » lead to the expected pages | P1 |
| CT-E2E-02 | RG-NAV-01, RG-NAV-02 | Navigation through the header to the four sections | page reached, matching entry active | P1 |
| CT-E2E-03 | RG-NAV-03 | At 375 px wide: open the menu and go to Albums; reopen it, Escape | lands on `/albums`; page does not scroll while the menu is open, then menu closed, focus on the burger, scrolling restored | P1 |
| CT-E2E-04 | RG-NAV-04 | Tab from the top of the page, then Enter | « Aller au contenu » link visible, then focus on the main content | P2 |
| CT-E2E-05 | RG-GAL-01, RG-GAL-04 | Gallery | 10 tiles, « 10 photographies », no « Charger plus » button | P1 |
| CT-E2E-06 | RG-GAL-02 | Spectacle filter, then « Tout », then the browser's back button | 5 tiles and `?category=spectacle`; 10 tiles; back to 5 | P1 |
| CT-E2E-07 | RG-GAL-03 | Grid mode, then Voiture filter, then reload | `?view=grid&category=voiture`, state kept after the reload | P1 |
| CT-E2E-08 | RG-LBX-01, RG-LBX-02, RG-LBX-04, RG-LBX-05 | Gallery: open the 3rd tile, right arrow, left arrow, Escape; reopen it, click next to the photo | « 3 / 10 » counter and page not scrolling, « 4 / 10 », « 3 / 10 », closed with focus on the tile and scrolling restored; closed | P1 |
| CT-E2E-09 | RG-SER-01 | `/albums`, Voiture filter, Animaux filter | 2 albums; 1; empty state | P1 |
| CT-E2E-10 | RG-SER-02, RG-SER-03, RG-SER-08 | Puy du Fou 2024 card, then « Retour aux albums » | album page, « 6 photos », 6 tiles, tab title; back on `/albums` | P1 |
| CT-E2E-11 | RG-VIS-01 | Visit of every public page | neither of the two hidden photo titles appears | P0 |
| CT-E2E-12 | RG-SER-05, RG-ERR-01, RG-ERR-04 | Album page with an unknown slug (`/albums/missing`), then « Retour à l'accueil » | 404, branded page with « Cette série n'existe pas. »; lands on the home page | P1 |
| CT-E2E-13 | RG-ERR-02 | Unknown address | 404, generic message, address not displayed back | P1 |
| CT-E2E-14 | RG-SER-07 | Request to `/gallery/puy-du-fou-2024` without following the redirect | 301 to `/albums/puy-du-fou-2024` | P1 |
| CT-E2E-15 | RG-IDX-01, RG-IDX-02 | `robots.txt`; tab titles and language | `Disallow: /admin`; titles ending with « · LL Studio », `lang="fr"` | P2 |
| CT-E2E-16 | RG-ADM-01, RG-ADM-04, RG-ADM-06 | `/admin/photos` without a session; wrong password; correct password; reload | login page with the return path; 401 message, password cleared; lands on `/admin/photos` with the account name, no token readable by the page; session kept | P0 |
| CT-E2E-17 | RG-ADM-09, RG-AUTH-12 | Login, « Se déconnecter », then visit of `/admin` | dashboard greets the user; login page; still the login page | P0 |
| CT-E2E-18 | RG-IDX-03 | Response of `/admin/login`; displayed page | `X-Robots-Tag: noindex, nofollow` header; equivalent `robots` tag | P2 |
| CT-E2E-19 | RG-ADM-12 | At 375 px: panel closed; Enter on « Ouvrir le menu »; Escape; Enter, then the Messages link | panel invisible; focus on « Fermer le menu », content inert; focus returned, content active again; lands on `/admin/messages`, panel closed | P1 |
| CT-E2E-20 | RG-BPH-03, RG-BPH-04, RG-BPH-05, RG-BPH-06, RG-BPH-07, RG-VIS-01 | Upload of a photo titled « 2024 »; edition of its description; « Masquer », « Publier »; deletion cancelled with Escape, then confirmed. Filters « Spectacle » and « Masquées », then « Tout afficher » | 201, title stored as the string `2024`, published, confirmation focused; title unchanged, description saved; 404 then 200 for a visitor, focus kept on the button; focus back on « Supprimer », then photo and file answer 404. One photo, URL `?category=spectacle&visible=false`; the count of the API | P1 |
| CT-E2E-21 | RG-BAL-01, RG-BAL-02, RG-BAL-03, RG-BAL-05, RG-BAL-06, RG-BAL-07, RG-ADM-13, RG-CAT-04 | Deletion of Spectacle; creation of a category, then of an album with two photos and a cover; cover photo unchecked; album deleted; category deleted | 409 message in the dialog, Escape gives the focus back; suggested slugs, composition and cover stored; cover reset; photos still answer 200; category gone | P1 |
| CT-E2E-22 | RG-CTC-01, RG-CTC-03, RG-MSG-01, RG-BMS-01, RG-BMS-03 | Empty contact form, then a valid message; inbox | focus on « Nom », four messages; 201, confirmation focused; the counter of the API plus one on the « Messages » link, the new message first and unread | P1 |
| CT-E2E-23 | RG-BMS-02, RG-BMS-03, RG-BMS-04, RG-BMS-07, RG-ADM-13 | Newest unread message opened, put back to unread, opened under « Non lus », deletion cancelled with Escape, then confirmed. At 375 px: message opened, « Retour à la liste » | counter down then up without a reload; focus on « Annuler », then back on « Supprimer »; message gone, filter kept, counter down. List or message, never both | P1 |

## 8. Entry and exit criteria

**To start a campaign**: phase 0 tooling in place, `llstudio_test` database created and migrated, Docker stack running, fixtures reloaded for the end-to-end tests.

**To close a phase**:

- all P0 cases of the phase pass;
- no flaky test: three consecutive runs give the same result;
- every established rule in scope is verified by at least one case (checked by `docs/tests/check-traceability.mjs`);
- the cases linked to a point pending decision are marked as pending, with their `RG-Q` id.

**When a test fails on an established rule**, it is an application defect: an issue is opened and the fix is made on `main`. It is not fixed on `tests`, and the test is not loosened.

## 9. Order of work

| Phase | Content | Cases |
|---|---|---|
| 0 | Tooling: test database, test environment secrets, test configuration, reference images; Vitest; Cypress project. One commit per building block. | none |
| 1 | API security: visibility, authentication, permissions | CT-UB-05 to CT-UB-12, CT-FB-01 to CT-FB-25 |
| 2 | API resources and validation | CT-UB-01 to CT-UB-04, CT-UB-13, CT-UB-14, CT-FB-30 to CT-FB-91 |
| 3 | Front end, functions and components | CT-UF, CT-CF |
| 4 | End-to-end journeys | CT-E2E |
| 5 | Execution report, which becomes the test data set of the certification file (#51) | none |
| 6 | Iteration 7: cookie session, current account, logout, admin command, back office access | CT-UB-15, CT-FB-26 to CT-FB-29, CT-FB-85 to CT-FB-87, CT-FB-92, CT-UF-09 to CT-UF-17, CT-CF-50 to CT-CF-56, CT-E2E-16 to CT-E2E-19 |
| 7 | Back office content management, contact page and inbox (#98) | CT-FB-75, CT-UF-18 to CT-UF-22, CT-CF-60 to CT-CF-66, CT-CF-70 to CT-CF-76, CT-CF-80 to CT-CF-83, CT-CF-90 to CT-CF-94, CT-E2E-20 to CT-E2E-23 |

## 10. Risks

| Risk | Mitigation |
|---|---|
| The `tests` branch drifts away from `main` for lack of synchronization. | Synchronize after each merge into `main`; eventually, CI on `tests` (#37). |
| Conflicts on the front-end lock files. | Take the `main` version and regenerate it in the container. |
| A change to the fixtures on `main` breaks the end-to-end tests. | Expectations computed from the API whenever possible. |
| The first PHPUnit run fails on existing deprecations. | Treat them as issues on `main`. |
| A visibility test written at the Doctrine level passes wrongly. | Visibility tested at the functional level only. |
| Upload tests are slow because of the images. | Small reference images, large file generated on the fly. |

## 11. Decisions to validate

| No. | Decision | Recommendation |
|---|---|---|
| D1 | Where to run Cypress locally. | On the host machine, as a standalone `e2e/` project. The container will be kept for CI. |
| D2 | The end-to-end tests reload the fixtures into the development database, which erases its content. | Acceptable as long as this database only contains the fixtures. To be revisited if real content is entered into it. Since phase 7, the specs that change data reload them again when they end. |
| D3 | The points pending decision (RG-Q-01 to RG-Q-12). | Keep their tests pending and open one issue per point retained. |
| D4 | Code coverage measurement. | Add `pcov` to the development PHP image. This changes the Dockerfile, so it goes through `main`. |
| D5 | Synchronization mode of the branch. | Merge `origin/main` into `tests`, never rebase. |

## 12. Execution report template

To be filled in at each campaign. This table is the test data set (*jeu d'essai*) expected in the professional file (*dossier professionnel*, #51): input data, expected result, actual result.

| Case | Date | Input | Expected result | Actual result | Status |
|---|---|---|---|---|---|
| CT-FB-01 | | hidden photo, anonymous call | 404 | | |
