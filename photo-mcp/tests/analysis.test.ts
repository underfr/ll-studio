import path from 'node:path';

import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';

import { analyzeImage, hammingDistance, hashBuffer, hashFile, readExif } from '../src/analysis.js';
import { temporaryFolder, writePhoto } from './helpers.js';

const { folder, cleanup } = temporaryFolder();
afterAll(cleanup);

describe('analyzeImage', () => {
  it('scores a sharp photo above its blurred copy', async () => {
    const sharpFile = path.join(folder, 'sharp.jpg');
    const blurredFile = path.join(folder, 'blurred.jpg');
    await writePhoto(sharpFile, { seed: 1 });
    await writePhoto(blurredFile, { seed: 1, blur: 6 });

    const [sharpPhoto, blurredPhoto] = await Promise.all([analyzeImage(sharpFile), analyzeImage(blurredFile)]);

    expect(sharpPhoto.sharpness).toBeGreaterThan(blurredPhoto.sharpness * 3);
  });

  it('gives close hashes to a resized copy and distant hashes to another picture', async () => {
    const original = path.join(folder, 'original.jpg');
    const resized = path.join(folder, 'resized.jpg');
    const other = path.join(folder, 'other.jpg');
    await writePhoto(original, { seed: 2 });
    await writePhoto(resized, { seed: 2, width: 600, height: 450, quality: 60 });
    await writePhoto(other, { seed: 3 });

    const [a, b, c] = await Promise.all([analyzeImage(original), analyzeImage(resized), analyzeImage(other)]);

    expect(hammingDistance(a.dhash, b.dhash)).toBeLessThanOrEqual(6);
    expect(hammingDistance(a.dhash, c.dhash)).toBeGreaterThanOrEqual(15);
  });

  it('measures the exposure of a black picture', async () => {
    const file = path.join(folder, 'black.png');
    await sharp({ create: { width: 900, height: 700, channels: 3, background: '#000' } }).png().toFile(file);

    const result = await analyzeImage(file);

    expect(result.brightness).toBeLessThan(1);
    expect(result.clippedShadows).toBe(1);
    expect(result.clippedHighlights).toBe(0);
  });

  it('reports the dimensions once the EXIF orientation is applied', async () => {
    const file = path.join(folder, 'portrait.jpg');
    await writePhoto(file, { width: 1200, height: 900, orientation: 6 });

    const result = await analyzeImage(file);

    expect(result).toMatchObject({ width: 900, height: 1200 });
  });

  it('accepts the content of a file as well as its path', async () => {
    const file = path.join(folder, 'buffer.jpg');
    await writePhoto(file, { seed: 4 });
    const content = await sharp(file).toBuffer();

    expect((await analyzeImage(content)).dhash).toHaveLength(16);
  });

  it('fails on a file that is not an image', async () => {
    await expect(analyzeImage(Buffer.from('not an image'))).rejects.toThrow();
  });
});

describe('readExif', () => {
  it('reads the capture date and the camera', async () => {
    const file = path.join(folder, 'exif.jpg');
    await writePhoto(file, { exifDate: '2024:05:12 14:03:22' });

    const exif = await readExif(file);

    expect(exif.takenAt).toBe('2024-05-12T14:03:22');
    expect(exif.camera).toBe('TestCam X1');
  });

  it('gives empty values without EXIF data', async () => {
    const file = path.join(folder, 'plain.png');
    await writePhoto(file, { format: 'png' });

    expect(await readExif(file)).toMatchObject({ takenAt: null, camera: null, latitude: null });
  });
});

describe('hashes', () => {
  it('computes the same SHA-256 from a stream and from memory', async () => {
    const file = path.join(folder, 'hash.jpg');
    await writePhoto(file, { seed: 5 });
    const { readFile } = await import('node:fs/promises');

    expect(await hashFile(file)).toBe(hashBuffer(await readFile(file)));
  });

  it('counts the differing bits of two perceptual hashes', () => {
    expect(hammingDistance('0000000000000000', '0000000000000000')).toBe(0);
    expect(hammingDistance('0000000000000000', 'ffffffffffffffff')).toBe(64);
    expect(hammingDistance('00000000000000f0', '0000000000000000')).toBe(4);
  });
});
