import path from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';

import { Catalog, type ScannedFile } from '../src/catalog.js';

const root = path.resolve('/photos');

/** Builds a scanned file with defaults. */
function scanned(relative: string, overrides: Partial<ScannedFile> = {}): ScannedFile {
  const file = path.join(root, relative);
  return {
    path: file,
    folder: path.dirname(file),
    fileName: path.basename(file),
    fileSize: 1000,
    fileMtime: 1,
    sha256: `sha-${relative}`,
    width: 4000,
    height: 3000,
    takenAt: '2024-05-12T10:00:00',
    dateSource: 'exif',
    camera: null,
    lens: null,
    focalLength: null,
    aperture: null,
    exposureTime: null,
    iso: null,
    latitude: null,
    longitude: null,
    dhash: '0000000000000000',
    sharpness: 200,
    brightness: 120,
    clippedShadows: 0,
    clippedHighlights: 0,
    error: null,
    ...overrides,
  };
}

const metadata = {
  title: 'Légende orange',
  alt: 'Une voiture orange en virage',
  description: null,
  categorySlug: 'sport-automobile',
  albumSlugs: ['nogaro-2024'],
  visible: null,
};

describe('Catalog', () => {
  let catalog: Catalog;

  beforeEach(() => {
    catalog = Catalog.open(':memory:', { blurThreshold: 60 });
  });

  it('records a scanned file and finds it by path', () => {
    const id = catalog.saveScanned(scanned('a/one.jpg'));

    expect(catalog.findByPath(path.join(root, 'a/one.jpg'))).toEqual({
      id,
      fileSize: 1000,
      fileMtime: 1,
      analyzed: true,
    });
    expect(catalog.get(id)).toMatchObject({ fileName: 'one.jpg', stage: 'new', status: 'new' });
  });

  it('moves a photo through the stages of the workflow', () => {
    const id = catalog.saveScanned(scanned('a/one.jpg'));

    catalog.setStatus([id], 'selected');
    expect(catalog.get(id)?.stage).toBe('selected');

    catalog.setMetadata(id, metadata);
    expect(catalog.get(id)).toMatchObject({ stage: 'described', albumSlugs: ['nogaro-2024'], visible: null });

    catalog.setExport(id, { path: 'x.webp', width: 2560, height: 1920, size: 900_000 });
    expect(catalog.get(id)?.stage).toBe('exported');

    catalog.setUploaded(id, { id: 5, iri: '/api/photos/5' });
    expect(catalog.get(id)?.stage).toBe('uploaded');

    catalog.setStatus([id], 'rejected');
    expect(catalog.get(id)?.stage).toBe('rejected');
  });

  it('keeps the decisions of a rescanned file and drops its export when its content changed', () => {
    const id = catalog.saveScanned(scanned('a/one.jpg'));
    catalog.setMetadata(id, metadata);
    catalog.setExport(id, { path: 'x.webp', width: 2560, height: 1920, size: 900_000 });

    expect(catalog.saveScanned(scanned('a/one.jpg', { sha256: 'edited' }))).toBe(id);

    expect(catalog.get(id)).toMatchObject({ stage: 'described', title: 'Légende orange', exportPath: null });
  });

  it('computes the flags and filters on them', () => {
    const blurry = catalog.saveScanned(scanned('a/blurry.jpg', { sharpness: 20 }));
    const small = catalog.saveScanned(scanned('a/small.jpg', { width: 640, height: 480 }));
    const dark = catalog.saveScanned(scanned('a/dark.jpg', { brightness: 10, dateSource: 'file' }));
    const broken = catalog.saveScanned(scanned('a/broken.jpg', { error: 'unsupported image format', sha256: null }));

    expect(catalog.flagsOf(catalog.get(blurry)!)).toEqual(['blurry']);
    expect(catalog.flagsOf(catalog.get(small)!)).toEqual(['too_small']);
    expect(catalog.flagsOf(catalog.get(dark)!)).toEqual(['dark', 'no_date']);
    expect(catalog.list({ flag: 'unreadable' }).map((photo) => photo.id)).toEqual([broken]);
    expect(catalog.count({ flag: 'blurry' })).toBe(1);
  });

  it('includes the subfolders of a folder but not its namesakes', () => {
    catalog.saveScanned(scanned('trip/day1/a.jpg'));
    catalog.saveScanned(scanned('trip/b.jpg'));
    catalog.saveScanned(scanned('trip-2/c.jpg'));

    const names = catalog.list({ folder: path.join(root, 'trip') }).map((photo) => photo.fileName);

    expect(names.sort()).toEqual(['a.jpg', 'b.jpg']);
  });

  it('applies the grouping and keeps only the best shots on demand', () => {
    const a = catalog.saveScanned(scanned('a.jpg'));
    const b = catalog.saveScanned(scanned('b.jpg'));
    const c = catalog.saveScanned(scanned('c.jpg'));

    catalog.applyGrouping(new Map([[c, a]]), new Map([[a, { groupId: a, best: true }], [b, { groupId: a, best: false }]]));

    expect(catalog.list({ bestOnly: true }).map((photo) => photo.id)).toEqual([a]);
    expect(catalog.flagsOf(catalog.get(b)!)).toContain('similar');
    expect(catalog.get(c)?.duplicateOf).toBe(a);
  });

  it('filters on capture dates, both ends included', () => {
    catalog.saveScanned(scanned('a.jpg', { takenAt: '2024-05-11T23:59:59' }));
    catalog.saveScanned(scanned('b.jpg', { takenAt: '2024-05-12T00:00:00' }));
    catalog.saveScanned(scanned('c.jpg', { takenAt: '2024-05-13T18:00:00' }));
    catalog.saveScanned(scanned('d.jpg', { takenAt: '2024-05-14T00:00:00' }));

    expect(catalog.list({ from: '2024-05-12', to: '2024-05-13' }).map((photo) => photo.fileName)).toEqual([
      'b.jpg',
      'c.jpg',
    ]);
  });

  it('summarizes the catalog', () => {
    const id = catalog.saveScanned(scanned('2023/a.jpg', { takenAt: '2023-01-01T10:00:00' }));
    catalog.saveScanned(scanned('2024/b.jpg', { fileSize: 500 }));
    catalog.setStatus([id], 'rejected');

    const summary = catalog.summary();

    expect(summary).toMatchObject({ total: 2, totalBytes: 1500 });
    expect(summary.byStage).toMatchObject({ new: 1, rejected: 1, uploaded: 0 });
    expect(summary.byYear).toEqual([
      { year: '2023', count: 1 },
      { year: '2024', count: 1 },
    ]);
  });
});
