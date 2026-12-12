/**
 * Helpers of the tests: synthetic photos written with sharp, temporary
 * folders and a fake LL Studio API.
 */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import sharp from 'sharp';

import type { FetchLike } from '../src/api.js';

// As in the entry points: no open file handle, so that the temporary
// folders can be removed on Windows.
sharp.cache({ files: 0 });

/** Options of {@link writePhoto}. */
export interface PhotoOptions {
  width?: number;
  height?: number;
  /** Seed of the pattern: two photos with the same seed show the same picture. */
  seed?: number;
  /** Gaussian blur radius, to fake a missed focus. */
  blur?: number;
  /** Shift of every pixel, to fake a slightly different exposure. */
  brightnessShift?: number;
  /** EXIF capture date, `YYYY:MM:DD HH:mm:ss`. */
  exifDate?: string;
  /** EXIF orientation tag. */
  orientation?: number;
  format?: 'jpeg' | 'png';
  quality?: number;
}

/**
 * Creates a temporary folder, removed by the returned function.
 *
 * @returns The folder and its cleanup.
 */
export function temporaryFolder(): { folder: string; cleanup: () => void } {
  const folder = mkdtempSync(path.join(tmpdir(), 'photo-mcp-'));
  return { folder, cleanup: () => rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) };
}

/**
 * Writes a synthetic photo: blocks of pseudo-random colours with fine
 * texture, so that it has edges (sharpness) and a recognisable layout
 * (perceptual hash).
 *
 * @param file Path of the file to write; its folder is created.
 * @param options Size, pattern, blur, EXIF data and format.
 */
export async function writePhoto(file: string, options: PhotoOptions = {}): Promise<void> {
  const width = options.width ?? 1200;
  const height = options.height ?? 900;
  const random = seededRandom(options.seed ?? 1);
  // A grid that does not line up with the 9 × 8 grid of the difference hash,
  // so that neighbouring cells of the hash fall on different blocks.
  const columns = 13;
  const rows = 11;
  const blocks = Array.from({ length: columns * rows }, () => [random() * 255, random() * 255, random() * 255]);
  const shift = options.brightnessShift ?? 0;
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const block = blocks[Math.floor((y / height) * rows) * columns + Math.floor((x / width) * columns)]!;
      const texture = ((x * 7 + y * 13) % 17) * 3;
      for (let channel = 0; channel < 3; channel++) {
        const value = block[channel]! + texture + shift;
        pixels[(y * width + x) * 3 + channel] = Math.max(0, Math.min(255, Math.round(value)));
      }
    }
  }

  let image = sharp(pixels, { raw: { width, height, channels: 3 } });
  if (options.blur) image = image.blur(options.blur);
  if (options.exifDate || options.orientation) {
    image = image.withMetadata(options.orientation ? { orientation: options.orientation } : {});
  }
  if (options.exifDate) {
    image = image.withExif({
      IFD0: { Make: 'TestCam', Model: 'TestCam X1' },
      IFD2: { DateTimeOriginal: options.exifDate },
    });
  }
  mkdirSync(path.dirname(file), { recursive: true });
  await (options.format === 'png' ? image.png() : image.jpeg({ quality: options.quality ?? 90 })).toFile(file);
}

/**
 * Deterministic pseudo-random numbers (mulberry32).
 *
 * @param seed Seed.
 * @returns A function giving numbers in [0, 1).
 */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** A request received by the fake API. */
export interface RecordedRequest {
  method: string;
  path: string;
  headers: Record<string, string>;
  json: unknown;
  form: FormData | null;
}

/**
 * Builds a JWT whose payload expires in an hour. The signature is fake: the
 * client never checks it.
 *
 * @returns The token.
 */
export function fakeJwt(): string {
  const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'none' })}.${encode({ exp: Math.floor(Date.now() / 1000) + 3600 })}.signature`;
}

/**
 * Fake LL Studio API answering the routes the client uses, with two
 * categories, one album and an in-memory list of uploaded photos.
 *
 * @param options `unauthorizedOnce` answers 401 to the first authenticated request.
 * @returns The fake `fetch` and the recorded requests.
 */
export function fakeApi(options: { unauthorizedOnce?: boolean } = {}): {
  fetch: FetchLike;
  requests: RecordedRequest[];
  albumPhotos: string[];
} {
  const requests: RecordedRequest[] = [];
  const albumPhotos: string[] = ['/api/photos/1'];
  let nextPhotoId = 100;
  let refuseNext = options.unauthorizedOnce ?? false;

  const json = (status: number, body: unknown): Response =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/ld+json' } });

  const fetchImpl: FetchLike = async (input, init = {}) => {
    const url = new URL(input);
    const headers = Object.fromEntries(new Headers(init.headers).entries());
    const isForm = init.body instanceof FormData;
    const request: RecordedRequest = {
      method: init.method ?? 'GET',
      path: url.pathname + url.search,
      headers,
      json: typeof init.body === 'string' ? JSON.parse(init.body) : null,
      form: isForm ? (init.body as FormData) : null,
    };
    requests.push(request);

    if (request.path === '/api/login') {
      const body = request.json as { email?: string; password?: string };
      return body.password === 'secret' ? json(200, { token: fakeJwt() }) : json(401, { message: 'Invalid credentials.' });
    }
    if (headers.authorization && refuseNext) {
      refuseNext = false;
      return json(401, { message: 'Expired JWT Token' });
    }
    if (request.path === '/api/categories') {
      return json(200, {
        member: [{ '@id': '/api/categories/1', id: 1, name: 'Sport automobile', slug: 'sport-automobile' }],
        view: { next: '/api/categories?page=2' },
      });
    }
    if (request.path === '/api/categories?page=2') {
      return json(200, { member: [{ '@id': '/api/categories/2', id: 2, name: 'Paysage', slug: 'paysage' }], view: {} });
    }
    if (request.path === '/api/albums' && request.method === 'GET') {
      return json(200, {
        member: [{ '@id': '/api/albums/7', id: 7, title: 'Nogaro 2024', slug: 'nogaro-2024', visible: true }],
      });
    }
    if (request.path === '/api/albums' && request.method === 'POST') {
      const body = request.json as Record<string, unknown>;
      return json(201, { '@id': '/api/albums/8', id: 8, ...body });
    }
    if (request.path === '/api/albums/7' && request.method === 'GET') {
      return json(200, { '@id': '/api/albums/7', photos: albumPhotos.map((iri) => ({ '@id': iri })) });
    }
    if (request.path === '/api/albums/7' && request.method === 'PATCH') {
      const body = request.json as { photos: string[] };
      albumPhotos.splice(0, albumPhotos.length, ...body.photos);
      return json(200, { '@id': '/api/albums/7' });
    }
    if (request.path === '/api/photos' && request.method === 'POST') {
      if (!headers.authorization?.startsWith('Bearer ')) {
        return json(401, { message: 'JWT Token not found' });
      }
      if (!request.form?.get('alt')) {
        return json(422, { violations: [{ propertyPath: 'alt', message: 'Le texte alternatif est obligatoire.' }] });
      }
      const id = nextPhotoId++;
      return json(201, { '@id': `/api/photos/${id}`, id });
    }
    return json(404, { detail: `No route for ${request.method} ${request.path}` });
  };

  return { fetch: fetchImpl, requests, albumPhotos };
}
