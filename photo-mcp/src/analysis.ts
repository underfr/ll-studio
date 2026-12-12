/**
 * Measurements taken on each image during a scan: content hash, EXIF data,
 * perceptual hash, sharpness and exposure. They feed the automatic sorting
 * (exact copies, bursts, blurry or badly exposed shots).
 */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

import exifr from 'exifr';
import sharp from 'sharp';

/** Size of the copy the measurements are taken on, in pixels. */
const ANALYSIS_EDGE = 512;

/** Grey level at or under which a pixel counts as black. */
const SHADOW_LEVEL = 5;

/** Grey level at or above which a pixel counts as white. */
const HIGHLIGHT_LEVEL = 250;

/** What {@link analyzeImage} measures. */
export interface ImageAnalysis {
  /** Width once the EXIF orientation is applied. */
  width: number;
  /** Height once the EXIF orientation is applied. */
  height: number;
  /** 64-bit difference hash, as 16 hexadecimal digits. */
  dhash: string;
  /** Variance of the Laplacian: the higher, the sharper. */
  sharpness: number;
  /** Average luminance, from 0 to 255. */
  brightness: number;
  /** Share of almost black pixels. */
  clippedShadows: number;
  /** Share of almost white pixels. */
  clippedHighlights: number;
}

/** What {@link readExif} keeps from the EXIF data. */
export interface ExifInfo {
  /** Local wall-clock capture time, `YYYY-MM-DDTHH:mm:ss`. */
  takenAt: string | null;
  camera: string | null;
  lens: string | null;
  focalLength: number | null;
  aperture: number | null;
  exposureTime: number | null;
  iso: number | null;
  latitude: number | null;
  longitude: number | null;
}

/**
 * Computes the SHA-256 of a file by streaming it, so that large files do not
 * fill the memory.
 *
 * @param file Path of the file.
 * @returns The hash, in hexadecimal.
 */
export async function hashFile(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file, { highWaterMark: 1024 * 1024 })) {
    hash.update(chunk as Buffer);
  }
  return hash.digest('hex');
}

/**
 * Computes the SHA-256 of content already in memory.
 *
 * @param content File content.
 * @returns The hash, in hexadecimal.
 */
export function hashBuffer(content: Uint8Array): string {
  return createHash('sha256').update(content).digest('hex');
}

/**
 * Reads the capture date, the camera settings and the GPS position.
 * A file without EXIF data, or whose EXIF data cannot be parsed, gives
 * empty values rather than an error.
 *
 * @param file Path of the image, or its content.
 * @returns The EXIF information.
 */
export async function readExif(file: string | Buffer): Promise<ExifInfo> {
  let data: Record<string, unknown> | undefined;
  try {
    data = (await exifr.parse(file, {
      tiff: true,
      exif: true,
      gps: true,
      ifd1: false,
      xmp: false,
      icc: false,
      iptc: false,
      jfif: false,
      ihdr: false,
      reviveValues: true,
      translateValues: false,
    })) as Record<string, unknown> | undefined;
  } catch {
    data = undefined;
  }
  data ??= {};

  const make = asText(data.Make);
  const model = asText(data.Model);
  const camera = model && make && !model.toLowerCase().startsWith(make.toLowerCase()) ? `${make} ${model}` : (model ?? make);

  return {
    takenAt: formatLocalDate(data.DateTimeOriginal ?? data.CreateDate),
    camera,
    lens: asText(data.LensModel),
    focalLength: asNumber(data.FocalLength),
    aperture: asNumber(data.FNumber),
    exposureTime: asNumber(data.ExposureTime),
    iso: asNumber(data.ISO),
    latitude: asNumber(data.latitude),
    longitude: asNumber(data.longitude),
  };
}

/**
 * Measures an image on a 512 px greyscale copy, decoded once.
 *
 * @param file Path of the image, or its content.
 * @returns Dimensions, perceptual hash, sharpness and exposure.
 * @throws {Error} When the image cannot be decoded.
 */
