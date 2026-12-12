import type { UseFetchOptions } from 'nuxt/app'
import type { ApiError } from '~/types/api'

/**
 * Wrapper around useFetch, plugged into the $fetch instance of the api plugin.
 *
 * It keeps all of useFetch's behavior (server-side rendering, caching by
 * key, reactive parameters) and adds the API base URL and headers.
 *
 * @param path API path, or a getter so that the request is replayed when
 *             the path changes
 * @param options useFetch options, passed through unchanged
 * @returns the AsyncData of useFetch
 */
export function useApiFetch<T>(
    path: string | (() => string),
    options: UseFetchOptions<T> = {},
) {
    return useFetch(path, {
        ...options,
        $fetch: useNuxtApp().$api as typeof $fetch,
    } as UseFetchOptions<T>)
}

/**
 * Builds the absolute URL of a media file served by the API.
 *
 * The back end returns paths relative to its own origin ("/uploads/...").
 * As is, they would point to the Nuxt server, which does not serve images.
 * The public URL is always used, even during server-side rendering: the src
 * attribute ends up in the HTML and the visitor's browser resolves it, not
 * Nuxt.
 *
 * @param path path returned by the API, such as Photo.contentUrl
 * @returns the absolute URL, or an empty string when there is no path
 */
export function mediaUrl(path: string | undefined | null): string {
    if (!path) {
        return ''
    }

    const base = useRuntimeConfig().public.apiBase

    return `${base}${path.startsWith('/') ? '' : '/'}${path}`
}

/**
 * Extracts a readable message from an API error.
 *
 * API Platform answers either in Hydra or in Problem Details: the useful
 * text lies in "detail", "description" or in the list of validation
 * violations, depending on the case. The fallback sentence is shown to
 * visitors, so it stays in French.
 *
 * @param error error thrown by $fetch or useFetch
 * @returns the violation messages joined together, else the first of
 *          detail, description and title, else a generic French sentence
 */
export function apiErrorMessage(error: unknown): string {
    const data = (error as { data?: ApiError } | null)?.data

    if (data?.violations?.length) {
        return data.violations
            .map(violation => violation.message)
            .join(' ')
    }

    return data?.detail
        ?? data?.description
        ?? data?.title
        ?? 'Le service est momentanément indisponible.'
}
