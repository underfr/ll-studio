/**
 * Shapes returned by the API Platform back end.
 *
 * Collections come out as JSON-LD 1.1: the keys are "member" and
 * "totalItems", without the "hydra:" prefix of earlier versions.
 */

/** Fields shared by every JSON-LD resource. */
export interface JsonLdResource {
    /** IRI of the resource, e.g. "/api/photos/12". Stable key for v-for. */
    '@id': string
    /** Resource short name, e.g. "Photo" or "ContactMessage". */
    '@type': string
}

/** Pagination links exposed under the "view" key. */
export interface CollectionView {
    '@id': string
    first?: string
    last?: string
    previous?: string
    next?: string
}

/** Paginated JSON-LD collection. */
export interface JsonLdCollection<T> extends JsonLdResource {
    /** Total number of items across all pages, not only this page. */
    totalItems: number
    /** Items of the current page. */
    member: T[]
    /** Absent when the collection fits on a single page. */
    view?: CollectionView
}

/** Thematic category, used as a filter on the gallery and the albums page. */
export interface Category extends JsonLdResource {
    id: number
    /** Displayed name, in French. */
    name: string
    /** Value of the `?category=` query parameter. */
    slug: string
    /** Absent when the category is nested in a photo or an album. */
    photoCount?: number
}

/** Photograph, as listed by GET /api/photos or nested in an album. */
export interface Photo extends JsonLdResource {
    id: number
    title: string
    /** Alternative text, always present: the API requires it. */
    alt: string
    /** Name of the file on the server disk, without its folder. */
    filePath: string
    /** Public path of the image, relative to the API origin: see mediaUrl(). */
    contentUrl: string
    /** Absent from an album cover, which only carries a subset of the fields. */
    description?: string
    visible?: boolean
    createdAt?: string
    category?: Category
    /** Only returned by GET /api/photos/{id}. */
    albums?: string[]
    owner?: string
}

/** Photographic series. */
export interface Album extends JsonLdResource {
    id: number
    title: string
    /** Identifier used in the public URL /albums/{slug}. */
    slug: string
    description: string | null
    visible: boolean
    createdAt: string
    category: Category
    /** Absent as long as no cover photo has been chosen. */
    coverPhoto?: Photo
    /** Number of photos the caller is allowed to see. */
    photoCount: number
    /** Only returned by GET /api/albums/{id}. */
    photos?: Photo[]
}

/** Message received through the contact form (/api/contact_messages). */
export interface ContactMessage extends JsonLdResource {
    id: number
    name: string
    email: string
    subject: string
    message: string
    /** True once the message has been opened in the back office. */
    read: boolean
    createdAt: string
}

/** Back office account, as returned by GET /api/me. */
export interface Account extends JsonLdResource {
    id: number
    email: string
    firstName: string
    lastName: string
    fullName: string
    /** Present for an administrator, hidden by the API from other accounts. */
    roles?: string[]
    createdAt: string
}

/** Error body returned by the API, either Hydra or Problem Details. */
export interface ApiError {
    status?: number
    title?: string
    detail?: string
    description?: string
    /** Validation errors, one per invalid field. */
    violations?: Array<{ propertyPath: string, message: string }>
}

/**
 * Query parameters accepted by collections: search filters, pagination and
 * sorting set up in issue #7. Empty values are dropped from the query string.
 */
export type CollectionParams = Record<string, string | number | boolean | undefined>
