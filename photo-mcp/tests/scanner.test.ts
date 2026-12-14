import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { Catalog } from '../src/catalog.js';
import { scanFolder } from '../src/scanner.js';
import { temporaryFolder, writePhoto } from './helpers.js';

const { folder, cleanup } = temporaryFolder();
const library = path.join(folder, 'library');
const exportFolder = path.join(library, 'export');
const options = { burstSeconds: 3, similarDistance: 10, excludedFolders: [exportFolder] };

beforeAll(async () => {
  // A burst of three shots of the same scene, the middle one sharpest.
  await writePhoto(path.join(library, 'race/burst-1.jpg'), { seed: 1, blur: 3, exifDate: '2024:05:12 10:00:00' });
  await writePhoto(path.join(library, 'race/burst-2.jpg'), { seed: 1, exifDate: '2024:05:12 10:00:01' });
  await writePhoto(path.join(library, 'race/burst-3.jpg'), {
    seed: 1,
    blur: 2,
    brightnessShift: 8,
    exifDate: '2024:05:12 10:00:02',
  });
  // An exact copy in another folder.
  mkdirSync(path.join(library, 'backup'), { recursive: true });
  copyFileSync(path.join(library, 'race/burst-2.jpg'), path.join(library, 'backup/burst-2-copy.jpg'));
  // Another scene, without EXIF date.
  await writePhoto(path.join(library, 'landscape/lake.png'), { seed: 7, format: 'png' });
  // A RAW file, a broken file, a text file and a file in the export folder.
  writeFileSync(path.join(library, 'race/burst-1.CR2'), 'raw data');
  writeFileSync(path.join(library, 'race/broken.jpg'), 'not a jpeg');
  writeFileSync(path.join(library, 'race/notes.txt'), 'notes');
  await writePhoto(path.join(exportFolder, '2024/1-already-exported.jpg'), { seed: 9 });
  // A hidden folder, and the metadata file macOS writes next to a photo
  // copied to a Windows disk: 4 KB named like a JPEG, but not an image.
  await writePhoto(path.join(library, '.thumbnails/thumb.jpg'), { seed: 9 });
  writeFileSync(path.join(library, 'race/._burst-2.jpg'), Buffer.alloc(4096, 0x00));
});

afterAll(cleanup);

describe('scanFolder', () => {
  it('measures every image, then groups copies and bursts', async () => {
    const catalog = Catalog.open(':memory:', { blurThreshold: 60 });

    const progress = await scanFolder(library, catalog, options);

    expect(progress).toMatchObject({
      state: 'done',
      discovered: 6,
      analyzed: 5,
      failed: 1,
      unsupported: 1,
      unchanged: 0,
    });
    const byName = new Map(catalog.list({ limit: 100 }).map((photo) => [photo.fileName, photo]));
    expect([...byName.keys()].sort()).toEqual([
      'broken.jpg',
      'burst-1.jpg',
      'burst-2-copy.jpg',
      'burst-2.jpg',
      'burst-3.jpg',
      'lake.png',
    ]);

    // Of the two identical files, the one with the smallest id is the
    // original; the scan order decides which one it is.
    const twins = [byName.get('burst-2.jpg')!, byName.get('burst-2-copy.jpg')!].sort((a, b) => a.id - b.id);
    const [best, copy] = twins as [(typeof twins)[0], (typeof twins)[0]];
    expect(copy.duplicateOf).toBe(best.id);
    expect(best).toMatchObject({ groupBest: true, takenAt: '2024-05-12T10:00:01', dateSource: 'exif' });
    expect(byName.get('burst-1.jpg')).toMatchObject({ groupId: best.groupId, groupBest: false });
    expect(byName.get('burst-3.jpg')).toMatchObject({ groupId: best.groupId, groupBest: false });
    expect(byName.get('lake.png')).toMatchObject({ dateSource: 'file', groupId: null });
    expect(byName.get('broken.jpg')?.error).not.toBeNull();

    expect(catalog.list({ bestOnly: true, limit: 100 }).map((photo) => photo.fileName).sort()).toEqual(
      [best.fileName, 'lake.png'].sort(),
    );
  });

  it('skips unchanged files on a second scan', async () => {
    const catalog = Catalog.open(':memory:', { blurThreshold: 60 });
    await scanFolder(library, catalog, options);

    const second = await scanFolder(library, catalog, options);

    // The broken file is tried again: its error may come from a file being copied.
    expect(second).toMatchObject({ state: 'done', analyzed: 0, unchanged: 5, failed: 1 });
  });

  it('stops when aborted and keeps what was measured', async () => {
    const catalog = Catalog.open(':memory:', { blurThreshold: 60 });
    const controller = new AbortController();

    const progress = await scanFolder(library, catalog, {
      ...options,
      concurrency: 1,
      signal: controller.signal,
      onProgress: (update) => {
        if (update.analyzed === 2) controller.abort();
      },
    });

    expect(progress.state).toBe('cancelled');
    expect(catalog.count()).toBeGreaterThanOrEqual(2);
    expect(catalog.count()).toBeLessThan(6);
  });
});