export async function analyzeImage(file: string | Buffer): Promise<ImageAnalysis> {
  const metadata = await sharp(file, { failOn: 'none' }).metadata();
  const rotated = (metadata.orientation ?? 1) >= 5;
  const width = (rotated ? metadata.height : metadata.width) ?? 0;
  const height = (rotated ? metadata.width : metadata.height) ?? 0;

  const { data, info } = await sharp(file, { failOn: 'none' })
    .rotate()
    .resize(ANALYSIS_EDGE, ANALYSIS_EDGE, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#808080' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const grey = toSingleChannel(data, info.width, info.height, info.channels);
  const { brightness, clippedShadows, clippedHighlights } = measureExposure(grey);

  return {
    width,
    height,
    dhash: await differenceHash(grey, info.width, info.height),
    sharpness: laplacianVariance(grey, info.width, info.height),
    brightness,
    clippedShadows,
    clippedHighlights,
  };
}

/**
 * Counts the bits that differ between two perceptual hashes.
 *
 * @param a First hash, 16 hexadecimal digits.
 * @param b Second hash, 16 hexadecimal digits.
 * @returns The Hamming distance, from 0 (same picture) to 64.
 */
export function hammingDistance(a: string, b: string): number {
  let value = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let distance = 0;
  while (value > 0n) {
    distance += Number(value & 1n);
    value >>= 1n;
  }
  return distance;
}

/**
 * Variance of the Laplacian (4-neighbour kernel). A sharp picture has strong
 * edges, hence a high variance; a blurry one has a low variance.
 *
 * @param grey Greyscale pixels, one byte each.
 * @param width Width of the picture.
 * @param height Height of the picture.
 * @returns The variance, rounded to two decimals.
 */
export function laplacianVariance(grey: Uint8Array, width: number, height: number): number {
  let sum = 0;
  let sumOfSquares = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const index = y * width + x;
      const value =
        4 * grey[index]! - grey[index - 1]! - grey[index + 1]! - grey[index - width]! - grey[index + width]!;
      sum += value;
      sumOfSquares += value * value;
      count++;
    }
  }
  if (count === 0) {
    return 0;
  }
  const mean = sum / count;
  return Math.round((sumOfSquares / count - mean * mean) * 100) / 100;
}

/**
 * Difference hash: the picture is reduced to 9 × 8 pixels and each bit tells
 * whether a pixel is darker than its right neighbour. Resized, recompressed
 * or slightly retouched copies keep almost the same hash.
 *
 * @param grey Greyscale pixels, one byte each.
 * @param width Width of the picture.
 * @param height Height of the picture.
 * @returns 64 bits as 16 hexadecimal digits.
 */
async function differenceHash(grey: Uint8Array, width: number, height: number): Promise<string> {
  // sharp may give the raw output three identical channels even for a
  // one-channel input: read the channel count instead of assuming it.
  const { data: small, info } = await sharp(grey, { raw: { width, height, channels: 1 } })
    .resize(9, 8, { fit: 'fill' })
    .toColourspace('b-w')
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixel = (row: number, column: number): number => small[(row * 9 + column) * info.channels]!;
  let hash = 0n;
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 8; column++) {
      const left = pixel(row, column);
      const right = pixel(row, column + 1);
      hash = (hash << 1n) | (left < right ? 1n : 0n);
    }
  }
  return hash.toString(16).padStart(16, '0');
}

/**
 * Average luminance and share of clipped pixels.
 *
 * @param grey Greyscale pixels, one byte each.
 * @returns Brightness from 0 to 255 and the shares of black and white pixels.
 */
function measureExposure(grey: Uint8Array): { brightness: number; clippedShadows: number; clippedHighlights: number } {
  let sum = 0;
  let shadows = 0;
  let highlights = 0;
  for (const value of grey) {
    sum += value;
    if (value <= SHADOW_LEVEL) shadows++;
    if (value >= HIGHLIGHT_LEVEL) highlights++;
  }
  const total = Math.max(grey.length, 1);
  return {
    brightness: Math.round((sum / total) * 100) / 100,
    clippedShadows: Math.round((shadows / total) * 10_000) / 10_000,
    clippedHighlights: Math.round((highlights / total) * 10_000) / 10_000,
  };
}

/**
 * Keeps the first channel of raw pixels; the greyscale output may still
 * carry more than one channel for some inputs.
 *
 * @param data Raw pixels.
 * @param width Width of the picture.
 * @param height Height of the picture.
 * @param channels Number of channels per pixel.
 * @returns One byte per pixel.
 */
function toSingleChannel(data: Buffer, width: number, height: number, channels: number): Uint8Array {
  if (channels === 1) {
    return data;
  }
  const grey = new Uint8Array(width * height);
  for (let index = 0; index < grey.length; index++) {
    grey[index] = data[index * channels]!;
  }
  return grey;
}

/**
 * Formats an EXIF date as a local wall-clock time. exifr revives EXIF dates
 * in the local time zone, so the local getters give back the camera clock.
 *
 * @param value Date revived by exifr, or anything else.
 * @returns `YYYY-MM-DDTHH:mm:ss`, or `null` when the value is not a valid date.
 */
function formatLocalDate(value: unknown): string | null {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    return null;
  }
  return formatLocal(value);
}

/**
 * Formats a date with its local getters.
 *
 * @param date The date.
 * @returns `YYYY-MM-DDTHH:mm:ss`.
 */
export function formatLocal(date: Date): string {
  const pad = (number: number): string => String(number).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/** @returns The value as trimmed text, or `null` when empty or not text. */
function asText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\0/g, '').trim();
  return text === '' ? null : text;
}

/** @returns The value as a finite number, or `null`. */
function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
