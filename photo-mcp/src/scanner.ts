/**
 * Scan of a photo folder: every image below it is measured and recorded in
 * the catalog, then the catalog is grouped again (copies and bursts).
 * Unchanged files are skipped, so a scan can be stopped and started again.
 */
import { opendir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import { analyzeImage, formatLocal, hashBuffer, readExif } from './analysis.js';
import type { Catalog, ScannedFile } from './catalog.js';
import { isInside } from './config.js';
import { computeGroups, type GroupingOptions } from './grouping.js';

/** Extensions of the images the scan reads. */
export const SUPPORTED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.tif', '.tiff', '.webp', '.avif']);

/**
 * Extensions of images that are counted but not read: camera RAW files and
 * HEIC, which the image library cannot decode. Their JPEG twin, when the
 * camera wrote one, is read instead.
 */
export const UNSUPPORTED_IMAGE_EXTENSIONS = new Set([
  '.cr2',
  '.cr3',
  '.crw',
  '.nef',
  '.nrw',
  '.arw',
  '.srf',
  '.sr2',
  '.raf',
  '.orf',
  '.rw2',
  '.dng',
  '.pef',
  '.srw',
  '.x3f',
  '.heic',
  '.heif',
]);

/** Folders never entered. */
const SKIPPED_FOLDERS = new Set(['$recycle.bin', 'system volume information', 'node_modules']);

/** Progress of a scan. */
export interface ScanProgress {
  root: string;
  state: 'running' | 'done' | 'failed' | 'cancelled';
  startedAt: string;
  finishedAt: string | null;
  /** Images found under the root. */
  discovered: number;
  /** Images measured during this scan. */
  analyzed: number;
  /** Images already in the catalog and unchanged. */
  unchanged: number;
  /** Images that could not be read (recorded with their error). */
  failed: number;
  /** RAW and HEIC files, counted but not read. */
  unsupported: number;
  /** A few unsupported files, as examples. */
  unsupportedExamples: string[];
  /** Bytes read during this scan. */
  bytesRead: number;
  currentFile: string | null;
  error: string | null;
}

/** Options of {@link scanFolder}. */
export interface ScanOptions extends GroupingOptions {
  /** Folders to leave out, such as the export folder. */
  excludedFolders?: readonly string[];
  /** Measure every file again, even unchanged ones. */
  rescan?: boolean;
  /** Number of files measured at the same time. */
  concurrency?: number;
  /** Stops the scan when aborted. */
  signal?: AbortSignal;
  /** Called after each file. */
  onProgress?: (progress: Readonly<ScanProgress>) => void;
}

/**
 * Scans a folder and its subfolders.
 *
 * @param root Folder to scan.
 * @param catalog Catalog to fill.
 * @param options Scan settings.
 * @returns The final progress.
 */
export async function scanFolder(root: string, catalog: Catalog, options: ScanOptions): Promise<ScanProgress> {
  const progress = createProgress(root);
  const report = (): void => options.onProgress?.(progress);

  try {
    const files: string[] = [];
    for await (const file of walk(progress.root, options.excludedFolders ?? [], options.signal)) {
      const extension = path.extname(file).toLowerCase();
      if (SUPPORTED_EXTENSIONS.has(extension)) {
        files.push(file);
        progress.discovered++;
      } else if (UNSUPPORTED_IMAGE_EXTENSIONS.has(extension)) {
        progress.unsupported++;
        if (progress.unsupportedExamples.length < 5) progress.unsupportedExamples.push(file);
      }
    }
    report();

    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < files.length) {
        options.signal?.throwIfAborted();
        const file = files[next++]!;
        progress.currentFile = file;
        await scanFile(file, catalog, progress, options.rescan ?? false);
        report();
      }
    };
    const concurrency = Math.max(1, Math.min(options.concurrency ?? 4, 16));
    await Promise.all(Array.from({ length: concurrency }, () => worker()));

    regroup(catalog, options);
    progress.state = 'done';
  } catch (error) {
    if (options.signal?.aborted) {
      progress.state = 'cancelled';
      regroup(catalog, options);
    } else {
      progress.state = 'failed';
      progress.error = error instanceof Error ? error.message : String(error);
    }
  }

  progress.currentFile = null;
  progress.finishedAt = new Date().toISOString();
  report();
  return progress;
}

