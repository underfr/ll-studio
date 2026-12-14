/**
 * Client of the LL Studio API (Symfony and API Platform): login with an
 * administrator account, reading of the categories and albums, creation of
 * an album, upload of a photo and addition of photos to an album.
 */
import type { ApiConfig } from './config.js';

/** Accept header of the JSON-LD responses. */
const JSON_LD = 'application/ld+json';

/** Content type of the partial updates (PATCH) of API Platform. */
const MERGE_PATCH = 'application/merge-patch+json';

/** The token is renewed when it expires within this many milliseconds. */
const TOKEN_MARGIN_MS = 60_000;

/** A category of the site. */
export interface RemoteCategory {
  iri: string;
  id: number;
  name: string;
  slug: string;
}

/** An album of the site. */
export interface RemoteAlbum {
  iri: string;
  id: number;
  title: string;
  slug: string;
  visible: boolean;
  /** IRI of its category, if any. */
  category: string | null;
}

/** Fields of a photo upload. */
export interface PhotoUpload {
  /** Content of the WebP file. */
  content: Uint8Array;
  fileName: string;
  title: string;
  alt: string;
  description: string | null;
  categoryIri: string;
  visible: boolean;
}

/** Error returned by the API, with the validation messages when there are some. */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  /**
   * @param status HTTP status of the response (0 when the API could not be reached).
   * @param message Readable message.
   */
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Signature of `fetch`, injectable for the tests. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Client of the LL Studio API. The JWT is requested on first use and renewed
 * shortly before it expires; a 401 triggers one new login.
 */
export class LlStudioApi {
  private token: { value: string; expiresAt: number } | null = null;

  /**
   * @param config URL of the API and administrator credentials.
   * @param fetchImpl Implementation of `fetch`; the global one by default.
   */
  constructor(
    private readonly config: ApiConfig,
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
  ) {}

  /** @returns Whether credentials are configured, which the upload needs. */
  hasCredentials(): boolean {
    return this.config.email !== undefined && this.config.password !== undefined;
  }

  /** @returns The base URL of the API. */
  get url(): string {
    return this.config.url;
  }

