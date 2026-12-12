/**
 * MCP server of the photo workflow. The tools follow the order of the work:
 * scan a folder, review the photos on contact sheets and previews, describe
 * the selected ones, export them to WebP and upload them to LL Studio.
 *
 * The model looks at the photos through the image content of the tools: the
 * server never calls a model itself.
 */
import { readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import * as z from 'zod';

import { LlStudioApi } from './api.js';
import {
  Catalog,
  PHOTO_FLAGS,
  PHOTO_STAGES,
  PHOTO_STATUSES,
  type PhotoFilter,
  type PhotoRecord,
} from './catalog.js';
import { isInsideRoots, PACKAGE_ROOT, type Config } from './config.js';
import { slugify } from './exporter.js';
import { renderContactSheet, renderPreview } from './preview.js';
import { regroup } from './scanner.js';
import { exportPhotos, ScanManager, uploadPhotos, type Context } from './workflow.js';

/** Version of the package, shown to the MCP clients. */
const VERSION = (JSON.parse(readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8')) as { version: string })
  .version;

/** Pattern of a slug on the site. */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Guidelines for the texts written for the site, shared by the instructions and a prompt. */
export const WRITING_GUIDELINES = `Texts written for the site are in French: LL Studio is a French photographer's portfolio.
- title: short and evocative (ideally under 60 characters, 120 at most), sentence case, no file name, no camera jargon.
- alt: what a blind visitor needs to picture the photo, factual, one sentence (ideally under 150 characters); never start with "Photo de" or "Image de".
- description: optional, one to three sentences of context. Only state a place, an event, a person or a vehicle model when it is visible or supported by the GPS position, the folder name or the date; when unsure, leave it out rather than invent.
- category: one of the slugs given by list_site_taxonomy.
- albums: group photos of the same event, place or day; only create an album with create_album once the user agrees.`;

/** Instructions given to the MCP clients when they connect. */
const INSTRUCTIONS = `LL Studio photo workflow: sort a large local photo library and publish the best photos as WebP on the LL Studio site.

Workflow:
1. scan_folder on a folder inside the allowed roots, then poll get_scan_status. Scans skip unchanged files, so they can be resumed.
2. get_catalog_summary for an overview, then review with get_contact_sheet (many thumbnails at once, cheap) and get_photo_preview (one photo, larger). By default only the best shot of each burst is shown and exact copies are left out.
3. set_photo_status to select or reject photos in bulk.
4. list_site_taxonomy, then set_photo_metadata on each selected photo.
5. upload_photos with dryRun true, show the plan to the user, and only call it with dryRun false once the user explicitly agrees. Uploading publishes photos on a public website.

The originals are never modified, moved or deleted. Exports strip all EXIF data, GPS position included.

${WRITING_GUIDELINES}`;

/**
 * Builds the context of the server: catalog and API client.
 *
 * @param config Configuration.
 * @returns The context.
 */
export function createContext(config: Config): Context {
  return {
    config,
    catalog: Catalog.open(path.join(config.dataDir, 'catalog.sqlite'), { blurThreshold: config.blurThreshold }),
    api: new LlStudioApi(config.api),
  };
}

/**
 * Creates the MCP server and registers its tools and prompts.
 *
 * @param context Configuration, catalog and API client.
 * @param scans Background scans; a new manager by default.
 * @returns The server, not connected yet.
 */
export function createServer(context: Context, scans: ScanManager = new ScanManager(context)): McpServer {
  const { catalog, config, api } = context;
  const server = new McpServer(
    { name: 'll-studio-photos', title: 'LL Studio photos', version: VERSION },
    { instructions: INSTRUCTIONS },
  );

  const filterShape = {
    stage: z.enum(PHOTO_STAGES).optional().describe('Workflow stage.'),
    flag: z.enum(PHOTO_FLAGS).optional().describe('Remark computed by the scan.'),
    folder: z.string().optional().describe('Folder; its subfolders are included.'),
    from: z.iso.date().optional().describe('First capture day, YYYY-MM-DD, included.'),
    to: z.iso.date().optional().describe('Last capture day, YYYY-MM-DD, included.'),
    groupId: z.number().int().optional().describe('Burst group.'),
    bestOnly: z.boolean().optional().describe('Leave out exact copies, non-best shots of bursts and unreadable files.'),
    minSharpness: z.number().optional().describe('Smallest sharpness score.'),
  };

  server.registerTool(
    'scan_folder',
    {
      title: 'Scan a photo folder',
      description:
        'Starts indexing a folder and its subfolders in the background: content hash, EXIF data, sharpness, ' +
        'exposure and perceptual hash of every JPEG, PNG, TIFF, WebP and AVIF file, then groups exact copies and ' +
        'bursts. RAW and HEIC files are counted but not read. Unchanged files are skipped. Follow with get_scan_status.',
      inputSchema: {
        path: z.string().min(1).describe('Absolute path of a folder inside the allowed roots.'),
        rescan: z.boolean().optional().describe('Measure unchanged files again.'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ path: folder, rescan }) => {
      if (config.roots.length === 0) {
        return failure(
          'No photo folder is allowed yet. Set PHOTO_MCP_ROOTS in photo-mcp/.env (folders separated by semicolons), then restart the server.',
        );
      }
      const resolved = path.resolve(folder);
      if (!isInsideRoots(resolved, config.roots)) {
        return failure(`${resolved} is outside the allowed roots: ${config.roots.join('; ')}.`);
      }
      const details = await stat(resolved).catch(() => null);
      if (!details?.isDirectory()) {
        return failure(`${resolved} is not a folder.`);
      }
      try {
        scans.start(resolved, rescan ?? false);
      } catch (error) {
        return failure(errorMessage(error));
      }
      return success(`Scan of ${resolved} started. Call get_scan_status to follow it.`);
    },
  );

  server.registerTool(
    'get_scan_status',
    {
      title: 'Scan progress',
      description: 'Progress of the running scan, or result of the last one.',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const progress = scans.status();
      if (progress === null) {
        return success('No scan was started since the server started.');
      }
      const elapsed = ((progress.finishedAt ? Date.parse(progress.finishedAt) : Date.now()) - Date.parse(progress.startedAt)) / 1000;
      const done = progress.analyzed + progress.unchanged + progress.failed;
      const lines = [
        `Scan of ${progress.root}: ${progress.state}.`,
        `${done} of ${progress.discovered} images handled (${progress.analyzed} measured, ${progress.unchanged} unchanged, ${progress.failed} unreadable).`,
        `${formatBytes(progress.bytesRead)} read in ${Math.round(elapsed)} s.`,
      ];
      if (progress.unsupported > 0) {
        lines.push(
          `${progress.unsupported} RAW or HEIC files were not read, e.g. ${progress.unsupportedExamples.join(', ')}.`,
        );
      }
      if (progress.currentFile) lines.push(`Current file: ${progress.currentFile}`);
      if (progress.error) lines.push(`Error: ${progress.error}`);
      return success(lines.join('\n'));
    },
  );

  server.registerTool(
    'cancel_scan',
    {
      title: 'Stop the scan',
      description: 'Stops the running scan. What was measured stays in the catalog and is skipped next time.',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () => success(scans.cancel() ? 'The scan is stopping.' : 'No scan is running.'),
  );

  server.registerTool(
    'get_catalog_summary',
    {
      title: 'Catalog overview',
      description: 'Counts of the catalog by stage, flag, year and folder, with the configured folders.',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const summary = catalog.summary();
      const lines = [
        `${summary.total} photos, ${formatBytes(summary.totalBytes)} of originals.`,
        `By stage: ${formatCounts(summary.byStage)}.`,
        `By flag: ${formatCounts(summary.byFlag)}.`,
        `By year: ${summary.byYear.map((item) => `${item.year} ${item.count}`).join(', ') || 'none'}.`,
        'Largest folders:',
        ...summary.topFolders.map((item) => `- ${item.folder}: ${item.count}`),
        `Allowed roots: ${config.roots.join('; ') || 'none (set PHOTO_MCP_ROOTS)'}.`,
        `Exports go to ${config.exportDir}, ${config.maxEdge} px long edge, WebP quality ${config.webpQuality}.`,
      ];
      return success(lines.join('\n'));
    },
  );

  server.registerTool(
    'list_photos',
    {
      title: 'List photos',
      description:
        'Lists photos of the catalog with their date, size, sharpness, flags and stage, one line each. ' +
        'Use it to find ids; use get_contact_sheet to look at them.',
      inputSchema: {
        ...filterShape,
        sort: z.enum(['date', 'sharpness', 'path']).optional().describe('Order; by capture date by default.'),
        limit: z.number().int().min(1).max(200).optional().describe('Page size, 50 by default.'),
        offset: z.number().int().min(0).optional().describe('Number of photos to skip.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (input) => {
      const filter: PhotoFilter = { ...input, limit: input.limit ?? 50 };
      const photos = catalog.list(filter);
      const total = catalog.count(filter);
      const offset = input.offset ?? 0;
      if (photos.length === 0) {
        return success(`No photo matches (${total} in total for this filter).`);
      }
      return success(
        [
          `Photos ${offset + 1} to ${offset + photos.length} of ${total}:`,
          ...photos.map((photo) => describeLine(photo, catalog.flagsOf(photo))),
        ].join('\n'),
      );
    },
  );

  server.registerTool(
    'get_contact_sheet',
    {
      title: 'Contact sheet',
      description:
        'Shows many photos at once as a grid of thumbnails labelled with their ids, with a legend. Give photoIds, ' +
        'or filter criteria. Without either, shows the next new photos, best shot of each burst only. ' +
        'Page with offset.',
      inputSchema: {
        photoIds: z.array(z.number().int()).min(1).max(48).optional().describe('Photos to show, in order.'),
        ...filterShape,
        limit: z.number().int().min(1).max(48).optional().describe('Number of photos, 24 by default.'),
        offset: z.number().int().min(0).optional().describe('Number of photos to skip.'),
        columns: z.number().int().min(2).max(8).optional().describe('Columns of the grid, 6 by default.'),
        tileSize: z.number().int().min(128).max(384).optional().describe('Size of a thumbnail in pixels, 224 by default.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (input) => {
      const { photoIds, limit, offset, columns, tileSize, ...criteria } = input;
      const hasCriteria = Object.values(criteria).some((value) => value !== undefined);
      const filter: PhotoFilter = photoIds
        ? { ids: photoIds, limit: photoIds.length }
        : { ...(hasCriteria ? criteria : { stage: 'new' as const, bestOnly: true }), limit: limit ?? 24, offset };
      let photos = catalog.list(filter);
      if (photoIds) {
        const order = new Map(photoIds.map((id, index) => [id, index]));
        photos = photos.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
      }
      if (photos.length === 0) {
        return success('No photo matches.');
      }
      const sheet = await renderContactSheet(photos, { columns: columns ?? 6, tile: tileSize ?? 224 });
      const byId = new Map(photos.map((photo) => [photo.id, photo]));
      const legend = sheet.cells.map((cell) => {
        const photo = byId.get(cell.id)!;
        return `${cell.position}. ${describeLine(photo, catalog.flagsOf(photo))}`;
      });
      const total = photoIds ? photos.length : catalog.count(filter);
      return {
        content: [
          { type: 'image', data: sheet.image.toString('base64'), mimeType: 'image/jpeg' },
          {
            type: 'text',
            text: [
              `${photos.length} photos (${total} match), left to right then top to bottom:`,
              ...legend,
            ].join('\n'),
          },
        ],
      };
    },
  );

  server.registerTool(
    'get_photo_preview',
    {
      title: 'Photo preview',
      description:
        'Shows one photo larger, with its EXIF data, measurements, flags, burst and the metadata already written.',
      inputSchema: {
        photoId: z.number().int().describe('Id of the photo.'),
        size: z.number().int().min(256).max(1568).optional().describe('Longest edge in pixels, 1024 by default.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ photoId, size }) => {
      const photo = catalog.get(photoId);
      if (!photo) {
        return failure(`No photo has the id ${photoId}.`);
      }
      let image: Buffer;
      try {
        image = await renderPreview(photo.path, size ?? 1024);
      } catch (error) {
        return failure(`The photo #${photoId} cannot be read: ${errorMessage(error)}`);
      }
      const siblings = photo.groupId === null ? [] : catalog.list({ groupId: photo.groupId, limit: 100 });
      return {
        content: [
          { type: 'image', data: image.toString('base64'), mimeType: 'image/jpeg' },
          { type: 'text', text: describeDetails(photo, catalog.flagsOf(photo), siblings) },
        ],
      };
    },
  );

  server.registerTool(
    'set_photo_status',
    {
      title: 'Select or reject photos',
      description:
        'Sets the sorting decision of photos: selected (to describe and publish), rejected, or new (undecided). ' +
        'Rejecting never deletes a file.',
      inputSchema: {
        photoIds: z.array(z.number().int()).min(1).max(500).describe('Photos to update.'),
        status: z.enum(PHOTO_STATUSES).describe('New decision.'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ photoIds, status }) => {
      const changed = catalog.setStatus(photoIds, status);
      const online = catalog.list({ ids: photoIds, stage: 'uploaded', limit: photoIds.length }).map((photo) => photo.id);
      const lines = [`${changed} of ${photoIds.length} photos set to ${status}.`];
      if (online.length > 0 && status === 'rejected') {
        lines.push(`Already online, so still published on the site: ${online.map((id) => `#${id}`).join(', ')}.`);
      }
      return success(lines.join('\n'));
    },
  );

  server.registerTool(
    'set_photo_metadata',
    {
      title: 'Describe a photo',
      description:
        'Records the title, alternative text, description, category and albums of a photo for the site, in French. ' +
        'The photo becomes selected. Category and album slugs come from list_site_taxonomy.',
      inputSchema: {
        photoId: z.number().int().describe('Id of the photo.'),
        title: z.string().trim().min(1).max(120).describe('Title shown on the site, in French.'),
        alt: z.string().trim().min(1).max(300).describe('Alternative text for screen readers, in French.'),
        description: z.string().trim().max(2000).optional().describe('Optional context, in French.'),
        category: z.string().regex(SLUG).describe('Slug of the category.'),
        albums: z.array(z.string().regex(SLUG)).max(10).optional().describe('Slugs of the albums.'),
        visible: z.boolean().optional().describe('Publish as visible; the configured default when absent.'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ photoId, title, alt, description, category, albums, visible }) => {
      const photo = catalog.get(photoId);
      if (!photo) {
        return failure(`No photo has the id ${photoId}.`);
      }
      if (photo.remoteId !== null) {
        return failure(`The photo #${photoId} is already online (${photo.remoteIri}): edit it in the back office.`);
      }
      catalog.setMetadata(photoId, {
        title,
        alt,
        description: description || null,
        categorySlug: category,
        albumSlugs: [...new Set(albums ?? [])],
        visible: visible ?? null,
      });
      return success(`Photo #${photoId} described: "${title}" in ${category}.`);
    },
  );

  server.registerTool(
    'list_site_taxonomy',
    {
      title: 'Categories and albums of the site',
      description: 'Reads the categories and albums of the LL Studio site, with their slugs.',
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => {
      try {
        const [categories, albums] = await Promise.all([api.listCategories(), api.listAlbums()]);
        return success(
          [
            `Categories (${categories.length}):`,
            ...categories.map((category) => `- ${category.slug}: ${category.name}`),
            `Albums (${albums.length}):`,
            ...albums.map((album) => `- ${album.slug}: ${album.title}${album.visible ? '' : ' (hidden)'}`),
          ].join('\n'),
        );
      } catch (error) {
        return failure(errorMessage(error));
      }
    },
  );

  server.registerTool(
    'create_album',
    {
      title: 'Create an album',
      description: 'Creates an album on the LL Studio site. Ask the user before creating one.',
      inputSchema: {
        title: z.string().trim().min(1).max(120).describe('Title of the album, in French.'),
        slug: z.string().regex(SLUG).max(140).optional().describe('Slug of its URL; derived from the title when absent.'),
        description: z.string().trim().max(2000).optional().describe('Optional description, in French.'),
        category: z.string().regex(SLUG).optional().describe('Slug of its category.'),
        visible: z.boolean().optional().describe('Visible on the site, true by default.'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ title, slug, description, category, visible }) => {
      try {
        let categoryIri: string | null = null;
        if (category) {
          const found = (await api.listCategories()).find((item) => item.slug === category);
          if (!found) {
            return failure(`Unknown category "${category}".`);
          }
          categoryIri = found.iri;
        }
        const album = await api.createAlbum({
          title,
          slug: slug ?? slugify(title).slice(0, 140),
          description: description || null,
          visible: visible ?? true,
          categoryIri,
        });
        return success(`Album "${album.title}" created with the slug ${album.slug}.`);
      } catch (error) {
        return failure(errorMessage(error));
      }
    },
  );

  server.registerTool(
    'export_webp',
    {
      title: 'Export to WebP',
      description:
        'Converts described photos to WebP in the export folder: oriented, sRGB, resized, all metadata removed, ' +
        'within the limits of the site. Without photoIds, takes the described photos not exported yet.',
      inputSchema: {
        photoIds: z.array(z.number().int()).min(1).max(100).optional().describe('Photos to export.'),
        limit: z.number().int().min(1).max(100).optional().describe('How many to take without photoIds, 20 by default.'),
        force: z.boolean().optional().describe('Export again photos already exported.'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ photoIds, limit, force }) => {
      const summary = await exportPhotos(context, { ids: photoIds, limit: limit ?? 20, force: force ?? false });
      const lines = [
        `${summary.exported.length} exported, ${summary.skipped.length} skipped, ${summary.failed.length} failed; ${summary.remaining} described photos still to export.`,
        ...summary.exported.map(
          (item) => `- #${item.id}: ${item.width} × ${item.height}, ${formatBytes(item.size)}, ${item.path}`,
        ),
        ...summary.skipped.map((item) => `- #${item.id} skipped: ${item.reason}`),
        ...summary.failed.map((item) => `- #${item.id} failed: ${item.reason}`),
      ];
      return summary.failed.length > 0 && summary.exported.length === 0
        ? failure(lines.join('\n'))
        : success(lines.join('\n'));
    },
  );

  server.registerTool(
    'upload_photos',
    {
      title: 'Publish on the site',
      description:
        'Uploads described photos to the LL Studio site as WebP (exporting them first when needed) and adds them ' +
        'to their albums. dryRun is true by default: show its plan to the user and only call again with dryRun ' +
        'false once the user explicitly agrees. Without photoIds, takes the photos ready to publish.',
      inputSchema: {
        photoIds: z.array(z.number().int()).min(1).max(50).optional().describe('Photos to publish.'),
        limit: z.number().int().min(1).max(50).optional().describe('How many to take without photoIds, 10 by default.'),
        dryRun: z.boolean().optional().describe('Only show what would be sent; true by default.'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ photoIds, limit, dryRun }) => {
      try {
        const summary = await uploadPhotos(context, { ids: photoIds, limit: limit ?? 10, dryRun: dryRun ?? true });
        const verb = summary.dryRun ? 'would be published' : 'published';
        const lines = [
          `${summary.uploaded.length} ${verb} on ${api.url}, ${summary.skipped.length} skipped, ${summary.failed.length} failed; ${summary.remaining} still ready to publish.`,
          ...summary.uploaded.map(
            (item) =>
              `- #${item.id}${item.remoteId === null ? '' : ` (site id ${item.remoteId})`}: "${item.title}", ` +
              `${item.category}${item.albums.length > 0 ? `, albums ${item.albums.join(', ')}` : ''}${item.visible ? '' : ', hidden'}`,
          ),
          ...summary.skipped.map((item) => `- #${item.id} skipped: ${item.reason}`),
          ...summary.failed.map((item) => `- #${item.id} failed: ${item.reason}`),
          ...summary.albumErrors.map((item) => `- album ${item.album} not updated: ${item.reason}`),
        ];
        if (summary.dryRun && summary.uploaded.length > 0) {
          lines.push('Nothing was sent. Ask the user to confirm, then call again with dryRun false.');
        }
        return summary.failed.length > 0 && summary.uploaded.length === 0
          ? failure(lines.join('\n'))
          : success(lines.join('\n'));
      } catch (error) {
        return failure(errorMessage(error));
      }
    },
  );

  server.registerTool(
    'regroup_catalog',
    {
      title: 'Group copies and bursts again',
      description:
        'Computes the exact copies and the bursts of the whole catalog again, with the current settings. ' +
        'Scans already do it at the end.',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () => {
      regroup(catalog, config);
      const summary = catalog.summary();
      return success(
        `Grouped again: ${summary.byFlag.duplicate} exact copies, ${summary.byFlag.best_of_group} bursts ` +
          `(${summary.byFlag.similar} shots that are not the best of their burst).`,
      );
    },
  );

  server.registerPrompt(
    'sort_photos',
    {
      title: 'Sort a photo folder',
      description: 'Step by step sorting of a folder, from the scan to the selection.',
      argsSchema: { folder: z.string().optional().describe('Folder to sort; the whole catalog when absent.') },
    },
    ({ folder }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `Help me sort ${folder ? `the photos of ${folder}` : 'my photo catalog'} for the LL Studio site.`,
              folder ? `1. Scan ${folder} with scan_folder and wait for get_scan_status to report "done".` : '1. Check get_catalog_summary.',
              '2. Review the new photos with get_contact_sheet (best shot of each burst only), page after page.',
              '3. On each sheet, reject the blurry, badly exposed, redundant or uninteresting shots and select the strong ones with set_photo_status. Use get_photo_preview when a thumbnail is not enough.',
              '4. Every few sheets, tell me how many were selected and rejected, and ask before going on.',
              'Be demanding: a portfolio shows few photos, only the best.',
            ].join('\n'),
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    'describe_photos',
    {
      title: 'Describe the selected photos',
      description: 'Writes the title, alternative text, description, category and albums of the selected photos.',
      argsSchema: { count: z.string().optional().describe('How many photos to describe in this batch, 10 by default.') },
    },
    ({ count }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `Describe the next ${count ?? '10'} selected photos for the LL Studio site.`,
              '1. Call list_site_taxonomy to know the categories and albums.',
              "2. List them with list_photos stage 'selected', then for each photo call get_photo_preview, write its texts and record them with set_photo_metadata.",
              '3. Propose new albums to me instead of creating them.',
              '4. At the end, show me a table of what you wrote.',
              '',
              WRITING_GUIDELINES,
            ].join('\n'),
          },
        },
      ],
    }),
  );

  return server;
}

/**
 * Builds a successful tool result.
 *
 * @param text Text for the model.
 * @returns The result.
 */
function success(text: string): CallToolResult {
  return { content: [{ type: 'text', text }] };
}

/**
 * Builds a tool error result, which the model reads and can recover from.
 *
 * @param text Explanation.
 * @returns The result.
 */
function failure(text: string): CallToolResult {
  return { content: [{ type: 'text', text }], isError: true };
}

/**
 * One line describing a photo in a list.
 *
 * @param photo The photo.
 * @param flags Its flags.
 * @returns The line.
 */
function describeLine(photo: PhotoRecord, flags: readonly string[]): string {
  const date = photo.takenAt ? photo.takenAt.replace('T', ' ').slice(0, 16) : 'no date';
  const size = photo.width !== null ? `${photo.width}×${photo.height}` : '?';
  const sharpness = photo.sharpness !== null ? `sharpness ${Math.round(photo.sharpness)}` : 'not measured';
  const group = photo.groupId !== null ? ` burst ${photo.groupId}` : '';
  const remarks = flags.length > 0 ? ` [${flags.join(', ')}]` : '';
  const title = photo.title ? ` "${photo.title}"` : '';
  return `#${photo.id} ${date} ${photo.fileName} ${size} ${sharpness}${group}${remarks} ${photo.stage}${title}`;
}

/**
 * Full description of a photo for its preview.
 *
 * @param photo The photo.
 * @param flags Its flags.
 * @param siblings Members of its burst, itself included.
 * @returns The text.
 */
function describeDetails(photo: PhotoRecord, flags: readonly string[], siblings: readonly PhotoRecord[]): string {
  const settings = [
    photo.focalLength !== null ? `${photo.focalLength} mm` : null,
    photo.aperture !== null ? `f/${photo.aperture}` : null,
    photo.exposureTime !== null
      ? photo.exposureTime >= 1
        ? `${photo.exposureTime} s`
        : `1/${Math.round(1 / photo.exposureTime)} s`
      : null,
    photo.iso !== null ? `ISO ${photo.iso}` : null,
  ].filter((item) => item !== null);

  const lines = [
    describeLine(photo, flags),
    `File: ${photo.path} (${formatBytes(photo.fileSize)})`,
    `Taken: ${photo.takenAt ?? 'unknown'}${photo.dateSource === 'file' ? ' (file date, no EXIF date)' : ''}`,
    `Camera: ${[photo.camera, photo.lens].filter(Boolean).join(', ') || 'unknown'}${settings.length > 0 ? `; ${settings.join(', ')}` : ''}`,
  ];
  if (photo.latitude !== null && photo.longitude !== null) {
    lines.push(`GPS: ${photo.latitude.toFixed(4)}, ${photo.longitude.toFixed(4)}`);
  }
  if (photo.brightness !== null) {
    lines.push(
      `Exposure: brightness ${Math.round(photo.brightness)}/255, ${Math.round((photo.clippedShadows ?? 0) * 100)} % black, ` +
        `${Math.round((photo.clippedHighlights ?? 0) * 100)} % white`,
    );
  }
  if (photo.duplicateOf !== null) lines.push(`Exact copy of #${photo.duplicateOf}.`);
  if (siblings.length > 1) {
    lines.push(
      `Burst of ${siblings.length}: ${siblings
        .map((sibling) => `#${sibling.id}${sibling.groupBest ? ' (best)' : ''} ${Math.round(sibling.sharpness ?? 0)}`)
        .join(', ')}`,
    );
  }
  if (photo.title) {
    lines.push(
      `Written: "${photo.title}" / alt "${photo.alt}" / ${photo.categorySlug}` +
        `${photo.albumSlugs.length > 0 ? ` / albums ${photo.albumSlugs.join(', ')}` : ''}` +
        `${photo.description ? ` / ${photo.description}` : ''}`,
    );
  }
  if (photo.exportPath) lines.push(`Exported: ${photo.exportPath} (${photo.exportWidth} × ${photo.exportHeight})`);
  if (photo.remoteIri) lines.push(`Online: ${photo.remoteIri}`);
  if (photo.uploadError) lines.push(`Last upload error: ${photo.uploadError}`);
  return lines.join('\n');
}

/** @returns `key n` pairs of the non-zero counts. */
function formatCounts(counts: Record<string, number>): string {
  const parts = Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([key, count]) => `${key} ${count}`);
  return parts.length > 0 ? parts.join(', ') : 'none';
}

/** @returns A size in bytes as B, KB, MB, GB or TB. */
export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

/** @returns The message of a thrown value. */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
