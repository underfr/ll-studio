# Test plan and front-end audit plan

Support for the oral presentation. This document explains **which tests and audits are run on LL Studio, why, with which tools and on what schedule**. It summarizes more detailed documents, kept on the `tests` branch:

- [Business rules](https://github.com/underfr/ll-studio/blob/tests/docs/tests/01-business-rules.md): what the application must do, rule by rule;
- [Test plan](https://github.com/underfr/ll-studio/blob/tests/docs/tests/02-test-plan.md): the 155 test cases, one by one;
- [Execution](https://github.com/underfr/ll-studio/blob/tests/docs/tests/03-execution.md): how to run the suites, and the report of each campaign.

It addresses the skill "Préparer et exécuter les plans de tests d'une application" (prepare and run the test plans of an application) of the French professional title Concepteur Développeur d'Applications (CDA).

## 1. Two complementary ways to check quality

| | Tests | Audits |
|---|---|---|
| Question asked | Does the application do what the rules say? | Is the application accessible, fast, findable, secure, compliant? |
| Starting point | The business rules | External standards: WCAG and RGAA, Core Web Vitals, OWASP, GDPR |
| Form | Code that checks a behavior, run on every change | A measurement at a given point in time, tool-assisted and manual, that produces findings |
| Result | Green or red | Findings ranked by severity, turned into issues |
| Frequency | On every sync, then on every push once CI is in place | At milestones: new screen, before going to production |

A test will never say that gold text is unreadable on a light photo, and an audit does not check that a hidden photo stays invisible to an anonymous visitor. The two approaches feed each other: an audit finding that can be automated becomes a test, so that it cannot regress.

```mermaid
flowchart LR
    R["Business rules"] --> C["Test cases"]
    C --> T["Automated tests"]
    T --> X["Campaign, 3 identical runs"]
    X -->|"failure"| I["Issue on main"]
    A["Audit"] --> K["Findings"]
    K --> I
    I --> F["Fix, branch and PR"]
    F --> X
    K -->|"automatable"| C
```

# Part A: the test plan

## 2. Testing rules, not code

Before writing a single test, the API and the front end were reviewed to extract **129 established business rules**, for example "a hidden photo is visible only to the administrator and to its author" or "login is locked for 15 minutes after 5 failures". **12 points remain open** (RG-Q), where the code and the documentation contradicted each other or the behavior had not been decided. Ids keep their French prefixes: `RG` for a business rule, `RG-Q` for an open point, `CT` for a test case.

Why start from the rules:

- a test that checks a rule stays valid if the code is rewritten;
- each test case cites the rules it checks: a script makes sure that **no rule is forgotten** and that no test carries an unknown id;
- the open points stay visible instead of being frozen by a test written to match whatever the current behavior happens to be.

## 3. Five test levels, each for a reason

| Level | Tool | What it proves | Why this level | Cases | Tests |
|---|---|---|---|---|---|
| Back-end unit | PHPUnit | a single class behaves correctly: voter, visibility filter, login listener | fast and precise: when it fails, the faulty class is known | 15 | 34 |
| API functional | PHPUnit, ApiTestCase, Foundry | a real HTTP request goes through Symfony, security and the database | visibility and permissions only exist during a request: tested at a lower level, they would pass wrongly | 71 | 212 |
| Front-end unit | Vitest | functions and composables: session, return after login, query building | session logic is critical and can be tested without a browser | 17 | 60 |
| Front-end component | Vitest, Nuxt Test Utils, happy-dom | a mounted component reacts as expected: lightbox, menu, login form | checks the interface without starting the whole application, with a mocked API | 33 | 53 |
| End-to-end | Cypress, Testing Library | a visitor's journey in a real browser, on the complete application | the only level that sees the real rendering: focus, scroll lock, redirects | 19 | 19 |
| **Total** | | | | **155** | **378** |

This is the test pyramid: many fast tests at the bottom, few slow tests at the top. The 19 Cypress journeys take 20 seconds, the 246 PHP tests less than a minute, the 113 Vitest tests 3 seconds.

Two writing choices on the Cypress side, which also serve accessibility:

- elements are found **by their role and their accessible name** (the "Fermer le menu" button, "close the menu"), never by a CSS class. If a button loses its accessible name, the test fails;
- no fixed waits: the test waits for a request or an element, which avoids flaky tests.

## 4. Priorities

| Priority | Content | Why |
|---|---|---|
| **P0** | Visibility of hidden content, authentication, permissions, back office session | A flaw here exposes unpublished content or opens the back office |
| **P1** | Functional rules: photo upload, albums, filters, gallery, lightbox | The core of the service provided to the visitor and to the photographer |
| **P2** | Comfort: labels, display order, preloading | Annoying if it regresses, but no risk |

The P0 cases were written first. Example: the permission matrix plays **every API operation for every profile** (anonymous, regular account, owner, administrator) and checks the expected response code, 28 operations in all.

## 5. Environment and data

| Choice | Why |
|---|---|
| Everything runs in the project's Docker stack, with a separate `llstudio_test` test database | Tests never touch development data; a safeguard refuses to run PHPUnit outside the test environment |
| Each PHP test builds its own data (Foundry) on a database reset to empty | No test depends on another one or on the execution order |
| The front end is tested against a mocked API | A failing front-end test points to the front end, not to the network |
| Cypress replays a known reference data set: 12 photos including 2 hidden ones, 2 albums, 7 categories | Expected results are stable and readable ("10 photographies") |
| The login attempt counter is reset before each campaign | A test must not fail because another one caused failures before it |

## 6. Organization: the `tests` branch

The tests live on a `tests` branch that **is never merged into `main`**. It is updated after every change to `main` by merging, never by rebasing, since it is published. It only adds tests and their configuration.

- **If a test reveals a defect, the fix is made on `main`** through an issue, a branch and a pull request, then the `tests` branch is synced again. A test is never loosened to make it pass.
- **Accepted trade-off**: these tests only protect `main` if they are run after each sync. This is done by hand today, and CI (#37) will do it automatically.

## 7. Criteria for closing a campaign

- all P0 cases pass;
- **three consecutive runs give the same result**: a test that passes one time out of two proves nothing;
- every established rule is checked by at least one case;
- cases tied to an open point are marked "pending", with their RG-Q id.

## 8. Checking that the tests are useful

Green tests are not enough: we need to know that they would fail if the application went wrong. Three measures:

**PHP code coverage** (`pcov`): 100% on security, visibility, listeners and state processors, **88.5%** on the application code as a whole.

**Mutation testing**: a defect is deliberately introduced into the application, without being committed, and we check that a test detects it. Twelve defects tried, twelve detected, for example:

| Defect introduced | Detected by |
|---|---|
| The session cookie is no longer `HttpOnly` | CT-FB-26 |
| Two expired requests each start their own session refresh | CT-UF-13 |
| The login page agrees to redirect to a third-party site | CT-UF-09, CT-UF-17, CT-CF-53 |
| The lightbox no longer returns focus to the photo it was opened from | CT-CF-05 |
| The back office panel receives focus before it is visible | CT-E2E-19 only: only a real browser sees it |
| `robots.txt` no longer excludes `/admin` | CT-E2E-15 |

**Traceability**: checked by script (`node docs/tests/check-traceability.mjs` on the `tests` branch), case by case and rule by rule.

## 9. Results to date

Campaign of 16 October 2026, after syncing with the accessibility fixes (#33):

| Level | Tests | Result |
|---|---|---|
| PHP, unit and functional | 246 | green, including 2 deliberately "incomplete" ones: they flag an open point |
| Front end, unit and component | 113 | green |
| End-to-end | 19 | green |
| **Total** | **378** | **all 155 cases of the plan covered, three identical runs** |

What the tests found, and the follow-up:

| Finding | Follow-up |
|---|---|
| Deleting a category that is still in use causes a 500 error | Open point RG-Q-01 decided: 409 with a French message, fixed on `main` (#88); the pending test can be completed |
| The API rejects `Accept: application/json` although its documentation advertises it | Open point RG-Q-05, test pending |
| A lightbox mounted already open stayed invisible, a regression from the migration to daisyUI | Fixed on `main` (#71), without touching the test |
| VichUploader attributes imported from a deprecated namespace | Fixed on `main` (#59) |
| PHP tests started in the development environment | Fixed, safeguard added |
| A sorting test failed once in a few hundred runs, depending on the randomly drawn title | Value pinned in the test, diagnosis confirmed by replaying the failing seed |

## 10. Upcoming tests

| When | Change tested | Planned tests | Why |
|---|---|---|---|
| Iteration 8, 27 October to 9 November | Photo management and image upload (#27, #29), inbox (#42) | rules of the management screens; form components; Cypress journey uploading an image | first screens that modify data: validation errors and permissions to check on the interface side |
| Iteration 9, 10 to 23 November | Albums and categories (#28), album order (#30) | components and journeys; decision on RG-Q-01, then the test completed | deleting a category in use must return a clean error |
| Iteration 10, 24 November to 7 December | Contact form (#41), loading and error states (#24), legal notice (#43) | front-end validation, journey sending a message, presence of the legal pages | the only form open to anonymous visitors |
| Iteration 12, 22 December to 4 January | SEO (#34) | journey checking titles, descriptions, Open Graph and sitemap | prevent a change from silently breaking SEO |
| Iteration 13, 5 to 18 January | Consolidation (#31, #32) | full campaign, coverage and traceability report | close the two test issues with a report backed by figures |
| Iteration 14, 19 January to 1 February | CI (#37) | the three suites run on every push to `tests`, plus an automatic axe check of every public page in Cypress | no longer depend on a manual run; prevent accessibility regressions |
| Iteration 15, 2 to 15 February | Professional file (dossier professionnel, #51) | final execution report | it serves as the test data set (jeu d'essai): input, expected result, actual result |

# Part B: the front-end audit plan

## 11. Planned audits

| Audit | Why | Tools | Success criterion | When |
|---|---|---|---|---|
| **Accessibility** | A portfolio is read with the eyes, but also with a keyboard, with a screen reader, with low vision or on a screen in bright sunlight | axe-core, manual keyboard check, WCAG and APCA contrast computation, measurement of text over photos, screen reader | no WCAG 2.1 A or AA violation; contrast of 4.5:1 for text, 3:1 for components | **Done on 16 October (#33)**, then for each new screen |
| **Performance** | A photographer's site is heavy by nature; visitors often come from a phone; slowness drives them away and hurts SEO | Lighthouse in mobile mode, PageSpeed Insights on the deployed site, network tab | Lighthouse performance of at least 90; LCP under 2.5 s, CLS under 0.1, INP under 200 ms (Google's "good" thresholds) | before and after image optimization (#23, iteration 11), then full audit (#35, iteration 14) |
| **SEO** | A portfolio must be found by clients; a shared link must show a good preview | Lighthouse SEO, Open Graph validator, Google Search Console after deployment | Lighthouse SEO at 100; unique title and description per page; preview image; complete sitemap; back office excluded | iteration 12 (#34), then after deployment |
| **Front-end security** | The site has a back office protected by a session; JavaScript and PHP dependencies change constantly | `pnpm audit`, `composer audit`, Mozilla HTTP Observatory, review against the OWASP Top 10 | no known high-severity vulnerability; HTTP security headers present in production; no token readable by JavaScript | every iteration for dependencies; with the production deployment (#36, #38) for headers |
| **GDPR and legal notice** | The contact form collects a name, an email address and a message: these are personal data; a professional site must publish its legal notice | CNIL checklist, browser tools to list cookies and third-party requests | legal notice and privacy policy reachable from every page; retention period for messages set; no non-essential cookie and no third-party tracker | iteration 10 (#43) |
| **Code quality** | Catch errors before execution and keep the code consistent and readable by another developer | ESLint, type checking (vue-tsc), PHPStan, PHP-CS-Fixer | zero errors; PHPStan level set at the first pass, with no regression afterwards | iteration 11 (#48), then in CI (#37) |
| **Compatibility and responsiveness** | Visitors use Safari on iPhone as much as Chrome on a computer; some components rely on recent browser features | main journeys played by hand on Safari iOS, Chrome, Firefox and Edge; widths of 375, 600, 900 and 1280 px; 200% zoom | complete journeys on the last two versions of each browser; no horizontal scrolling at 320 px | iteration 14, before going to production |
| **Eco-design** (complementary) | An image site consumes a lot of data: making it lighter benefits the planet, the visitor's data plan and speed | EcoIndex, page weight and number of requests recorded with the performance audit | home page weight and EcoIndex score recorded before and after image optimization | with the performance audit |

Each audit follows the same loop: measure, rank the findings by severity, open one issue per batch of fixes on `main`, fix, **measure again with the same method**, and turn into a test whatever can be automated.

## 12. Why accessibility first

- **The framework**: in France, the RGAA, based on WCAG 2.1 level AA, is mandatory for public services and large companies, and the European Accessibility Act has applied to many online services since June 2025. A freelance photographer's portfolio is not subject to it, but it is the recognized reference for what a correct interface is.
- **The timing**: the site had just been restyled with daisyUI (#67, #68). Auditing right after a visual redesign avoids building the back office screens on failing colors.
- **The signal**: by eye, some text on gold buttons looked hard to read. It had to be measured rather than judged.

## 13. The accessibility audit carried out

Full details in #33, fixes in pull request #73.

**Method**

1. axe-core on all public pages and the login page, WCAG 2.0 to 2.2 rules, levels A and AA;
2. contrast computation for every color pair of the theme, hover and focus states included, with two models: **WCAG 2**, the current standard, and **APCA**, the perceptual model under study for the future version 3;
3. **measurement of text placed over photos**, which no automatic tool can evaluate: for each block and each screen size, contrast computed pixel by pixel over the 12 demo photos, dark overlay included;
4. keyboard check: focus ring, focus trap in panels, skip link;
5. comparison of the theme with the 35 themes provided by daisyUI.

**Main findings and fixes**

| Finding | Before | After |
|---|---|---|
| Text over photos: home page and album headers, tile captions | 87 failures over 12 photos and 9 layouts | **0** |
| Text of the primary buttons, bright gold and ink | 7.9:1 in WCAG 2 but **Lc 56 in APCA**, below the threshold for a label | deep gold and cream: 5.7:1 and **Lc 80** |
| Focus ring of buttons on a cream background | 2.2:1 | 5.7:1 |
| Border of form fields | 1.55:1 | 3.5:1 |
| Scrolling category marquee | 3.5:1, scrolling impossible to stop (criterion 2.2.2) | 6.9:1, pause button |
| Violations reported by axe | 2 types: contrast, misplaced landmark | **none** |

**What the audit teaches**

- **An automatic tool is not enough**: axe saw neither the unreadable text on a light photo nor the defect in the field borders. The most serious failures were found by the measurement over photos.
- **Meeting the standard does not guarantee readability**: the gold button passed WCAG 2 comfortably while remaining hard to read. APCA explained the discomfort: a gold of medium lightness does not truly contrast with either black or white.
- **Changing theme was not the solution**: the daisyUI themes close to the brand guidelines all failed on at least one color pair. The fix was to redistribute the roles of the two existing golds, with no new color.

**Limits and next steps**

- The back office pages have not yet been audited with an open session: they will be with the management screens (iterations 8 and 9).
- Still to do: a screen reader pass (VoiceOver), 200% zoom and display at 320 px wide, the automatic axe check in Cypress (iteration 14), and the update of the Figma mockup (#66).

## 14. Overall schedule

| Iteration | Dates | Tests | Audits |
|---|---|---|---|
| 7 | 13 to 26 October | sync after daisyUI and #33: 378 green tests | **accessibility (#33)**, done |
| 8 | 27 October to 9 November | photo management, image upload, inbox | accessibility of the new screens; dependencies |
| 9 | 10 to 23 November | albums, categories, album order | accessibility of the new screens; dependencies |
| 10 | 24 November to 7 December | contact form, loading and error states, legal pages | **GDPR and legal notice** |
| 11 | 8 to 21 December | non-regression | **code quality** (#48); first performance measurement before and after the image work (#23) |
| 12 | 22 December to 4 January | SEO | **SEO** (#34) |
| 13 | 5 to 18 January | consolidation, closing #31 and #32 | |
| 14 | 19 January to 1 February | CI, automatic axe check | **performance** (#35), **compatibility**, eco-design |
| 15 | 2 to 15 February | final report, test data set (#51) | **security** of the deployed site (#38); full accessibility re-audit |
| Oral exam | 31 March 2027 | | |

## 15. Suggested outline for the oral

1. **The starting point**: an application that protects content and has a back office, and that must be able to evolve without rechecking everything by hand.
2. **The approach**: from business rules to test cases, five levels, priorities P0 to P2 (sections 2 to 4).
3. **Demo**: run the Cypress journeys (20 seconds), then show a mutation test: a defect is introduced and a test turns red.
4. **The results**: 378 tests, 155 cases, 129 rules covered, and what the tests found (section 9).
5. **The accessibility audit**: method, before and after on a light photo, and the lesson "meeting the standard is not enough" (section 13).
6. **Next steps**: schedule of tests and audits up to going live (section 14).

## Glossary

| Term | Meaning |
|---|---|
| WCAG | International web accessibility guidelines, published by the W3C. Level AA: the level usually targeted |
| RGAA | French accessibility standard, based on WCAG |
| APCA | Perception-based contrast calculation method, under study for WCAG 3. The result is noted Lc |
| LCP, CLS, INP | Google metrics: render time of the largest element, layout stability, responsiveness to user actions |
| GDPR | General Data Protection Regulation of the European Union (RGPD in French) |
| Mutation testing | Deliberately introducing a defect to check that a test detects it |
| Fixtures | Demo data set loaded into the database |
| OWASP Top 10 | Reference list of the ten most common security risks of web applications |
| RG, RG-Q, CT | Id prefixes kept from the French originals: business rule, open point, test case |
