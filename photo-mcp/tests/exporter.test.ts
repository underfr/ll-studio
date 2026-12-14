import { existsSync, statSync } from 'node:fs';
import path from 'node:path';

import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';

import { API_MAX_BYTES } from '../src/config.js';
import { ExportError, exportFileName, exportWebp, slugify } from '../src/exporter.js';
import { temporaryFolder, writePhoto } from './helpers.js';

const { folder, cleanup } = temporaryFolder();
afterAll(cleanup);

describe('exportWebp', () => {
  it('resizes to the longest edge and removes every metadata', async () => {
    const source = path.join(folder, 'large.jpg');
    await writePhoto(source, { width: 4000, height: 3000, exifDate: '2024:05:12 10:00:00' });
    const target = path.join(folder, 'out', 'large.webp');

    const result = await exportWebp(source, target, { maxEdge: 2560, quality: 82 });

    expect(result).toMatchObject({ path: target, width: 2560, height: 1920, quality: 82 });
    expect(statSync(target).size).toBe(result.size);
    const metadata = await sharp(target).metadata();
    expect(metadata).toMatchObject({ format: 'webp', width: 2560, height: 1920 });
    expect(metadata.exif).toBeUndefined();
    expect(existsSync(`${target}.partial`)).toBe(false);
  });

  it('applies the EXIF orientation', async () => {
    const source = path.join(folder, 'rotated.jpg');
    await writePhoto(source, { width: 1600, height: 1200, orientation: 6 });

    const result = await exportWebp(source, path.join(folder, 'rotated.webp'), { maxEdge: 2560, quality: 82 });

    expect(result).toMatchObject({ width: 1200, height: 1600 });
  });

  it('never enlarges a photo', async () => {
    const source = path.join(folder, 'medium.jpg');
    await writePhoto(source, { width: 1200, height: 900 });

    const result = await exportWebp(source, path.join(folder, 'medium.webp'), { maxEdge: 2560, quality: 82 });

    expect(result).toMatchObject({ width: 1200, height: 900 });
  });

  it('refuses a photo smaller than the site accepts', async () => {
    const source = path.join(folder, 'small.jpg');
    await writePhoto(source, { width: 700, height: 500 });

    await expect(exportWebp(source, path.join(folder, 'small.webp'), { maxEdge: 2560, quality: 82 })).rejects.toThrow(
      ExportError,
    );
    expect(existsSync(path.join(folder, 'small.webp'))).toBe(false);
  });

  it('lowers the quality until the file fits the size limit of the API', async () => {
    // Pure noise barely compresses: at quality 100 it exceeds 8 MB.
    const width = 3000;
    const height = 2400;
    const noise = Buffer.alloc(width * height * 3);
    for (let index = 0; index < noise.length; index++) noise[index] = (index * 2654435761) >>> 24;
    const source = path.join(folder, 'noise.png');
    await sharp(noise, { raw: { width, height, channels: 3 } }).png({ compressionLevel: 1 }).toFile(source);

    const result = await exportWebp(source, path.join(folder, 'noise.webp'), { maxEdge: 8000, quality: 100 });

    expect(result.size).toBeLessThanOrEqual(API_MAX_BYTES);
    expect(result.quality).toBeLessThan(100);
  });
});

describe('file names', () => {
  it('slugifies French titles', () => {
    expect(slugify('Légende orange à Nogaro !')).toBe('legende-orange-a-nogaro');
  });

  it('prefixes the export with the photo id', () => {
    expect(exportFileName(42, 'Légende orange à Nogaro')).toBe('42-legende-orange-a-nogaro.webp');
    expect(exportFileName(42, null)).toBe('42.webp');
  });
});
