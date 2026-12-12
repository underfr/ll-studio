import { existsSync } from 'node:fs';
import path from 'node:path';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { LlStudioApi } from '../src/api.js';
import { Catalog } from '../src/catalog.js';
import { readConfig } from '../src/config.js';
import { createServer } from '../src/server.js';
import { ScanManager, type Context } from '../src/workflow.js';
import { fakeApi, temporaryFolder, writePhoto } from './helpers.js';

const { folder, cleanup } = temporaryFolder();
const library = path.join(folder, 'library');
const fake = fakeApi();
const config = readConfig({
  PHOTO_MCP_ROOTS: library,
  PHOTO_MCP_DATA_DIR: path.join(folder, 'data'),
  LL_STUDIO_API_URL: 'http://api.test',
  LL_STUDIO_ADMIN_EMAIL: 'admin@ll-studio.test',
  LL_STUDIO_ADMIN_PASSWORD: 'secret',
});
const context: Context = {
  config,
  catalog: Catalog.open(':memory:', { blurThreshold: config.blurThreshold }),
  api: new LlStudioApi(config.api, fake.fetch),
};
const scans = new ScanManager(context);
const client = new Client({ name: 'test', version: '1.0.0' });

/** Calls a tool and returns its result. */
async function call(name: string, args: Record<string, unknown> = {}): Promise<CallToolResult> {
  return (await client.callTool({ name, arguments: args })) as CallToolResult;
}

/** Text of a tool result. */
function text(result: CallToolResult): string {
  return result.content
    .filter((item) => item.type === 'text')
    .map((item) => item.text)
    .join('\n');
}

