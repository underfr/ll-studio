import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Domain composables. The URL actually requested is observed on a test double
 * of useApiFetch: it reveals the query string built by the internal
 * function, without having to export it.
 */
const { calls, response } = vi.hoisted(() => ({
    calls: [] as Array<string | (() => string)>,
    response: { value: null as unknown },
}))

mockNuxtImport('useApiFetch', () => (path: string | (() => string)) => {
    calls.push(path)

    return { data: ref(response.value) }
})

/** Last requested URL, getter evaluated. */
function lastUrl(): string {
    const path = calls.at(-1)!

    return typeof path === 'function' ? path() : path
}

describe('usePhotos', () => {
    beforeEach(() => {
        calls.length = 0
    })

    it('CT-UF-07 · without parameters, no query string', () => {
        usePhotos()

        expect(lastUrl()).toBe('/api/photos')
    })

    it('CT-UF-07 · omits empty and undefined values, keeps false and 0', () => {
        usePhotos(() => ({ empty: '', missing: undefined, visible: false, page: 0, itemsPerPage: 24 }))

        const url = new URL(lastUrl(), 'http://example.test')
        expect(url.pathname).toBe('/api/photos')
        expect(Object.fromEntries(url.searchParams)).toEqual({ visible: 'false', page: '0', itemsPerPage: '24' })
    })

    it('CT-UF-07 · encodes values, accents and dots included', () => {
        usePhotos(() => ({ 'category.slug': 'spectacle', 'title': 'été à Nogaro' }))

        const url = new URL(lastUrl(), 'http://example.test')
        expect(url.searchParams.get('category.slug')).toBe('spectacle')
        expect(url.searchParams.get('title')).toBe('été à Nogaro')
        expect(lastUrl()).not.toContain(' ')
    })
})

describe('useAlbum', () => {
    beforeEach(() => {
        calls.length = 0
    })

    it('CT-UF-08 · looks the album up by its slug and keeps the first one found', async () => {
        const found = { '@id': '/api/albums/5', 'slug': 'puy-du-fou-2024' }
        response.value = { member: [found], totalItems: 1 }

        const { album } = await useAlbum(() => 'puy-du-fou-2024')

        expect(lastUrl()).toBe('/api/albums?slug=puy-du-fou-2024')
        expect(album.value).toEqual(found)
    })

    it('CT-UF-08 · returns null when no album matches', async () => {
        response.value = { member: [], totalItems: 0 }

        const { album } = await useAlbum(() => 'missing')

        expect(album.value).toBeNull()
    })
})
