/**
 * Conversion of an original into the WebP file sent to the site: oriented,
 * in sRGB, resized to the longest edge of the configuration and stripped of
 * every metadata (EXIF, GPS position, camera serial number). The file must
 * fit the limits of the API: 8 MB, between 800 × 600 and 8000 × 8000 pixels.
 */
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import sharp from 'sharp';

import { API_MAX_BYTES, API_MAX_EDGE, API_MIN_HEIGHT, API_MIN_WIDTH } from './config.js';

/** Lowest quality tried before reducing the dimensions. */
const MIN_QUALITY = 60;

/** Settings of an export. */
export interface ExportOptions {
  /** Longest edge, in pixels. */
  maxEdge: number;
  /** WebP quality, from 1 to 100. */
  quality: number;
}

/** Result of an export. */
export interface ExportResult {
  path: string;
  width: number;
  height: number;
  /** Size of the file, in bytes. */
  size: number;
  /** Quality finally used. */
  quality: number;
}

/** Error raised when an original cannot give a file the API accepts. */
export class ExportError extends Error {
  override readonly name = 'ExportError';
}

/**
 * Converts an original into a WebP file the API accepts. When the file is
 * too heavy, the quality goes down first, then the dimensions.
 *
 * @param source Path of the original, never modified.
 * @param target Path of the WebP file to write.
 * @param options Longest edge and quality.
 * @returns The written file.
 * @throws {ExportError} When the original is too small for the site.
 */
export async function exportWebp(source: string, target: string, options: ExportOptions): Promise<ExportResult> {
  let edge = Math.min(options.maxEdge, API_MAX_EDGE);
  let quality = options.quality;

  for (;;) {
    const { data, info } = await sharp(source, { failOn: 'none' })
      .rotate()
      .resize(edge, edge, { fit: 'inside', withoutEnlargement: true })
      .toColourspace('srgb')
      .webp({ quality, effort: 4, smartSubsample: true })
      .toBuffer({ resolveWithObject: true });

    if (info.width < API_MIN_WIDTH || info.height < API_MIN_HEIGHT) {
      throw new ExportError(
        `The photo is ${info.width} × ${info.height} px once resized; the site needs at least ` +
          `${API_MIN_WIDTH} × ${API_MIN_HEIGHT} px.`,
      );
    }

    if (data.length <= API_MAX_BYTES) {
      await writeAtomically(target, data);
      return { path: target, width: info.width, height: info.height, size: data.length, quality };
    }

    if (quality > MIN_QUALITY) {
      quality = Math.max(MIN_QUALITY, quality - 10);
    } else {
      edge = Math.floor(Math.max(info.width, info.height) * 0.85);
    }
  }
}

/**
 * Builds the file name of an export from the photo id and its title.
 *
 * @param id Id of the photo in the catalog.
 * @param title Title of the photo.
 * @returns A name such as `42-legende-orange-a-nogaro.webp`.
 */
export function exportFileName(id: number, title: string | null): string {
  const slug = slugify(title ?? '').slice(0, 60).replace(/-+$/, '');
  return slug === '' ? `${id}.webp` : `${id}-${slug}.webp`;
}

/**
 * Turns a text into a lowercase ASCII slug.
 *
 * @param text Text, with accents or not.
 * @returns Words joined by hyphens.
 */
export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Writes a file through a temporary name, so that a stopped export never
 * leaves a truncated file behind.
 *
 * @param target Final path.
 * @param data Content.
 */
async function writeAtomically(target: string, data: Buffer): Promise<void> {
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.partial`;
  try {
    await writeFile(temporary, data);
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}
