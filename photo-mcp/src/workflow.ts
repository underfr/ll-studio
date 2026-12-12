/**
 * Steps shared by the MCP tools and the command line: export of the
 * described photos to WebP, upload to the site and scans run in the
 * background.
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { ApiError, type LlStudioApi, type RemoteAlbum, type RemoteCategory } from './api.js';
import type { Catalog, PhotoRecord } from './catalog.js';
import type { Config } from './config.js';
import { exportFileName, exportWebp } from './exporter.js';
import { createProgress, scanFolder, type ScanProgress } from './scanner.js';

/** What the steps work with. */
export interface Context {
  config: Config;
  catalog: Catalog;
  api: LlStudioApi;
}

/** A photo a step could not handle, and why. */
export interface PhotoIssue {
  id: number;
  reason: string;
}

/** Result of {@link exportPhotos}. */
export interface ExportSummary {
  exported: { id: number; path: string; width: number; height: number; size: number }[];
  skipped: PhotoIssue[];
  failed: PhotoIssue[];
  /** Described photos still waiting for their export. */
  remaining: number;
}

/** Result of {@link uploadPhotos}. */
export interface UploadSummary {
  dryRun: boolean;
  uploaded: { id: number; remoteId: number | null; title: string; category: string; albums: string[]; visible: boolean }[];
  skipped: PhotoIssue[];
  failed: PhotoIssue[];
  albumErrors: { album: string; reason: string }[];
  /** Photos ready to upload that are left for a next batch. */
  remaining: number;
}

/**
 * Exports described photos to WebP. Without ids, takes the described photos
 * that have no export yet.
 *
 * @param context Configuration and catalog.
 * @param options Photos to export (or how many to take) and whether to redo existing exports.
 * @returns What was exported, skipped or failed.
 */
export async function exportPhotos(
  context: Context,
  options: { ids?: readonly number[]; limit: number; force?: boolean },
): Promise<ExportSummary> {
  const { catalog } = context;
  const photos =
    options.ids !== undefined
      ? catalog.list({ ids: options.ids, limit: options.ids.length || 1 })
      : catalog.list({ stage: 'described', limit: options.limit });
  const summary: ExportSummary = { exported: [], skipped: [], failed: [], remaining: 0 };

  for (const photo of photos) {
    const problem = describeProblem(photo);
    if (problem !== null) {
      summary.skipped.push({ id: photo.id, reason: problem });
      continue;
    }
    if (!options.force && photo.exportPath !== null && existsSync(photo.exportPath)) {
      summary.skipped.push({ id: photo.id, reason: `already exported to ${photo.exportPath}` });
      continue;
    }
    try {
      const exported = await exportOne(context, photo);
      summary.exported.push({ id: photo.id, ...exported });
    } catch (error) {
      summary.failed.push({ id: photo.id, reason: message(error) });
    }
  }

  summary.remaining = catalog.count({ stage: 'described' });
  return summary;
}

/**
 * Uploads exported or described photos to the site, then adds them to their
 * albums. A photo without export is exported first. Without ids, takes the
 * photos ready to go, oldest capture first.
 *
 * @param context Configuration, catalog and API client.
 * @param options Photos to upload (or how many to take) and whether to only simulate.
 * @returns What was uploaded, skipped or failed.
 */
export async function uploadPhotos(
  context: Context,
  options: { ids?: readonly number[]; limit: number; dryRun: boolean },
): Promise<UploadSummary> {
  const { api, catalog, config } = context;
  const photos =
    options.ids !== undefined
      ? catalog.list({ ids: options.ids, limit: options.ids.length || 1 })
      : [
          ...catalog.list({ stage: 'exported', limit: options.limit }),
          ...catalog.list({ stage: 'described', limit: options.limit }),
        ].slice(0, options.limit);
  const summary: UploadSummary = {
    dryRun: options.dryRun,
    uploaded: [],
    skipped: [],
    failed: [],
    albumErrors: [],
    remaining: 0,
  };

  if (photos.length > 0) {
    const [categories, albums] = await Promise.all([api.listCategories(), api.listAlbums()]);
    const additions = new Map<string, string[]>();

    for (const photo of photos) {
      if (photo.remoteId !== null) {
        summary.skipped.push({ id: photo.id, reason: `already online as ${photo.remoteIri}` });
        continue;
      }
      const problem = describeProblem(photo);
      if (problem !== null) {
        summary.skipped.push({ id: photo.id, reason: problem });
        continue;
      }
      const resolved = resolveTaxonomy(photo, categories, albums);
      if (typeof resolved === 'string') {
        summary.failed.push({ id: photo.id, reason: resolved });
        catalog.setUploadError(photo.id, resolved);
        continue;
      }

      const visible = photo.visible ?? config.defaultVisible;
      if (options.dryRun) {
        summary.uploaded.push({
          id: photo.id,
          remoteId: null,
          title: photo.title!,
          category: photo.categorySlug!,
          albums: photo.albumSlugs,
          visible,
        });
        continue;
      }

      try {
        const exportPath =
          photo.exportPath !== null && existsSync(photo.exportPath)
            ? photo.exportPath
            : (await exportOne(context, photo)).path;
        const remote = await api.uploadPhoto({
          content: await readFile(exportPath),
          fileName: path.basename(exportPath),
          title: photo.title!,
          alt: photo.alt!,
          description: photo.description,
          categoryIri: resolved.category.iri,
          visible,
        });
        catalog.setUploaded(photo.id, remote);
        for (const album of resolved.albums) {
          additions.set(album.iri, [...(additions.get(album.iri) ?? []), remote.iri]);
        }
        summary.uploaded.push({
          id: photo.id,
          remoteId: remote.id,
          title: photo.title!,
          category: photo.categorySlug!,
          albums: photo.albumSlugs,
          visible,
        });
      } catch (error) {
        const reason = message(error);
        catalog.setUploadError(photo.id, reason);
        summary.failed.push({ id: photo.id, reason });
        if (error instanceof ApiError && (error.status === 0 || error.status === 401 || error.status === 429)) {
          // The API is down or the account is refused: the next photos would fail the same way.
          break;
        }
      }
    }

    for (const [albumIri, photoIris] of additions) {
      try {
        await api.addPhotosToAlbum(albumIri, photoIris);
      } catch (error) {
        const album = albums.find((candidate) => candidate.iri === albumIri);
        summary.albumErrors.push({ album: album?.slug ?? albumIri, reason: message(error) });
      }
    }
  }

  summary.remaining = catalog.count({ stage: 'exported' }) + catalog.count({ stage: 'described' });
  return summary;
}

