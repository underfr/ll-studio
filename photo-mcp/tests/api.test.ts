import { describe, expect, it } from 'vitest';

import { ApiError, LlStudioApi } from '../src/api.js';
import { fakeApi } from './helpers.js';

const credentials = { url: 'http://api.test', email: 'admin@ll-studio.test', password: 'secret' };

/** Upload fields with defaults. */
function upload(overrides: Partial<Parameters<LlStudioApi['uploadPhoto']>[0]> = {}) {
  return {
    content: new Uint8Array([1, 2, 3]),
    fileName: '42-legende.webp',
    title: 'Légende orange',
    alt: 'Une voiture orange en virage',
    description: null,
    categoryIri: '/api/categories/1',
    visible: true,
    ...overrides,
  };
}

describe('LlStudioApi', () => {
  it('reads every page of a collection', async () => {
    const api = new LlStudioApi(credentials, fakeApi().fetch);

    const categories = await api.listCategories();

    expect(categories.map((category) => category.slug)).toEqual(['paysage', 'sport-automobile']);
  });

  it('logs in once and uploads a photo as multipart form data', async () => {
    const fake = fakeApi();
    const api = new LlStudioApi(credentials, fake.fetch);

    const first = await api.uploadPhoto(upload());
    await api.uploadPhoto(upload({ description: 'Au virage du Pif-Paf.', visible: false }));

    expect(first).toEqual({ id: 100, iri: '/api/photos/100' });
    expect(fake.requests.filter((request) => request.path === '/api/login')).toHaveLength(1);
    const [, firstUpload, secondUpload] = fake.requests;
    expect(firstUpload!.headers.authorization).toMatch(/^Bearer /);
    expect(Object.fromEntries([...firstUpload!.form!.entries()].filter(([key]) => key !== 'imageFile'))).toEqual({
      title: 'Légende orange',
      alt: 'Une voiture orange en virage',
      category: '/api/categories/1',
      visible: 'true',
    });
    const file = firstUpload!.form!.get('imageFile') as File;
    expect(file.name).toBe('42-legende.webp');
    expect(file.type).toBe('image/webp');
    expect(secondUpload!.form!.get('description')).toBe('Au virage du Pif-Paf.');
    expect(secondUpload!.form!.get('visible')).toBe('false');
  });

  it('logs in again when the token is refused', async () => {
    const fake = fakeApi({ unauthorizedOnce: true });
    const api = new LlStudioApi(credentials, fake.fetch);

    await api.uploadPhoto(upload());

    expect(fake.requests.filter((request) => request.path === '/api/login')).toHaveLength(2);
  });

  it('turns validation errors into a readable message', async () => {
    const api = new LlStudioApi(credentials, fakeApi().fetch);

    await expect(api.uploadPhoto(upload({ alt: '' }))).rejects.toThrow('alt: Le texte alternatif est obligatoire.');
  });

  it('refuses to upload without credentials', async () => {
    const api = new LlStudioApi({ url: 'http://api.test', email: undefined, password: undefined }, fakeApi().fetch);

    expect(api.hasCredentials()).toBe(false);
    await expect(api.uploadPhoto(upload())).rejects.toThrow(/LL_STUDIO_ADMIN_EMAIL/);
  });

  it('does not repeat the login error of the API, which may echo the e-mail address', async () => {
    const api = new LlStudioApi({ ...credentials, password: 'wrong' }, fakeApi().fetch);

    const error = await api.uploadPhoto(upload()).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(401);
    expect((error as ApiError).message).not.toContain('admin@ll-studio.test');
  });

  it('adds photos to an album without dropping the ones already in it', async () => {
    const fake = fakeApi();
    const api = new LlStudioApi(credentials, fake.fetch);

    const count = await api.addPhotosToAlbum('/api/albums/7', ['/api/photos/100', '/api/photos/1']);

    expect(count).toBe(2);
    expect(fake.albumPhotos).toEqual(['/api/photos/1', '/api/photos/100']);
    const patch = fake.requests.find((request) => request.method === 'PATCH')!;
    expect(patch.headers['content-type']).toBe('application/merge-patch+json');
  });

  it('reports an unreachable API', async () => {
    const api = new LlStudioApi(credentials, async () => {
      throw new TypeError('fetch failed');
    });

    await expect(api.listAlbums()).rejects.toMatchObject({ status: 0 });
  });
});