/**
 * Creates the progress of a scan that starts.
 *
 * @param root Folder to scan.
 * @returns A running progress with every counter at zero.
 */
export function createProgress(root: string): ScanProgress {
  return {
    root: path.resolve(root),
    state: 'running',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    discovered: 0,
    analyzed: 0,
    unchanged: 0,
    failed: 0,
    unsupported: 0,
    unsupportedExamples: [],
    bytesRead: 0,
    currentFile: null,
    error: null,
  };
}

/**
 * Groups the whole catalog again: exact copies and bursts.
 *
 * @param catalog Catalog to update.
 * @param options Burst settings.
 */
export function regroup(catalog: Catalog, options: GroupingOptions): void {
  const { duplicates, groups } = computeGroups(catalog.listForGrouping(), options);
  catalog.applyGrouping(duplicates, groups);
}

/**
 * Measures one file and records it, unless it is unchanged.
 *
 * @param file Absolute path of the image.
 * @param catalog Catalog to fill.
 * @param progress Progress to update.
 * @param rescan Measure the file even when it is unchanged.
 */
async function scanFile(file: string, catalog: Catalog, progress: ScanProgress, rescan: boolean): Promise<void> {
  const stats = await stat(file);
  const known = catalog.findByPath(file);
  if (
    !rescan &&
    known !== null &&
    known.analyzed &&
    known.fileSize === stats.size &&
    known.fileMtime === Math.trunc(stats.mtimeMs)
  ) {
    progress.unchanged++;
    return;
  }

  const record: ScannedFile = {
    path: file,
    folder: path.dirname(file),
    fileName: path.basename(file),
    fileSize: stats.size,
    fileMtime: Math.trunc(stats.mtimeMs),
    sha256: null,
    width: null,
    height: null,
    takenAt: null,
    dateSource: null,
    camera: null,
    lens: null,
    focalLength: null,
    aperture: null,
    exposureTime: null,
    iso: null,
    latitude: null,
    longitude: null,
    dhash: null,
    sharpness: null,
    brightness: null,
    clippedShadows: null,
    clippedHighlights: null,
    error: null,
  };

  try {
    // One read per file: the hash, the EXIF parser and the decoder share it,
    // which matters on hard disks holding hundreds of gigabytes.
    const content = await readFile(file);
    const [exif, image] = await Promise.all([readExif(content), analyzeImage(content)]);
    const sha256 = hashBuffer(content);
    Object.assign(record, exif, image, { sha256 });
    if (record.takenAt === null) {
      record.takenAt = formatLocal(stats.mtime);
      record.dateSource = 'file';
    } else {
      record.dateSource = 'exif';
    }
    progress.analyzed++;
  } catch (error) {
    record.error = error instanceof Error ? error.message : String(error);
    progress.failed++;
  }

  progress.bytesRead += stats.size;
  catalog.saveScanned(record);
}

/**
 * Lists the files below a folder, depth first, without following links.
 * Hidden folders, system folders and the excluded folders are skipped, and so
 * are hidden files: among them the `._IMG_1234.JPG` files macOS writes next to
 * each photo copied to a Windows disk, which hold metadata, not an image.
 *
 * @param root Folder to walk.
 * @param excluded Folders to leave out.
 * @param signal Stops the walk when aborted.
 * @yields Absolute paths of the files.
 */
async function* walk(root: string, excluded: readonly string[], signal: AbortSignal | undefined): AsyncGenerator<string> {
  const pending = [root];
  while (pending.length > 0) {
    signal?.throwIfAborted();
    const folder = pending.pop()!;
    let directory;
    try {
      directory = await opendir(folder);
    } catch {
      continue;
    }
    const subfolders: string[] = [];
    for await (const entry of directory) {
      const entryPath = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        const name = entry.name.toLowerCase();
        if (name.startsWith('.') || SKIPPED_FOLDERS.has(name) || excluded.some((item) => isInside(entryPath, item))) {
          continue;
        }
        subfolders.push(entryPath);
      } else if (entry.isFile() && !entry.name.startsWith('.')) {
        yield entryPath;
      }
    }
    pending.push(...subfolders.sort().reverse());
  }
}