beforeAll(async () => {
  await writePhoto(path.join(library, 'race/a.jpg'), { seed: 1, exifDate: '2024:05:12 10:00:00' });
  await writePhoto(path.join(library, 'race/b.jpg'), { seed: 2, exifDate: '2024:05:12 11:00:00' });
  await writePhoto(path.join(library, 'race/c.jpg'), { seed: 3, width: 4000, height: 3000, exifDate: '2024:05:12 12:00:00' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await createServer(context, scans).connect(serverTransport);
  await client.connect(clientTransport);
});

afterAll(async () => {
  await client.close();
  context.catalog.close();
  cleanup();
});

describe('MCP server', () => {
  it('lists its tools and prompts', async () => {
    const { tools } = await client.listTools();
    const { prompts } = await client.listPrompts();

    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'cancel_scan',
      'create_album',
      'export_webp',
      'get_catalog_summary',
      'get_contact_sheet',
      'get_photo_preview',
      'get_scan_status',
      'list_photos',
      'list_site_taxonomy',
      'regroup_catalog',
      'scan_folder',
      'set_photo_metadata',
      'set_photo_status',
      'upload_photos',
    ]);
    expect(prompts.map((prompt) => prompt.name).sort()).toEqual(['describe_photos', 'sort_photos']);
    expect(client.getInstructions()).toContain('dryRun');
  });

  it('refuses to scan outside the allowed roots', async () => {
    const result = await call('scan_folder', { path: folder });

    expect(result.isError).toBe(true);
    expect(text(result)).toContain('outside the allowed roots');
  });

  it('scans in the background and reports the progress', async () => {
    const started = await call('scan_folder', { path: library });
    expect(text(started)).toContain('started');

    await scans.wait();
    const status = text(await call('get_scan_status'));

    expect(status).toContain('done');
    expect(status).toContain('3 of 3 images handled');
    expect(text(await call('get_catalog_summary'))).toContain('3 photos');
  });

  it('shows a contact sheet with a legend', async () => {
    const result = await call('get_contact_sheet', { columns: 3, tileSize: 160 });

    const [image, legend] = result.content;
    expect(image).toMatchObject({ type: 'image', mimeType: 'image/jpeg' });
    const metadata = await sharp(Buffer.from((image as { data: string }).data, 'base64')).metadata();
    expect(metadata).toMatchObject({ format: 'jpeg', width: 3 * 160 + 4 * 6 });
    expect((legend as { text: string }).text).toMatch(/^1\. #\d+ 2024-05-12 10:00 a\.jpg/m);
  });

  it('shows a preview with the EXIF data', async () => {
    const [photo] = context.catalog.list({ limit: 1 });

    const result = await call('get_photo_preview', { photoId: photo!.id, size: 512 });

    expect(result.content[0]).toMatchObject({ type: 'image', mimeType: 'image/jpeg' });
    expect(text(result)).toContain('Camera: TestCam X1');
    expect(text(await call('get_photo_preview', { photoId: 999 })).toString()).toContain('No photo');
  });

  it('records the sorting decisions and the metadata', async () => {
    const [a, b, c] = context.catalog.list({ limit: 3 });

    expect(text(await call('set_photo_status', { photoIds: [a!.id, c!.id], status: 'selected' }))).toContain('2 of 2');
    await call('set_photo_status', { photoIds: [b!.id], status: 'rejected' });
    const described = await call('set_photo_metadata', {
      photoId: c!.id,
      title: 'Légende orange à Nogaro',
      alt: 'Une voiture orange en virage sur le circuit',
      category: 'sport-automobile',
      albums: ['nogaro-2024'],
    });

    expect(described.isError).toBeFalsy();
    expect(context.catalog.get(c!.id)).toMatchObject({ stage: 'described', categorySlug: 'sport-automobile' });
    expect(context.catalog.get(b!.id)?.stage).toBe('rejected');
    const invalid = await call('set_photo_metadata', { photoId: a!.id, title: '', alt: 'x', category: 'Not A Slug' });
    expect(invalid.isError).toBe(true);
  });

  it('reads the categories and albums of the site', async () => {
    const result = text(await call('list_site_taxonomy'));

    expect(result).toContain('- sport-automobile: Sport automobile');
    expect(result).toContain('- nogaro-2024: Nogaro 2024');
  });

  it('exports the described photos to WebP', async () => {
    const result = text(await call('export_webp'));

    expect(result).toContain('1 exported');
    const [described] = context.catalog.list({ stage: 'exported' });
    expect(described!.exportPath).toMatch(/2024[\\/]\d+-legende-orange-a-nogaro\.webp$/);
    expect(existsSync(described!.exportPath!)).toBe(true);
    expect(described).toMatchObject({ exportWidth: 2560, exportHeight: 1920 });
  });

  it('only shows the plan of an upload until dryRun is false', async () => {
    const plan = text(await call('upload_photos'));

    expect(plan).toContain('1 would be published');
    expect(plan).toContain('Ask the user to confirm');
    expect(fake.requests.some((request) => request.path === '/api/photos')).toBe(false);

    const sent = text(await call('upload_photos', { dryRun: false }));

    expect(sent).toContain('1 published');
    const upload = fake.requests.find((request) => request.path === '/api/photos')!;
    expect(upload.form!.get('title')).toBe('Légende orange à Nogaro');
    expect(fake.albumPhotos).toContain('/api/photos/100');
    expect(context.catalog.list({ stage: 'uploaded' })).toHaveLength(1);
    expect(text(await call('upload_photos', { dryRun: false }))).toContain('0 published');
  });

  it('refuses to describe a photo already online', async () => {
    const [online] = context.catalog.list({ stage: 'uploaded' });

    const result = await call('set_photo_metadata', {
      photoId: online!.id,
      title: 'Autre titre',
      alt: 'Autre texte',
      category: 'paysage',
    });

    expect(result.isError).toBe(true);
    expect(text(result)).toContain('already online');
  });

  it('creates an album with a slug derived from its title', async () => {
    const result = text(await call('create_album', { title: 'Circuit de Nogaro 2025', category: 'sport-automobile' }));

    expect(result).toContain('circuit-de-nogaro-2025');
    const post = fake.requests.find((request) => request.path === '/api/albums' && request.method === 'POST')!;
    expect(post.json).toMatchObject({ slug: 'circuit-de-nogaro-2025', category: '/api/categories/1', visible: true });
  });
});