/**
 * Runs one scan at a time in the background, so that an MCP tool can start
 * a scan of hundreds of gigabytes and return at once.
 */
export class ScanManager {
  private current: {
    controller: AbortController;
    done: Promise<ScanProgress>;
    getProgress: () => ScanProgress;
  } | null = null;

  /** @param context Configuration and catalog. */
  constructor(private readonly context: Context) {}

  /**
   * Starts a scan.
   *
   * @param root Folder to scan, inside the configured roots.
   * @param rescan Measure unchanged files again.
   * @returns The progress at start.
   * @throws {Error} When a scan is already running.
   */
  start(root: string, rescan: boolean): ScanProgress {
    const running = this.status();
    if (running?.state === 'running') {
      throw new Error(`A scan of ${running.root} is already running.`);
    }
    const { config, catalog } = this.context;
    const controller = new AbortController();
    let progress = createProgress(root);
    const done = scanFolder(root, catalog, {
      burstSeconds: config.burstSeconds,
      similarDistance: config.similarDistance,
      excludedFolders: [config.exportDir, config.dataDir],
      rescan,
      signal: controller.signal,
      onProgress: (update) => {
        progress = { ...update, unsupportedExamples: [...update.unsupportedExamples] };
      },
    });
    this.current = { controller, done, getProgress: () => progress };
    return progress;
  }

  /** @returns The progress of the running or last scan, or `null`. */
  status(): ScanProgress | null {
    return this.current?.getProgress() ?? null;
  }

  /**
   * Stops the running scan. What was measured stays in the catalog.
   *
   * @returns Whether a scan was running.
   */
  cancel(): boolean {
    if (this.current === null || this.status()?.state !== 'running') {
      return false;
    }
    this.current.controller.abort();
    return true;
  }

  /** @returns The final progress of the current scan, once it ends. */
  async wait(): Promise<ScanProgress | null> {
    return this.current ? this.current.done : null;
  }
}

/**
 * Exports one photo to the export folder, sorted by capture year.
 *
 * @param context Configuration and catalog.
 * @param photo The photo.
 * @returns The written file.
 */
async function exportOne(
  context: Context,
  photo: PhotoRecord,
): Promise<{ path: string; width: number; height: number; size: number }> {
  const { config, catalog } = context;
  const year = photo.takenAt?.slice(0, 4) ?? 'undated';
  const target = path.join(config.exportDir, year, exportFileName(photo.id, photo.title));
  const result = await exportWebp(photo.path, target, { maxEdge: config.maxEdge, quality: config.webpQuality });
  const exported = { path: result.path, width: result.width, height: result.height, size: result.size };
  catalog.setExport(photo.id, exported);
  return exported;
}

/**
 * Tells why a photo cannot be exported or uploaded yet.
 *
 * @param photo The photo.
 * @returns The reason, or `null` when it is ready.
 */
function describeProblem(photo: PhotoRecord): string | null {
  if (photo.status === 'rejected') return 'the photo is rejected';
  if (photo.error !== null) return `the file cannot be read: ${photo.error}`;
  if (!photo.title || !photo.alt || !photo.categorySlug) return 'title, alternative text or category missing';
  if (!existsSync(photo.path)) return `the original is no longer at ${photo.path}`;
  return null;
}

/**
 * Finds the category and the albums of a photo on the site.
 *
 * @param photo The photo.
 * @param categories Categories of the site.
 * @param albums Albums of the site.
 * @returns The matches, or the reason why one is missing.
 */
function resolveTaxonomy(
  photo: PhotoRecord,
  categories: readonly RemoteCategory[],
  albums: readonly RemoteAlbum[],
): { category: RemoteCategory; albums: RemoteAlbum[] } | string {
  const category = categories.find((candidate) => candidate.slug === photo.categorySlug);
  if (!category) {
    return `unknown category "${photo.categorySlug}" (known: ${categories.map((item) => item.slug).join(', ')})`;
  }
  const found: RemoteAlbum[] = [];
  for (const slug of photo.albumSlugs) {
    const album = albums.find((candidate) => candidate.slug === slug);
    if (!album) {
      return `unknown album "${slug}": create it first with create_album`;
    }
    found.push(album);
  }
  return { category, albums: found };
}

/** @returns The message of a thrown value. */
function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
