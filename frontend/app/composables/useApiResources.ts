import type {
    Album,
    Category,
    CollectionParams,
    ContactMessage,
    JsonLdCollection,
    Photo,
} from '~/types/api'

/**
 * Domain composables, one per resource exposed by the API.
 *
 * They only name the paths and type the responses: all the request
 * machinery lives in useApiFetch. Parameters are accepted as a getter to
 * stay reactive, so that a filter change triggers a new request without any
 * extra code.
 */

/**
 * Turns parameters into a query string, ignoring empty values.
 *
 * @returns "?key=value&..." or an empty string when nothing is left
 */
function toQueryString(params: CollectionParams): string {
    const query = new URLSearchParams()

    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== '') {
            query.set(key, String(value))
        }
    }

    const rendered = query.toString()

    return rendered ? `?${rendered}` : ''
}

/**
 * Photos of the gallery.
 *
 * The filters of issue #7 can be used as is, for example
 * `usePhotos(() => ({ 'albums.slug': 'puy-du-fou-2024' }))` for the photos
 * of an album, or `{ 'category.slug': 'spectacle' }` for a category.
 *
 * @param params getter returning the filters, pagination and sorting
 */
export function usePhotos(params: () => CollectionParams = () => ({})) {
    return useApiFetch<JsonLdCollection<Photo>>(
        () => `/api/photos${toQueryString(params())}`,
    )
}

/**
 * A single photo, with its albums and owner.
 *
 * @param id getter returning the numeric identifier of the photo
 */
export function usePhoto(id: () => number | string) {
    return useApiFetch<Photo>(() => `/api/photos/${id()}`)
}

/**
 * Photographic series. The collection only carries the cover and the counter.
 *
 * @param params getter returning the filters, pagination and sorting
 */
export function useAlbums(params: () => CollectionParams = () => ({})) {
    return useApiFetch<JsonLdCollection<Album>>(
        () => `/api/albums${toQueryString(params())}`,
    )
}

/**
 * Album identified by its slug.
 *
 * The API exposes no item operation by slug: the collection filter set up
 * in issue #7 is used instead, keeping the first result. The photos of the
 * album are fetched separately with
 * `usePhotos(() => ({ 'albums.slug': slug }))`, which avoids a chained
 * request and lets pagination do its job.
 *
 * @param slug getter returning the slug from the route
 * @returns the AsyncData of the request, plus `album`, null when no album
 *          has this slug
 */
export async function useAlbum(slug: () => string) {
    /*
     * The await happens here, not in the caller. Awaiting a Nuxt AsyncData
     * does not return the original object but a copy, which would lose an
     * "album" property added afterwards. The request is therefore resolved
     * first, then the result actually handed over is enriched.
     */
    const request = await useApiFetch<JsonLdCollection<Album>>(
        () => `/api/albums${toQueryString({ slug: slug() })}`,
    )

    return {
        ...request,
        album: computed<Album | null>(() => request.data.value?.member[0] ?? null),
    }
}

/** Categories. The collection is not paginated: it fits in one request. */
export function useCategories() {
    return useApiFetch<JsonLdCollection<Category>>('/api/categories')
}

/** Fields a visitor fills in on the contact form. */
export type ContactMessageInput = Pick<ContactMessage, 'name' | 'email' | 'subject' | 'message'>

/**
 * Sending of the public contact form (issue #41), the only write operation
 * open to visitors. The $fetch instance is taken during setup: called later
 * from an event handler, useNuxtApp() could no longer reach it.
 *
 * @returns send(message), which resolves with the stored message and throws
 *          the $fetch error otherwise: 422 with one violation per invalid
 *          field, 429 when too many messages came from the same connection,
 *          no status at all when the network failed
 */
export function useSendContactMessage() {
    const api = useNuxtApp().$api as typeof $fetch

    return (message: ContactMessageInput) => api<ContactMessage>('/api/contact_messages', {
        method: 'POST',
        body: message,
        // The only input format the API accepts: plain JSON gets a 415.
        headers: { 'Content-Type': 'application/ld+json' },
    })
}
