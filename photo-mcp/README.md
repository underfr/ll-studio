# LL Studio photo MCP server

Local [MCP](https://modelcontextprotocol.io) server to sort a large photo library (hundreds of gigabytes) and publish the best photos on the LL Studio site, as WebP files with a title, an alternative text and a description.

The server does the heavy, mechanical work on the machine: it indexes the folders, measures each photo, spots exact copies, bursts and blurry shots, draws contact sheets, converts to WebP and calls the API. The judgment stays with the MCP client: **Claude looks at the contact sheets and previews**, proposes what to keep and writes the texts, and the user approves before anything is published. No model is called by the server and no API key is needed.

## Contents

- [How it works](#how-it-works)
- [Requirements](#requirements)
- [Installation](#installation)
- [Configuration](#configuration)
- [Connecting a client](#connecting-a-client)
- [Workflow](#workflow)
- [Tools and prompts](#tools-and-prompts)
- [Measures and flags](#measures-and-flags)
- [Export to WebP](#export-to-webp)
- [Publication](#publication)
- [Command line](#command-line)
- [Safety](#safety)
- [Development](#development)

## How it works

```mermaid
flowchart LR
    client([MCP client<br/>Claude Code, Claude Desktop,<br/>MCP Inspector])
    subgraph local [This machine]
        server["photo-mcp<br/>stdio server"]
        catalog[("catalog.sqlite")]
        originals["original photos<br/>read only"]
        exports["WebP exports"]
    end
    api["LL Studio API<br/>/api/photos, /api/albums"]

    client -- "tools, prompts" --> server
    server -- "contact sheets, previews (JPEG)" --> client
    server --> catalog
    originals -- "scan, previews" --> server
    server -- "export" --> exports
    server -- "upload with an admin JWT" --> api
```

Each photo goes through stages, computed from what is recorded in the catalog:

| Stage | Meaning |
|---|---|
| `new` | indexed, not reviewed yet |
| `selected` | kept by the user |
| `rejected` | left out |
| `described` | title, alternative text and category written |
| `exported` | WebP file ready |
| `uploaded` | published on the site |

## Requirements

- **Node.js 24** or later, and **pnpm 10** (the version of the CI).
- Photo formats read: **JPEG, PNG, TIFF, WebP and AVIF**. RAW files (`.cr2`, `.nef`, `.arw`, `.dng`, ...) and HEIC files are counted during a scan but not read: export them to JPEG or TIFF first with the camera software.

## Installation

From the `photo-mcp` folder:

```bash
pnpm install
pnpm build
cp .env.example .env
```

Then edit `.env`: at least `PHOTO_MCP_ROOTS`, and the administrator account to publish (see below).

## Configuration

Settings come from environment variables. `photo-mcp/.env` is loaded first when it exists; a variable already set in the environment wins. The file is ignored by git: the password never goes through the repository.

| Variable | Default | Role |
|---|---|---|
| `PHOTO_MCP_ROOTS` | none | folders the server may read, separated by `;`; a scan elsewhere is refused |
| `PHOTO_MCP_DATA_DIR` | `~/.ll-studio-photo-mcp` | folder of `catalog.sqlite` |
| `PHOTO_MCP_EXPORT_DIR` | `<data dir>/export` | folder of the WebP files, one subfolder per year |
| `PHOTO_MCP_MAX_EDGE` | `2560` | longest edge of an export, 800 to 8000 pixels |
| `PHOTO_MCP_WEBP_QUALITY` | `82` | WebP quality, 50 to 100 |
| `PHOTO_MCP_BURST_SECONDS` | `3` | largest gap between two shots of a burst |
| `PHOTO_MCP_SIMILAR_DISTANCE` | `10` | largest difference (in bits, out of 64) between the perceptual hashes of two shots of a burst |
| `PHOTO_MCP_BLUR_THRESHOLD` | `60` | sharpness under which a photo is flagged as blurry |
| `PHOTO_MCP_DEFAULT_VISIBLE` | `true` | visibility of a published photo when its metadata does not say |
| `LL_STUDIO_API_URL` | `http://localhost:8000` | API, without `/api` |
| `LL_STUDIO_ADMIN_EMAIL` | none | administrator account used to publish |
| `LL_STUDIO_ADMIN_PASSWORD` | none | its password |

`node dist/cli.js config` prints the configuration in use, password masked.

With a large library, put the data and export folders on a disk with free space, and keep in mind that the first scan reads every file once: on a hard disk, its speed is the limit.

## Connecting a client

The server speaks MCP over stdio: the client starts it with `node dist/index.js`. Build it first (`pnpm build`).

**Claude Code.** The repository root holds a `.mcp.json` that declares the server as `ll-studio-photos`. Start Claude Code from the repository root and approve the server when asked.

**Claude Desktop.** Add the server to `claude_desktop_config.json` (menu Settings, Developer, Edit config), with the absolute path of your checkout:

```json
{
  "mcpServers": {
    "ll-studio-photos": {
      "command": "node",
      "args": ["C:\\path\\to\\ll-studio\\photo-mcp\\dist\\index.js"]
    }
  }
}
```

**MCP Inspector.** To try the tools by hand, with the inspector installed (`npm install -g @modelcontextprotocol/inspector`):

```bash
pnpm inspect                                                  # web interface
mcp-inspector --cli node dist/index.js --method tools/list    # command line
mcp-inspector --cli node dist/index.js --method tools/call --tool-name get_catalog_summary
```

## Workflow

The server gives these steps to the client when it connects, and the `sort_photos` and `describe_photos` prompts start them.

1. **Index.** `scan_folder` on a folder inside the roots. The scan runs in the background; `get_scan_status` follows it, `cancel_scan` stops it. A scan skips the files already measured and unchanged, so a stopped scan resumes where it was.
   Hidden files and folders are skipped, such as the `._*` files macOS leaves next to photos copied to a Windows disk.
2. **Look.** `get_catalog_summary` gives the counts by stage, flag, year and folder. `get_contact_sheet` shows up to 48 thumbnails in one image, numbered with the photo ids; `get_photo_preview` shows one photo larger, with its EXIF data. By default only the best shot of each burst is shown, and exact copies are left out.
3. **Sort.** `set_photo_status` selects or rejects up to 500 photos at once.
4. **Describe.** `list_site_taxonomy` reads the categories and albums of the site; `set_photo_metadata` records the title, alternative text, description, category and albums of a photo. The texts are in French, like the site; the server's instructions give the writing rules.
5. **Export.** `export_webp` converts the described photos. Optional: the next step exports what it needs.
6. **Publish.** `upload_photos` runs as a dry run by default and lists what would be sent. The client must show that plan and wait for the user's explicit agreement before calling it again with `dryRun: false`.

## Tools and prompts

| Tool | Effect |
|---|---|
| `scan_folder` | starts indexing a folder (`rescan` to measure everything again) |
| `get_scan_status` | progress of the current or last scan |
| `cancel_scan` | stops the scan; what was measured is kept |
| `get_catalog_summary` | counts by stage, flag, year and folder, settings in use |
| `list_photos` | one line per photo, filtered and sorted by date, sharpness or path |
| `get_contact_sheet` | grid of thumbnails (2 to 8 columns, tiles of 128 to 384 px) with a legend |
| `get_photo_preview` | one photo, 256 to 1568 px, with its details |
| `set_photo_status` | marks photos `new`, `selected` or `rejected` |
| `set_photo_metadata` | title (120 characters at most), alternative text (300), description (2000), category, up to 10 albums, visibility |
| `list_site_taxonomy` | categories and albums of the site, with their slugs |
| `create_album` | creates an album on the site (only once the user agrees) |
| `export_webp` | converts described photos to WebP (20 by default, 100 at most) |
| `upload_photos` | publishes photos and adds them to their albums (dry run by default; 10 by default, 50 at most) |
| `regroup_catalog` | computes copies and bursts again, for example after a change of settings |

`list_photos` and `get_contact_sheet` share the same filters: `photoIds`, `stage`, `flag`, `folder` (subfolders included), `from` and `to` (capture dates, both included), `groupId`, `bestOnly` and `minSharpness`.

| Prompt | Use |
|---|---|
| `sort_photos` | review a folder (optional `folder` argument) and propose what to keep |
| `describe_photos` | write the texts of the next selected photos (`count`, 10 by default) |

## Measures and flags

Each readable photo is read once per scan. The scan records:

- its **SHA-256**, to find exact copies whatever their name or folder;
- its **capture date** and camera settings from the EXIF data, or the date of the file when there is none;
- its **dimensions** once the EXIF orientation is applied;
- a **sharpness** score (variance of the Laplacian on a 512 px copy);
- its **brightness** and the shares of nearly black and nearly white pixels;
- a 64-bit **perceptual hash** (difference hash), close for two shots that look alike.

Shots taken a few seconds apart whose hashes are close form a **burst**; the sharpest shot of the burst (then the largest, then the first) is its best one.

| Flag | Meaning |
|---|---|
| `duplicate` | exact copy of a photo indexed earlier |
| `similar` | shot of a burst that is not its best one |
| `best_of_group` | best shot of its burst |
| `blurry` | sharpness under `PHOTO_MCP_BLUR_THRESHOLD` |
| `too_small` | smaller than the 800 × 600 pixels the site accepts |
| `dark` | very dark on average |
| `overexposed` | more than 15 % of nearly white pixels |
| `unreadable` | file that could not be decoded |
| `no_date` | no capture date in the EXIF data |

The flags are hints for the review, never decisions: a dark or blurry photo can be intentional.

## Export to WebP

An export is oriented, converted to sRGB, resized so that its longest edge is at most `PHOTO_MCP_MAX_EDGE` (never enlarged) and encoded in WebP. Every metadata is removed, **GPS position included**. The export respects the limits of the API: at least 800 × 600 pixels, at most 8000 pixels per edge and 8 MB; when a file would be too heavy, the quality is lowered step by step, then the size. Files are named `<id>-<slug of the title>.webp`, in one folder per year, and written atomically.

## Publication

`upload_photos` logs in with `LL_STUDIO_ADMIN_EMAIL` and `LL_STUDIO_ADMIN_PASSWORD` (`POST /api/login`), then for each photo:

1. exports it when needed;
2. sends it to `POST /api/photos` in `multipart/form-data`, with its title, alternative text, description, category and visibility;
3. once the batch is sent, adds the photos to their albums (`PATCH /api/albums/{id}`), keeping the photos already in them.

The batch stops at the first error that would repeat for every photo (API unreachable, refused login, too many attempts). A photo already published is never sent twice, and its texts can no longer be changed from the server: edit it in the back office.

## Command line

For long batches, the same work is available without a client, from the `photo-mcp` folder:

```bash
node dist/cli.js scan "D:\Photos\2024"        # index; Ctrl+C stops, the next run resumes
node dist/cli.js summary                      # counts, in JSON
node dist/cli.js export --limit 200           # export described photos
node dist/cli.js upload --limit 20            # dry run: shows the plan
node dist/cli.js upload --limit 20 --yes      # publishes
node dist/cli.js config                       # configuration in use
```

## Safety

- **The originals are never modified, moved or deleted**: the server only reads them.
- Scans are limited to the folders of `PHOTO_MCP_ROOTS`; previews and exports only read the files a scan has indexed.
- The exports carry no EXIF data, so no GPS position reaches the site.
- Publication is a dry run unless explicitly asked; the server's instructions ask the client to get the user's agreement first.
- The password is read from the environment only. It is never logged, returned by a tool or shown by `config`, and the server never repeats an error message of the login, which could contain the e-mail address.

## Development

```bash
pnpm typecheck   # TypeScript, sources and tests
pnpm test        # Vitest: analysis, grouping, catalog, scan, export, API client, MCP server
pnpm build       # compiles to dist/
```

The tests build their photos with sharp in a temporary folder and replace the API with an in-memory fake; the server test talks to the server through the MCP protocol with an in-memory transport. The CI runs the type check, the tests, the build and the dependency audit on every push.

| File | Role |
|---|---|
| `src/index.ts` | entry point of the MCP server (stdio) |
| `src/cli.ts` | command line |
| `src/server.ts` | tools, prompts and instructions |
| `src/workflow.ts` | background scans, export and publication of a batch |
| `src/scanner.ts` | walk through the folders and measure of each file |
| `src/analysis.ts` | hashes, EXIF data, sharpness, exposure |
| `src/grouping.ts` | exact copies and bursts |
| `src/catalog.ts` | SQLite catalog (`node:sqlite`) |
| `src/preview.ts` | previews and contact sheets |
| `src/exporter.ts` | WebP export |
| `src/api.ts` | client of the LL Studio API |
| `src/config.ts` | settings |