  /**
   * Lists every category.
   *
   * @returns The categories, sorted by name.
   */
  async listCategories(): Promise<RemoteCategory[]> {
    const members = await this.getCollection('/api/categories');
    return members
      .map((member) => ({
        iri: String(member['@id']),
        id: Number(member.id),
        name: String(member.name ?? ''),
        slug: String(member.slug ?? ''),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }

  /**
   * Lists every album, the hidden ones included when logged in.
   *
   * @returns The albums, sorted by title.
   */
  async listAlbums(): Promise<RemoteAlbum[]> {
    const members = await this.getCollection('/api/albums');
    return members
      .map((member) => ({
        iri: String(member['@id']),
        id: Number(member.id),
        title: String(member.title ?? ''),
        slug: String(member.slug ?? ''),
        visible: member.visible !== false,
        category: toIri(member.category),
      }))
      .sort((a, b) => a.title.localeCompare(b.title, 'fr'));
  }

  /**
   * Creates an album.
   *
   * @param album Title, slug, description, visibility and category IRI.
   * @returns The new album.
   * @throws {ApiError} When the API refuses it.
   */
  async createAlbum(album: {
    title: string;
    slug: string;
    description: string | null;
    visible: boolean;
    categoryIri: string | null;
  }): Promise<RemoteAlbum> {
    const response = await this.send('POST', '/api/albums', {
      json: {
        title: album.title,
        slug: album.slug,
        description: album.description,
        visible: album.visible,
        category: album.categoryIri,
      },
    });
    const body = (await response.json()) as Record<string, unknown>;
    return {
      iri: String(body['@id']),
      id: Number(body.id),
      title: String(body.title ?? album.title),
      slug: String(body.slug ?? album.slug),
      visible: body.visible !== false,
      category: toIri(body.category),
    };
  }

  /**
   * Uploads a photo (multipart/form-data on POST /api/photos).
   *
   * @param upload File and metadata.
   * @returns Id and IRI of the new photo.
   * @throws {ApiError} When the API refuses it.
   */
  async uploadPhoto(upload: PhotoUpload): Promise<{ id: number; iri: string }> {
    const response = await this.send('POST', '/api/photos', {
      form: () => {
        const form = new FormData();
        form.set('imageFile', new Blob([upload.content], { type: 'image/webp' }), upload.fileName);
        form.set('title', upload.title);
        form.set('alt', upload.alt);
        if (upload.description) {
          form.set('description', upload.description);
        }
        form.set('category', upload.categoryIri);
        form.set('visible', upload.visible ? 'true' : 'false');
        return form;
      },
    });
    const body = (await response.json()) as Record<string, unknown>;
    return { id: Number(body.id), iri: String(body['@id']) };
  }

  /**
   * Adds photos to an album. API Platform replaces a collection on PATCH, so
   * the photos already in the album are sent again with the new ones.
   *
   * @param albumIri IRI of the album.
   * @param photoIris IRIs of the photos to add.
   * @returns The number of photos in the album afterwards.
   * @throws {ApiError} When the API refuses it.
   */
  async addPhotosToAlbum(albumIri: string, photoIris: readonly string[]): Promise<number> {
    const response = await this.send('GET', albumIri);
    const album = (await response.json()) as Record<string, unknown>;
    const current = Array.isArray(album.photos) ? album.photos.map(toIri).filter((iri) => iri !== null) : [];
    const photos = [...new Set([...current, ...photoIris])];
    await this.send('PATCH', albumIri, { json: { photos }, contentType: MERGE_PATCH });
    return photos.length;
  }

  /**
   * Reads every page of a collection.
   *
   * @param path Path of the collection.
   * @returns All its members.
   */
  private async getCollection(path: string): Promise<Record<string, unknown>[]> {
    const members: Record<string, unknown>[] = [];
    let next: string | null = path;
    for (let page = 0; next !== null && page < 200; page++) {
      const response = await this.send('GET', next, { auth: this.hasCredentials() });
      const body = (await response.json()) as Record<string, unknown>;
      const items = (body.member ?? body['hydra:member']) as Record<string, unknown>[] | undefined;
      members.push(...(items ?? []));
      const view = (body.view ?? body['hydra:view']) as Record<string, unknown> | undefined;
      const nextPage = view?.next ?? view?.['hydra:next'];
      next = typeof nextPage === 'string' && nextPage !== next ? nextPage : null;
    }
    return members;
  }

  /**
   * Sends a request and turns an error response into an {@link ApiError}.
   *
   * @param method HTTP method.
   * @param path Path (or IRI) on the API.
   * @param options Body (JSON or form built on demand), content type and whether to authenticate.
   * @returns The successful response.
   * @throws {ApiError} On a network error or an error status.
   */
  private async send(
    method: string,
    path: string,
    options: { json?: unknown; form?: () => FormData; contentType?: string; auth?: boolean } = {},
  ): Promise<Response> {
    const authenticate = options.auth ?? true;
    for (let attempt = 0; attempt < 2; attempt++) {
      const headers: Record<string, string> = { Accept: JSON_LD };
      let body: RequestInit['body'];
      if (options.json !== undefined) {
        headers['Content-Type'] = options.contentType ?? JSON_LD;
        body = JSON.stringify(options.json);
      } else if (options.form) {
        body = options.form();
      }
      if (authenticate) {
        headers.Authorization = `Bearer ${await this.getToken(attempt > 0)}`;
      }

      let response: Response;
      try {
        response = await this.fetchImpl(this.absolute(path), { method, headers, body });
      } catch (error) {
        throw new ApiError(0, `The API at ${this.config.url} cannot be reached: ${describe(error)}`);
      }

      if (response.status === 401 && authenticate && attempt === 0) {
        this.token = null;
        continue;
      }
      if (!response.ok) {
        throw new ApiError(response.status, await readError(response, `${method} ${path}`));
      }
      return response;
    }
    throw new ApiError(401, 'The API refused the administrator token twice.');
  }

  /**
   * Gives a valid JWT, logging in when there is none or it is about to expire.
   *
   * @param force Log in again even if the current token looks valid.
   * @returns The token.
   * @throws {ApiError} When the credentials are missing or refused.
   */
  private async getToken(force: boolean): Promise<string> {
    if (!force && this.token !== null && this.token.expiresAt - TOKEN_MARGIN_MS > Date.now()) {
      return this.token.value;
    }
    if (!this.hasCredentials()) {
      throw new ApiError(
        401,
        'No administrator account is configured: set LL_STUDIO_ADMIN_EMAIL and LL_STUDIO_ADMIN_PASSWORD in photo-mcp/.env.',
      );
    }

    let response: Response;
    try {
      response = await this.fetchImpl(this.absolute('/api/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email: this.config.email, password: this.config.password }),
      });
    } catch (error) {
      throw new ApiError(0, `The API at ${this.config.url} cannot be reached: ${describe(error)}`);
    }
    if (!response.ok) {
      // The message of the API is not repeated: it may echo the e-mail address.
      throw new ApiError(
        response.status,
        response.status === 429
          ? 'Too many login attempts: the API blocks the account for 15 minutes.'
          : `The login was refused (HTTP ${response.status}): check LL_STUDIO_ADMIN_EMAIL and LL_STUDIO_ADMIN_PASSWORD.`,
      );
    }
    const { token } = (await response.json()) as { token?: string };
    if (!token) {
      throw new ApiError(response.status, 'The login response holds no token.');
    }
    this.token = { value: token, expiresAt: readExpiry(token) };
    return token;
  }

  /**
   * Turns a path or an IRI into an absolute URL.
   *
   * @param path Path starting with a slash, or absolute URL.
   * @returns The absolute URL.
   */
  private absolute(path: string): string {
    return /^https?:\/\//.test(path) ? path : `${this.config.url}${path}`;
  }
}

/**
 * Reads the expiry of a JWT from its payload.
 *
 * @param token The JWT.
 * @returns Expiry in milliseconds since the epoch; in 5 minutes when unreadable.
 */
function readExpiry(token: string): number {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as {
      exp?: number;
    };
    if (typeof payload.exp === 'number') {
      return payload.exp * 1000;
    }
  } catch {
    // Unreadable payload: fall back to a short lifetime.
  }
  return Date.now() + 5 * 60_000;
}

/**
 * Builds a readable message from an error response of API Platform:
 * validation violations first, then the problem detail.
 *
 * @param response The error response.
 * @param request Method and path, for context.
 * @returns The message.
 */
async function readError(response: Response, request: string): Promise<string> {
  const text = await response.text();
  try {
    const body = JSON.parse(text) as Record<string, unknown>;
    const violations = body.violations;
    if (Array.isArray(violations) && violations.length > 0) {
      return violations
        .map((violation: { propertyPath?: string; message?: string }) =>
          violation.propertyPath ? `${violation.propertyPath}: ${violation.message}` : String(violation.message),
        )
        .join('; ');
    }
    const detail = body.detail ?? body['hydra:description'] ?? body.description ?? body.title ?? body.message;
    if (typeof detail === 'string' && detail !== '') {
      return `${request} failed (HTTP ${response.status}): ${detail}`;
    }
  } catch {
    // Not JSON: use the status alone.
  }
  return `${request} failed (HTTP ${response.status}).`;
}

/**
 * Reads an IRI from a relation that may be serialized as a string or as an
 * embedded object.
 *
 * @param value Relation value.
 * @returns The IRI, or `null`.
 */
function toIri(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (value !== null && typeof value === 'object' && typeof (value as Record<string, unknown>)['@id'] === 'string') {
    return (value as Record<string, string>)['@id']!;
  }
  return null;
}

/** @returns A short description of a thrown value. */
function describe(error: unknown): string {
  if (error instanceof Error) {
    const cause = (error as Error & { cause?: unknown }).cause;
    return cause instanceof Error ? `${error.message} (${cause.message})` : error.message;
  }
  return String(error);
}
