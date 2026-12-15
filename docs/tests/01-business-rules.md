# LL Studio business rules

This document lists the rules the application enforces today. They were derived by reading the code of the `main` branch at commit `35c0e0f` (8 October 2026), then checked against the running application whenever possible. They were extended on 16 October 2026 with iteration 7, at commit `c484590`: cookie-based back office session, current account, logout, administrator creation command, login screen and admin layout. The move of the back office to daisyUI (#67) then added the mobile navigation panel. They were extended again on 14 December 2026, at commit `3549d1d`, with the back office content management (#90, #92, #93), the contact page and its rate limit (#91) and the inbox (#94, #97).

It is the reference for the tests: **a test verifies a rule**. When a test fails, either the code has a defect or the rule must be revised. A test is never changed to make it pass before deciding which of the two applies.

The user interface is in French: messages and labels the application displays are quoted verbatim in French, between « », with a short English gloss in parentheses where the meaning matters to the rule.

## Conventions

- Each rule has a stable identifier, `RG-<domain>-<number>` (RG is the French abbreviation for business rule), which the test plan refers to.
- The **Source** column shows where the rule is implemented, so that a discrepancy can be traced back.
- Observed behaviors whose intent is uncertain are grouped at the end as **points pending decision** (`RG-Q-xx`). They must not be locked in by a test until a decision is made.

Profiles used throughout the document:

| Profile | Definition |
|---|---|
| Anonymous | visitor without a token |
| Account | authenticated account that only has `ROLE_USER` |
| Owner | authenticated account, author of the content concerned |
| Admin | authenticated account that has `ROLE_ADMIN` |

---

## 1. Content visibility (RG-VIS)

| ID | Rule | Source |
|---|---|---|
| RG-VIS-01 | A hidden photo or album (`visible = false`) is never exposed to an anonymous visitor, whatever the access path: its own endpoint returns 404, and it is absent from collections, nested relations, covers and join-based filters. | `VisibleContentExtension`, `VisibleContentFilter` |
| RG-VIS-02 | The administrator sees all content, published or not. | `ContentVisibility::seesEverything` |
| RG-VIS-03 | A non-admin account sees published content, plus the hidden content it owns, and nothing else. | `VisibleContentFilter`, `VisibleContentExtension` |
| RG-VIS-04 | The `photoCount` counters of an album and of a category only count what the caller is allowed to see. | `Album::getPhotoCount`, `Category::getPhotoCount` |
| RG-VIS-05 | If an album's cover is a photo the caller cannot see, `coverPhoto` is returned as null. | `VisibleContentFilter` |
| RG-VIS-06 | The photos of a hidden album cannot be listed through the `?albums.slug=` filter. | `VisibleContentFilter` |
| RG-VIS-07 | API responses vary on the `Authorization` header (`Vary` header), so that a shared cache never serves an administrator's response to an anonymous visitor. | `api_platform.yaml` |

## 2. Authentication (RG-AUTH)

| ID | Rule | Source |
|---|---|---|
| RG-AUTH-01 | Users sign in with an email address and a password on `POST /api/login`. On success, the API returns the access token in the response body and the refresh token in a cookie (RG-AUTH-11). | `security.yaml` |
| RG-AUTH-02 | The access token is valid for one hour. After that, it is rejected. | `lexik_jwt_authentication.yaml` |
| RG-AUTH-03 | The refresh token is valid for 30 days. It is single-use: each refresh consumes it and issues a new one, whose lifetime starts again at 30 days. `POST /api/token/refresh` reads it from the cookie, without a request body. | `gesdinet_jwt_refresh_token.yaml` |
| RG-AUTH-04 | An account has at most 5 active refresh tokens, that is 5 signed-in devices. | `gesdinet_jwt_refresh_token.yaml` |
| RG-AUTH-05 | Rejected credentials return a 401 with the message « Identifiants invalides. » (invalid credentials), whether the address exists or not: the response does not reveal whether an account exists. | `security.yaml`, Symfony translations |
| RG-AUTH-06 | After 5 failures in 15 minutes for the same identifier, login is refused with a 429, the `Retry-After: 900` header and the message « Trop de tentatives de connexion échouées, veuillez réessayer dans 15 minutes. » (too many failed login attempts, try again in 15 minutes). The refusal applies even if the correct password is supplied before the delay is over. | `security.yaml` (`login_throttling`), `LoginFailureListener` |
| RG-AUTH-07 | Locking one identifier does not prevent another identifier from signing in from the same address. | `login_throttling` |
| RG-AUTH-08 | Error messages provided by Symfony are in French. | `translation.yaml` (`default_locale: fr`) |
| RG-AUTH-09 | The password is never returned by the API, neither in clear text nor hashed. | `User` (no group on `password`, `plainPassword` write-only) |
| RG-AUTH-10 | A missing, tampered or wrongly signed token returns a 401 on any operation that requires authentication. | Lexik |
| RG-AUTH-11 | The refresh token never appears in a response body. It is set in the `refresh_token` cookie, `HttpOnly`, `SameSite=Strict`, restricted to the `/api/token` path, and `Secure` in production (not in development or test, which run over HTTP). | `gesdinet_jwt_refresh_token.yaml` |
| RG-AUTH-12 | `POST /api/token/invalidate` closes the session: the refresh token from the cookie is deleted and the cookie is cleared, so it can no longer be used to refresh. No access token is required. Without a refresh token, the response is 400; with `GET`, 405. | `security.yaml` (`logout`), routes |
| RG-AUTH-13 | `GET /api/me` returns the account of the access token's bearer, with the fields of `GET /api/users/{id}` and under the same IRI `/api/users/{id}`. Without a token, 401. | `User`, `CurrentUserProvider` |
| RG-AUTH-14 | The API accepts credentialed requests (cookies) only from the origins allowed by `CORS_ALLOW_ORIGIN`, which it echoes back as is. Any other origin receives no `Access-Control-Allow-Origin` header. | `nelmio_cors.yaml` |

## 3. Permissions (RG-DRT)

### RG-DRT-01: permission matrix

| Resource | Operation | Anonymous | Account | Owner | Admin |
|---|---|---|---|---|---|
| Photo | list, view | yes | yes | yes | yes |
| Photo | create | no | no | no | yes |
| Photo | edit, delete | no | no | yes | yes |
| Album | list, view | yes | yes | yes | yes |
| Album | create | no | no | no | yes |
| Album | edit, delete | no | no | yes | yes |
| Category | list, view | yes | yes | yes | yes |
| Category | create, edit, delete | no | no | no | yes |
| Contact message | send | yes | yes | yes | yes |
| Contact message | list, view, mark as read, delete | no | no | no | yes |
| Account | list, create, delete | no | no | no | yes |
| Account | view, edit | no | its own only | its own only | yes |
| Account | view its own through `/api/me` | no | yes | yes | yes |

Source: `security` attributes of the `#[ApiResource]` declarations, `ContentVoter`, `CurrentUserProvider`.

| ID | Rule | Source |
|---|---|---|
| RG-DRT-02 | Without a token, a protected operation returns 401. With a valid token but insufficient permissions, it returns 403. | Symfony Security |
| RG-DRT-03 | Hidden content that the caller is not allowed to see returns 404, including on edit or delete: its existence is not revealed. | `VisibleContentExtension::applyToItem` |
| RG-DRT-04 | Only an administrator can read or change the roles of an account. An account editing its own profile cannot grant itself `ROLE_ADMIN`. | `User::$roles` (`security` on the property) |
| RG-DRT-05 | The accepted roles are `ROLE_USER` and `ROLE_ADMIN`, without duplicates. Every account has at least `ROLE_USER`, and `ROLE_ADMIN` includes `ROLE_USER`. | `Role`, `User::getRoles`, `role_hierarchy` |
| RG-DRT-06 | The author of a photo is the account that uploads it. It cannot be set in the request. | `PhotoUploadProcessor` |

## 4. Photos (RG-PHO)

| ID | Rule | Source |
|---|---|---|
| RG-PHO-01 | The title is required, 120 characters at most. | `Photo::$title` |
| RG-PHO-02 | The alternative text is required. Message: « Le texte alternatif est obligatoire pour l'accessibilité. » | `Photo::$alt` |
| RG-PHO-03 | A photo belongs to exactly one category. Message when it is missing: « Une photo doit appartenir à une catégorie. » | `Photo::$category` |
| RG-PHO-04 | On creation, the image file is required and sent as `multipart/form-data` in `imageFile`. Message when it is missing: « Une photo doit être accompagnée de son fichier image. » | `Photo::$imageFile`, `Post` operation |
| RG-PHO-05 | Only the JPEG, PNG and WebP formats are accepted. | `Assert\Image` |
| RG-PHO-06 | The file weighs 8 MB at most. | `Assert\Image` |
| RG-PHO-07 | The image measures at least 800 × 600 pixels and at most 8000 × 8000 pixels. | `Assert\Image` |
| RG-PHO-08 | A file that presents itself as an image but cannot be decoded is rejected. | `Assert\Image` (`detectCorrupted`) |
| RG-PHO-09 | The stored file has a name derived from the original name, suffixed with a unique identifier: two uploads of the same file do not overwrite each other. | `vich_uploader.yaml` (`SmartUniqueNamer`) |
| RG-PHO-10 | The API exposes a public URL, `contentUrl`, of the form `/uploads/photos/<file>`. It is computed and cannot be written. | `PhotoContentUrlNormalizer` |
| RG-PHO-11 | Deleting a photo deletes its file from disk. Replacing its file deletes the old one. | `vich_uploader.yaml` (`delete_on_remove`, `delete_on_update`) |
| RG-PHO-12 | A photo is published by default when it is created. | `Photo::$visible` |
| RG-PHO-13 | The collection is sorted from newest to oldest, 24 items per page. | `#[ApiResource]` of `Photo` |
| RG-PHO-14 | Any change updates the modification date. The creation date cannot be changed through the API. | `Photo::touch`, serialization groups |
| RG-PHO-15 | The item view adds the modification date, the author and the albums of the photo; the collection does not contain them. | `photo:item:read` group |
| RG-PHO-16 | Available filters: `category.slug`, `albums.slug`, `visible`, `createdAt[after]` and `createdAt[before]`, case-insensitive search on `title` and `description`, sorting by `order[createdAt]` and `order[title]`. | `#[ApiFilter]` of `Photo` |
| RG-PHO-17 | On upload, the text fields (title, alternative text, description, category) are kept exactly as sent, even when they look like JSON: `2024`, `null`. Only `visible` is converted, from `true` or `false`; any other value is refused with a 400. A field sent as a list (`title[]=...`) is refused with a 400 whose message names the field. | `MultipartDecoder` |

## 5. Albums (RG-ALB)

| ID | Rule | Source |
|---|---|---|
| RG-ALB-01 | The title is required, 120 characters at most. | `Album::$title` |
| RG-ALB-02 | The slug is required, unique, 140 characters at most, made of lowercase letters, digits and single hyphens, with no leading or trailing hyphen. Messages: « Le slug ne peut contenir que des minuscules, des chiffres et des tirets. » and « Ce slug est déjà utilisé par un autre album. » | `Album::$slug` |
| RG-ALB-03 | An album belongs to exactly one category. Message when it is missing: « Un album doit appartenir à une catégorie. » | `Album::$category` |
| RG-ALB-04 | A photo can appear in several albums. | ManyToMany relation |
| RG-ALB-05 | Sending `photos` in an update replaces the whole composition of the album. | `Patch` operation |
| RG-ALB-06 | Deleting an album does not delete its photos, only their link to it. | `album_photo` (`ON DELETE CASCADE`) |
| RG-ALB-07 | The collection does not contain the list of photos, only the cover and the counter; the item view embeds the list. | `album:read` and `album:item:read` groups |
| RG-ALB-08 | The collection is sorted from newest to oldest, 12 items per page. | `#[ApiResource]` of `Album` |
| RG-ALB-09 | The cover is optional. | `Album::$coverPhoto` |
| RG-ALB-10 | Deleting the cover photo leaves the album without a cover, without deleting the album. | `cover_photo_id` (`ON DELETE SET NULL`) |
| RG-ALB-11 | Available filters: `slug`, `category.slug`, `visible`, search on `title`, sorting by `order[createdAt]` and `order[title]`. | `#[ApiFilter]` of `Album` |

## 6. Categories (RG-CAT)

| ID | Rule | Source |
|---|---|---|
| RG-CAT-01 | The name is required, unique, 50 characters at most. Message on a duplicate: « Cette catégorie existe déjà. » | `Category::$name` |
| RG-CAT-02 | The slug is required, unique, 60 characters at most, in the same format as album slugs. Message on a duplicate: « Ce slug est déjà utilisé. » | `Category::$slug` |
| RG-CAT-03 | The collection is not paginated and is sorted by name in ascending order. | `#[ApiResource]` of `Category` |
| RG-CAT-04 | A category that still has photos or albums attached cannot be deleted. The API answers 409, with a French message in `detail` that says how many photos and albums are attached (decided in #88). | `CategoryRemoveProcessor`, `ON DELETE RESTRICT` as a safety net |

## 7. Contact messages (RG-MSG)

| ID | Rule | Source |
|---|---|---|
| RG-MSG-01 | Any visitor can send a message. It is the only public operation of the resource. | `Post` operation |
| RG-MSG-02 | Name required, 100 characters at most. Email address required and valid, 180 at most. Subject required, 150 at most. Message required, between 10 and 5000 characters. Messages: « Merci d’indiquer votre nom. », « Merci d’indiquer votre adresse e-mail. », « Cette adresse e-mail n’est pas valide. », « Merci d’indiquer un sujet. », « Le message ne peut pas être vide. » (with the typographic apostrophe used in the entity) | `ContactMessage` |
| RG-MSG-03 | A message is stored as unread. A visitor cannot send it already marked as read. | `ContactMessage::$read`, `contact_message:write` group |
| RG-MSG-04 | Only the read flag can be changed: the content of a received message cannot be rewritten. | `contact_message:update` group |
| RG-MSG-05 | The collection is sorted from newest to oldest, 25 items per page, and can be filtered by `read`. | `#[ApiResource]` of `ContactMessage` |
| RG-MSG-06 | Sending is limited to 5 valid messages per hour and per IP address (sliding window). Beyond that, the API answers 429 with a `Retry-After` header and the French `detail` « Trop de messages envoyés depuis cette connexion. Réessayez dans <n> minutes. » (too many messages sent from this connection, try again in n minutes). A message refused by validation is not counted, and the other addresses are not affected. The limit is lifted in the test environment, where it is checked by a dedicated test. | `ContactMessageProcessor`, `rate_limiter.yaml` |

## 8. Accounts (RG-USR)

| ID | Rule | Source |
|---|---|---|
| RG-USR-01 | The email address is required, valid, unique, 180 characters at most. Message on a duplicate: « Un compte existe déjà avec cette adresse e-mail. » | `User::$email` |
| RG-USR-02 | The password is required on creation, 8 characters at least. It is sent in clear text in `plainPassword`, hashed before being stored, then discarded. | `User::$plainPassword`, `UserPasswordHasherProcessor` |
| RG-USR-03 | An update without `plainPassword` leaves the password unchanged. | `UserPasswordHasherProcessor` |
| RG-USR-04 | First name and last name are required, 50 characters at most. The full name is the first name followed by the last name, separated by a space. | `User`, `User::getFullName` |
| RG-USR-05 | Accounts are sorted by last name. | `#[ApiResource]` of `User` |
| RG-USR-06 | Deleting an account deletes neither its photos nor its albums, which simply lose their author. | `owner_id` (`ON DELETE SET NULL`) |
| RG-USR-07 | The `app:create-admin` command creates an account with `ROLE_ADMIN`, including in production. The email address, first name and last name are passed as arguments or prompted for. The password is never an argument: it is typed twice, hidden, and the command refuses to run in non-interactive mode. Rules RG-USR-01, RG-USR-02 and RG-USR-04 apply; on error, nothing is saved and the exit code is non-zero. | `CreateAdminCommand` |

## 9. Collections and cross-cutting API rules (RG-COL)

| ID | Rule | Source |
|---|---|---|
| RG-COL-01 | Paginated collections accept `?itemsPerPage=` up to 60. The client cannot disable pagination. | `api_platform.yaml` |
| RG-COL-02 | Responses are in JSON-LD: a collection exposes `member`, `totalItems` and, when there are several pages, `view`. | API Platform |
| RG-COL-03 | A partial update requires the `Content-Type: application/merge-patch+json` header; any other type is rejected. | API Platform (default `patch_formats`) |
| RG-COL-04 | The OpenAPI documentation describes every session route: login, cookie-based refresh, logout and current account. | Lexik, refresh token bundle, `LogoutOpenApiFactory`, `User` |

---

## 10. Public navigation (RG-NAV)

| ID | Rule | Source |
|---|---|---|
| RG-NAV-01 | The public navigation has four entries, in this order: « Accueil », « Galerie », « Albums », « Contact » (home, gallery, albums, contact). The same entries appear in the header, the mobile menu and the footer. | `usePublicNavigation` |
| RG-NAV-02 | The « Accueil » (home) entry is only active on `/` exactly. The others stay active on their subpages (`/albums` is active on `/albums/puy-du-fou-2024`), but not on an address that merely starts the same way (`/albums` is not active on `/albumsx`). The active entry has `aria-current="page"`. | `usePublicNavigation::isActive` |
| RG-NAV-03 | The mobile menu opens with the burger button and closes with the close button, the Escape key, a click on the overlay or a click on a link. While it is open, keyboard focus stays inside the panel and the page does not scroll. On close, focus returns to the button that opened it. The burger button references the panel through `aria-controls`. | `AppMobileMenu`, `AppHeader` |
| RG-NAV-04 | Every page offers a « Aller au contenu » (skip to content) skip link. | `layouts/default.vue` |
| RG-NAV-05 | The EN language button is displayed but disabled. | `AppHeader` |
| RG-NAV-06 | An « Admin » link appears in the header and in the mobile menu. | `AppHeader`, `AppMobileMenu` |
| RG-NAV-07 | As long as no Instagram link is configured, the Instagram block of the footer is displayed but not clickable. | `AppFooter` |

## 11. Home page (RG-ACC)

| ID | Rule | Source |
|---|---|---|
| RG-ACC-01 | The hero banner shows the most recent published photo. Without a photo, it is displayed without an image. | `pages/index.vue`, `HomeHero` |
| RG-ACC-02 | The « Albums en vedette » (featured albums) section shows at most 4 albums, the most recent ones, and disappears when there are none. Its « Tout voir » (see all) link leads to `/albums`. | `pages/index.vue` |
| RG-ACC-03 | The category marquee only appears if at least one category exists. | `pages/index.vue` |
| RG-ACC-04 | The about section uses the second most recent photo and announces the number of photographic universes, which equals the number of categories. | `HomeAbout` |
| RG-ACC-05 | « Voir la galerie » (see the gallery) leads to `/gallery`. « Me réserver » (book me) and « Prendre contact » (get in touch) lead to `/contact`. | `HomeHero`, `HomeCallToAction` |

## 12. Gallery (RG-GAL)

| ID | Rule | Source |
|---|---|---|
| RG-GAL-01 | The gallery shows the published photos from newest to oldest, in batches of 24. The « Charger plus » (load more) button adds a batch and only appears while photos remain. | `pages/gallery/index.vue` |
| RG-GAL-02 | The category filter lives in the URL (`?category=<slug>`). « Tout » (all) removes the filter. Changing the filter starts again from the first batch. | `AppCategoryFilters`, `pages/gallery/index.vue` |
| RG-GAL-03 | The display mode lives in the URL: masonry by default, grid with `?view=grid`. Changing the filter keeps the mode, and changing the mode keeps the filter. | `GalleryViewToggle`, `AppCategoryFilters` |
| RG-GAL-04 | The « N photographie(s) » counter is correctly pluralized and equals the total returned by the API for the current filter. | `pages/gallery/index.vue` |
| RG-GAL-05 | Clicking a tile opens the lightbox on that photo. | `pages/gallery/index.vue` |

## 13. Albums on the public site (RG-SER)

| ID | Rule | Source |
|---|---|---|
| RG-SER-01 | `/albums` lists the published albums, 24 at most, with a category filter in the URL and a correctly pluralized « N série(s) » counter. When there is no result, the page shows « Aucune série publiée dans cette catégorie pour le moment. » (no album published in this category yet). | `pages/albums/index.vue` |
| RG-SER-02 | An album card leads to `/albums/<slug>` and shows the cover if there is one, the category, the correctly pluralized number of photos (« 1 photo », « 3 photos ») and the title. | `AppAlbumCard` |
| RG-SER-03 | An album page shows its title, its category, its correctly pluralized number of photos, its description if there is one, a « Retour aux albums » (back to albums) link and the masonry of its published photos, 48 at most. Tiles on this page have no caption. | `pages/albums/[slug].vue` |
| RG-SER-04 | Without a visible cover, an album page uses its first published photo as its banner. | `pages/albums/[slug].vue` |
| RG-SER-05 | An unknown album returns 404 with the message « Cette série n'existe pas. » (this album does not exist). | `pages/albums/[slug].vue` |
| RG-SER-06 | An album without any published photo shows « Cette série ne contient encore aucune photographie publiée. » (this album has no published photo yet). | `pages/albums/[slug].vue` |
| RG-SER-07 | The legacy address `/gallery/<slug>` redirects with a 301 to `/albums/<slug>`. | `pages/gallery/[slug].vue` |
| RG-SER-08 | The page title is the album title. Its description for search engines is the album description, or failing that « Série photographique <titre>. » (photo series, followed by the title). | `pages/albums/[slug].vue` |

## 14. Lightbox (RG-LBX)

| ID | Rule | Source |
|---|---|---|
| RG-LBX-01 | The lightbox opens on the chosen photo and shows the image with its alternative text, its category if there is one, its title, its description if there is one, and an « i / n » counter. | `AppLightbox` |
| RG-LBX-02 | The previous or next photo is reached with the buttons or the keyboard arrow keys. Navigation wraps around: the first photo comes after the last one, and the last one before the first. | `AppLightbox`, `move()` |
| RG-LBX-03 | The navigation buttons are absent when there is only one photo. | `AppLightbox` |
| RG-LBX-04 | The lightbox closes with the close button, the Escape key or a click outside the photo. A click on the photo, its caption or a control does not close it. | `AppLightbox`, `onClick()` |
| RG-LBX-05 | On opening, focus moves to the close button. It stays trapped while the lightbox is open and returns to where it came from on close. The page does not scroll while the lightbox is open. | `AppLightbox` |
| RG-LBX-06 | The lightbox is an accessible modal dialog: `role="dialog"`, `aria-modal="true"`, labeled « Photographie : <titre> » (photograph, followed by the title). | `AppLightbox` |
| RG-LBX-07 | The photos next to the one displayed are preloaded. | `AppLightbox`, `preloadNeighbours()` |

## 15. Tiles, cards and media (RG-TUI)

| ID | Rule | Source |
|---|---|---|
| RG-TUI-01 | A photo tile is a button labeled « Agrandir : <titre> » (enlarge, followed by the title). It shows the image with its alternative text and, except in the masonry of an album page, a caption made of the category and the title. | `AppPhotoCard` |
| RG-TUI-02 | The first images of a page load immediately, the following ones as scrolling gets close to them: the first one on the home page, the first 3 in the gallery and on an album page, the first 4 on `/albums`. | pages, `AppPhotoCard`, `AppAlbumCard` |
| RG-TUI-03 | The URL of a media file is the public origin of the API followed by the path returned by the API. An empty path gives an empty string; a path without a leading `/` gets one added. | `useApi::mediaUrl` |

## 16. Errors (RG-ERR)

| ID | Rule | Source |
|---|---|---|
| RG-ERR-01 | Any error shows a page in the site's visual identity, with the header, the footer and the skip link, and keeps the real HTTP status code. | `error.vue` |
| RG-ERR-02 | On a 404, the page shows « Cette page n'existe pas. » (this page does not exist) followed by the message provided by the application if there is one, or failing that « Cette adresse ne correspond à aucune page du site. » (this address matches no page of the site). The requested address is never displayed back. | `error.vue` |
| RG-ERR-03 | On any other error, the page shows « Quelque chose s'est mal passé. » (something went wrong) and a fixed message. No technical trace appears in production. | `error.vue` |
| RG-ERR-04 | The error page cannot be indexed. It always offers « Retour à l'accueil » (back to home), and « Voir la galerie » (see the gallery) on a 404 only. These links really leave the error screen. | `error.vue` |
| RG-ERR-05 | An API error is turned into readable text: the validation messages joined together, or failing that the detail, description or title of the error, or failing that « Le service est momentanément indisponible. » (the service is temporarily unavailable). | `useApi::apiErrorMessage` |

## 17. Search engine indexing (RG-IDX)

| ID | Rule | Source |
|---|---|---|
| RG-IDX-01 | `robots.txt` disallows the indexing of `/admin`. | `public/robots.txt` |
| RG-IDX-02 | The title of every page ends with « · LL Studio » and the document language is French. | `nuxt.config.ts` |
| RG-IDX-03 | Back office pages cannot be indexed: `X-Robots-Tag: noindex, nofollow` header and an equivalent `robots` meta tag. They are rendered in the browser only, with no content in the served HTML. | `nuxt.config.ts` (`routeRules`), `layouts/admin.vue`, `pages/admin/login.vue` |

## 18. Back office (RG-ADM)

Rules of iteration 7: access, session and layout, then the dialogs shared by the management screens (RG-ADM-13). The rules of each management screen follow in sections 19, 20 and 22.

| ID | Rule | Source |
|---|---|---|
| RG-ADM-01 | Every page under `/admin`, except `/admin/login`, requires the session of a `ROLE_ADMIN` account. Without a session, the visitor is sent to `/admin/login?redirect=<requested page>`. | `middleware/admin.global.ts` |
| RG-ADM-02 | An authenticated account without `ROLE_ADMIN` is refused: its session is closed at once and the login page shows « Ce compte n'a pas accès à l'administration. » (this account has no access to the administration). | `middleware/admin.global.ts`, `pages/admin/login.vue` |
| RG-ADM-03 | After login, the return parameter is only followed if it points to a back office page other than the login page. Otherwise, the user lands on the `/admin` dashboard. | `useSession::returnPath` |
| RG-ADM-04 | The login form requires the address and the password (« Indiquez votre adresse e-mail. », « Indiquez votre mot de passe. ») and moves focus to the first field to correct. A 401 shows « Adresse e-mail ou mot de passe incorrect. » (incorrect email address or password), without saying which of the two is wrong; a 429 shows the API message; any other error shows « Le service est momentanément indisponible. Réessayez plus tard. » (the service is temporarily unavailable, try again later). After a failure, the address is kept and the password is cleared. | `pages/admin/login.vue` |
| RG-ADM-05 | A session that is already open on the login page leads back to the back office, following RG-ADM-03. | `middleware/admin.global.ts` |
| RG-ADM-06 | The access token is only kept in memory: not in `localStorage`, not in `sessionStorage`, not in a readable cookie. A page reload restores the session through the refresh cookie. Without a session, the API is queried only once. | `useSession` |
| RG-ADM-07 | A back office request rejected with a 401 is replayed once after a refresh. If the refresh fails, the session is forgotten and the user goes back to the login page, which shows « Votre session a expiré. Reconnectez-vous pour reprendre où vous en étiez. » (your session has expired, sign in again to pick up where you left off) and will bring the user back to the page they left. | `useSession::request`, `pages/admin/login.vue` |
| RG-ADM-08 | Several simultaneous requests that need a refresh trigger only one, since the refresh token is single-use. | `useSession::refresh` |
| RG-ADM-09 | Logout revokes the session with the API (RG-AUTH-12), forgets it in the browser even if the API does not respond, and returns to the login page. | `useSession::logout`, `layouts/admin.vue` |
| RG-ADM-10 | Back office pages have their own layout, without the public header and footer: skip link, navigation « Tableau de bord », « Photos », « Albums », « Catégories », « Messages » (dashboard, photos, albums, categories, messages), active section marked with `aria-current` including on its subpages, name of the signed-in account and logout button. From 1024 px upwards, this navigation panel stays open on the side. | `layouts/admin.vue`, `useAdminNavigation` |
| RG-ADM-11 | A form field has a linked label. When in error, it is marked `aria-invalid` and linked to its message through `aria-describedby`. | `AppField` |
| RG-ADM-12 | Below 1024 px, the navigation panel is closed and its links cannot be reached. It opens with the « Ouvrir le menu » (open the menu) button, which exposes its state through `aria-expanded`. Once open, focus moves to « Fermer le menu » (close the menu) and the rest of the page is inert. Escape closes it and returns focus to the button; any link in the panel closes it, including the one for the section currently displayed. | `layouts/admin.vue` |
| RG-ADM-13 | The forms and confirmations that open over a management screen (category form, deletion of a category, an album or a message) are modal dialogs named by their title. On opening, the focus moves to the first field, or to « Annuler » (cancel) in a confirmation, and the rest of the page is inert. Tab and Shift+Tab stay inside, and Escape closes. On close, the focus returns to the button that opened the dialog, or, when the action removed that button with its row, to the message that announces the result. | `AdminDialog`, `utils/focus.ts` |

## 19. Back office, photos (RG-BPH)

Screens of #90 (upload) and #92 (list, publication, deletion, edition).

| ID | Rule | Source |
|---|---|---|
| RG-BPH-01 | On the upload form, the chosen file is checked in the browser as soon as it is selected, against the limits of RG-PHO-05 to RG-PHO-08, with messages that name the limit: « Format non accepté. Formats autorisés : JPEG, PNG et WebP. » (format not accepted), « L'image ne doit pas dépasser 8 Mo (fichier choisi : <poids>). » (the image must not exceed 8 MB), « Le fichier n'est pas une image exploitable ou est endommagé. » (not a usable image), « L'image fait <n> px de large, le minimum est 800 px. » (the image is n px wide, the minimum is 800 px), and the same wording for the height and for the maximums. 8 MB means 8,000,000 bytes and every limit is inclusive. Weights are written the French way: « 46 Ko » under 1 MB, « 1,2 Mo » above. A valid file shows its preview with its name, dimensions and weight. The API remains the real barrier. | `utils/photoFile.ts`, `AdminPhotoForm` |
| RG-BPH-02 | Before any request, the photo form requires the file (on upload only), the title, the alternative text and the category: « Choisissez le fichier de la photo. », « Indiquez le titre de la photo. », « Le texte alternatif est obligatoire pour l'accessibilité. », « Choisissez une catégorie. » (choose the file, give the title, the alternative text is required, choose a category). Each message is written under its field and linked to it, and the focus moves to the first field to fix. A 422 of the API is shown the same way for `imageFile`, `title`, `alt` and `category`, and the alert above the form says « La photo n'a pas été enregistrée : corrigez les champs signalés. » (the photo was not saved, fix the flagged fields). A violation on another property, or any other error, is written in that alert. | `AdminPhotoForm` |
| RG-BPH-03 | An upload sends the file and the fields as `multipart/form-data` to `POST /api/photos`, with the chosen category and visibility. « Publier la photo sur le site » (publish the photo on the site) is checked by default. The title is stored exactly as typed, a title such as « 2024 » included. After the upload, the form is empty again for the next photo, and the confirmation « La photo « <titre> » a été ajoutée. Vous pouvez en ajouter une autre. » (the photo was added, you can add another one) takes the focus. | `pages/admin/photos/new.vue`, `AdminPhotoForm` |
| RG-BPH-04 | `/admin/photos` lists every photo, hidden ones included, 24 per page, with its thumbnail and alternative text, its title, its category, a « Publiée » or « Masquée » badge (published, hidden) and its upload date. The count and the number of pages follow the total of the API. The filters (title contains, category, visibility) are applied on submit, go back to the first page and live in the URL (`?title=`, `?category=`, `?visible=`, `?page=`); they are sent to the API as `title`, `category.slug` and `visible`. The page links keep them, and « Tout afficher » (show all) clears them. | `pages/admin/photos/index.vue` |
| RG-BPH-05 | « Masquer » or « Publier » (hide, publish) on a row sends a `PATCH` of `visible` alone, in `application/merge-patch+json`. The badge and the button label switch in place, the focus stays on the button, and a status message announces « « <titre> » est masquée du site. » or « « <titre> » est publiée sur le site. » (hidden from, published on the site). A hidden photo leaves the public site (RG-VIS-01). | `pages/admin/photos/index.vue` |
| RG-BPH-06 | « Supprimer » (delete) asks for confirmation in a modal dialog, which says that the photo leaves the site and its albums and that its file is erased. The focus starts on « Annuler »; « Annuler » and Escape delete nothing. Confirming sends `DELETE`, reloads the list and moves the focus to the message « « <titre> » a été supprimée. » (was deleted). When the deleted photo was the last one of its page, the previous page is shown. A failure is written inside the dialog. | `pages/admin/photos/index.vue` |
| RG-BPH-07 | `/admin/photos/<id>` opens the photo, even hidden, with its fields filled in. The image is shown but cannot be replaced. Saving checks the fields as in RG-BPH-02, then sends a JSON merge patch of the title, alternative text, description, category and visibility; an emptied description is saved as `null`. The confirmation « Les modifications ont été enregistrées. » (the changes were saved) takes the focus. An unknown photo shows « Cette photo n'existe pas ou a été supprimée. » (this photo does not exist or was deleted). | `pages/admin/photos/[id].vue`, `AdminPhotoForm` |

## 20. Back office, albums and categories (RG-BAL)

Screens of #93. Album order and highlighting (#30) do not exist yet.

| ID | Rule | Source |
|---|---|---|
| RG-BAL-01 | On creation, the slug of a category or an album is suggested from its name or title: accents removed, lowercase, every run of other characters replaced by a single hyphen, no hyphen at either end (« Aurores Boréales » gives `aurores-boreales`). It follows the name until the slug field is typed in. On edition, it never follows, since it appears in public addresses. Before any request, an empty slug gets « Indiquez le slug. » (give the slug) and a malformed one the message of RG-ALB-02. | `utils/admin.ts`, `pages/admin/categories/index.vue`, `pages/admin/albums/[id].vue` |
| RG-BAL-02 | `/admin/categories` lists the categories with their name, slug and number of photos. « Nouvelle catégorie » (new category) and « Modifier » (edit) open the form in a dialog (RG-ADM-13). An empty name gets « Indiquez le nom de la catégorie. » (give the name of the category); a duplicate name or slug refused by the API (RG-CAT-01, RG-CAT-02) is written under its field, and the focus moves to the first field in error. After saving, the dialog closes, the table is updated in place, sorted by name, and « Catégorie « <nom> » créée. » or « Catégorie « <nom> » modifiée. » (created, modified) is announced. | `pages/admin/categories/index.vue` |
| RG-BAL-03 | Deleting a category asks for confirmation. When the API refuses because the category is in use (RG-CAT-04), its message is written in the dialog, which stays open. Otherwise the row disappears and the announcement « Catégorie « <nom> » supprimée. » (deleted) takes the focus. | `pages/admin/categories/index.vue` |
| RG-BAL-04 | The album form requires a title (« Indiquez le titre de l'album. », give the title of the album), a valid slug (RG-BAL-01) and a category (« Un album doit appartenir à une catégorie. », the message of RG-ALB-03), checked before any request, with the focus on the first field in error. A 422 of the API on these fields is written under them; any other error in the alert above the form. | `pages/admin/albums/[id].vue` |
| RG-BAL-05 | The photo picker of the album form offers the whole library, hidden photos included and marked « masquée » (hidden). On edition, it starts from the current photos of the album. The album is saved with the full selection, in JSON-LD on creation and as a JSON merge patch on edition (RG-ALB-05): unchecking a photo takes it out of the album without deleting it, checking one adds it, and the others stay. | `pages/admin/albums/[id].vue`, `utils/admin.ts` (`allMembers`) |
| RG-BAL-06 | The cover menu only offers the selected photos, plus « Aucune : la première photo de l'album » (none: the first photo of the album), saved as no cover. Taking the cover photo out of the selection resets the cover to that choice. | `pages/admin/albums/[id].vue` |
| RG-BAL-07 | `/admin/albums` lists every album, hidden ones included with a « Masqué » badge (hidden). After a creation or an edition, the list announces « Album « <titre> » créé. » or « Album « <titre> » enregistré. » (created, saved). Deleting an album asks for confirmation, says that its photos are kept, then announces « Album « <titre> » supprimé. Ses photos restent dans la photothèque. » (album deleted, its photos stay in the library, RG-ALB-06). | `pages/admin/albums/index.vue` |

## 21. Contact page (RG-CTC)

Page of #91. The rules of the stored message are those of section 7.

| ID | Rule | Source |
|---|---|---|
| RG-CTC-01 | The form asks for a name, an email address, a subject and a message, all required. Before sending, the values are trimmed and checked with the rules of RG-MSG-02: « Merci d'indiquer votre nom. », « Merci d'indiquer votre adresse e-mail. », « Cette adresse e-mail n'est pas valide. Exemple : prenom@exemple.fr » (the domain must contain a dot, as for the API), « Merci d'indiquer un sujet. », « Le message ne peut pas être vide. », « Le message doit compter au moins 10 caractères (actuellement <n>). » (at least 10 characters, currently n), and « <max> caractères au maximum (actuellement <n>). » (at most max characters) over 100, 180, 150 and 5000 characters. Lengths are counted in characters, an emoji counting as one. Each message is linked to its field, the focus moves to the first field in error, and nothing is sent. | `utils/contactMessage.ts`, `pages/contact.vue` |
| RG-CTC-02 | The message is sent in JSON-LD to `POST /api/contact_messages`. A 422 is written under the fields concerned, with the focus on the first one. A network failure, a 429 (RG-MSG-06) and any other error each show their own message in the alert above the button: « Le message n'a pas pu partir : la connexion au serveur a échoué. [...] » (the message could not leave, the connection failed), the message of the API for the 429, and « Le service est momentanément indisponible. Réessayez dans quelques minutes : votre saisie est conservée. » (the service is temporarily unavailable, your input is kept). The input is never cleared after a failure. | `pages/contact.vue`, `useSendContactMessage` |
| RG-CTC-03 | Once the message is stored, the confirmation « Message envoyé » (message sent) replaces the form and takes the focus. « Écrire un autre message » (write another message) brings back an empty form, with the focus on « Nom ». | `pages/contact.vue` |
| RG-CTC-04 | The form holds a trap field, `website`, out of sight, out of the keyboard order (`tabindex="-1"`) and hidden from assistive technologies. A submission that fills it sends nothing and shows the normal confirmation. | `pages/contact.vue` |

## 22. Back office, inbox (RG-BMS)

Screen of #94 and #97.

| ID | Rule | Source |
|---|---|---|
| RG-BMS-01 | `/admin/messages` lists the contact messages from newest to oldest, 25 per page, with « Page précédente », « Page X sur Y » and « Page suivante » (previous page, page X of Y, next page). An unread message carries a dot and the hidden prefix « Non lu, » (unread) for screen readers. The « Tous » and « Non lus » filter (all, unread) sends `read=false` to the API and marks the active choice with `aria-current`. The filter, the page and the open message live in the URL (`?read=false&page=2&message=12`), and the page links keep the filter. | `pages/admin/messages/index.vue` |
| RG-BMS-02 | Opening a message shows its sender, date, address, subject and text, and moves the focus to its heading. Opening an unread message marks it as read, with a `PATCH` of `{ "read": true }` in `application/merge-patch+json`; a failed marking does not prevent reading it. « Marquer comme non lu » (mark as unread) sends `{ "read": false }` and announces « Message marqué comme non lu. »; « Marquer comme lu » does the reverse. | `pages/admin/messages/index.vue` |
| RG-BMS-03 | The number of unread messages, the `totalItems` of `GET /api/contact_messages?read=false&itemsPerPage=1`, is shown as a badge on the « Messages » link of the navigation, whose accessible name becomes « Messages 2 non lus » (2 unread), on the Messages card of the dashboard (« 2 messages non lus », « 1 message non lu », « Aucun message non lu ») and under the inbox title. Every marking and every deletion refreshes it without reloading the page; a failed refresh keeps the last known value. | `useUnreadMessages`, `layouts/admin.vue`, `pages/admin/index.vue` |
| RG-BMS-04 | « Supprimer » opens the confirmation « Supprimer ce message ? » (delete this message, RG-ADM-13), with the focus on « Annuler ». Cancelling deletes nothing. Confirming sends `DELETE`, closes the dialog, reloads the list with its filter and announces « Message supprimé. » (message deleted); a 404 counts as already deleted. Any other failure keeps the dialog open with « La suppression a échoué. Réessayez dans un instant. » (the deletion failed), an error cleared when the dialog is opened again. | `pages/admin/messages/index.vue` |
| RG-BMS-05 | A message that cannot be found (`?message=<unknown id>`) shows « Ce message est introuvable : il a peut-être été supprimé. » (this message cannot be found); any other failure « Le message n'a pas pu être ouvert. Réessayez dans un instant. » (the message could not be opened). | `pages/admin/messages/index.vue` |
| RG-BMS-06 | « Répondre par e-mail » (reply by email) is a `mailto:` link to the sender with the subject « Re: <sujet> ». The address typed by the visitor is percent-encoded, except for the `@`, so that the link only ever targets that address. | `pages/admin/messages/index.vue` |
| RG-BMS-07 | Below 1024 px, the list and the open message are never shown together: opening a message hides the list, and « Retour à la liste » (back to the list) brings it back. | `pages/admin/messages/index.vue` |

---

## 23. Points pending decision (RG-Q)

Observed behaviors whose intent has not been established. The corresponding tests stay **pending** until a decision is made, so as not to lock in a defect.

| ID | Observation | Question |
|---|---|---|
| RG-Q-01 | Deleting a category that is still in use hit a database constraint and answered 500. | **Decided on 14 December 2026** (#88, PR #89): 409 with a French message, see RG-CAT-04. |
| RG-Q-02 | The image file of a hidden photo can still be downloaded through its direct URL, while the photo itself returns 404. | Should the files be protected? |
| RG-Q-03 | The author (`owner`) of a photo or an album is exposed to anonymous visitors as an IRI `/api/users/<id>`. | Should it be removed from the public views? |
| RG-Q-04 | The filters of the gallery and of `/albums` offer every category, including empty ones, and the gallery has no empty state (issue #24). | Hide empty categories, or provide an empty state? |
| RG-Q-05 | The API description announces 20 items per page and a plain JSON format. In reality, page sizes are set per resource and `Accept: application/json` is rejected. | Fix the documentation or the configuration? |
| RG-Q-06 | Album and category slugs are not generated from the title: they must be typed in. | Should they be generated automatically? **Partly answered on 14 December 2026** (#93): the back office suggests them (RG-BAL-01), the API still requires them. |
| RG-Q-07 | An album created through the API has no author, unlike a photo. | Should it have one? |
| RG-Q-08 | A non-admin account cannot create anything, but can edit what it owns. With a single administrator, the notion of owner serves no purpose today. | Is the multi-author model intended? |
| RG-Q-09 | An administrator can delete their own account, including the last administrator. | Should this be forbidden? |
| RG-Q-10 | Sending a message had neither rate limiting nor bot protection. | **Decided on 14 December 2026** (#41, PR #91): 5 messages per hour and per address (RG-MSG-06) and a trap field (RG-CTC-04), without a CAPTCHA. |
| RG-Q-11 | The cover of an album can be a hidden photo or a photo that does not belong to the album. | Should validation reject it? |
| RG-Q-12 | « Albums en vedette » (featured albums) shows the 4 most recent albums, with no notion of featuring (issue #30). | Is this accepted as a temporary behavior? |

## 24. Out of scope

Not covered here, because they do not exist yet: album order and highlighting (#30), replying from the back office and email notifications of new messages (they need a mail service), the legal notice (#43) and internationalization (#50). Their rules will be added to this document as the iterations progress.
