import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import HomePage from '~/pages/index.vue'
import type { CollectionParams } from '~/types/api'
import { album, category, collection, photos } from '../support/data'

/**
 * Home page, mocked API. Business rules RG-ACC.
 */
const { state } = vi.hoisted(() => ({
    state: {
        photos: null as unknown,
        albums: null as unknown,
        categories: null as unknown,
        requests: {} as Record<string, CollectionParams>,
    },
}))

mockNuxtImport('usePhotos', () => (params: () => CollectionParams) => {
    state.requests.photos = params()

    return { data: ref(state.photos) }
})
mockNuxtImport('useAlbums', () => (params: () => CollectionParams) => {
    state.requests.albums = params()

    return { data: ref(state.albums) }
})
mockNuxtImport('useCategories', () => () => ({ data: ref(state.categories) }))

beforeEach(() => {
    state.requests = {}
})

describe('Home page', () => {
    it('CT-CF-34 · opens on the most recent photo, shows the albums and features the second photo', async () => {
        state.photos = collection(photos(2))
        state.albums = collection([1, 2, 3, 4].map(n => album({ '@id': `/api/albums/${n}`, 'slug': `album-${n}` })))
        state.categories = collection([category('Spectacle'), category('Voiture'), category('Animaux')])

        const page = await mountSuspended(HomePage, { route: '/' })

        expect(state.requests.photos).toMatchObject({ itemsPerPage: 2 })
        expect(state.requests.albums).toMatchObject({ itemsPerPage: 4 })
        expect(page.get('.hero-banner__photo').attributes('src')).toContain('/photo-1.jpg')
        expect(page.findAll('a.album-card')).toHaveLength(4)
        expect(page.get('.about__visual img').attributes('src')).toContain('/photo-2.jpg')
        expect(page.findAll('.about__stats dd').map(stat => stat.text())).toContain('3')
        expect(page.find('.marquee').exists()).toBe(true)
    })

    it('CT-CF-34 · without content, keeps a hero banner without an image and drops albums and categories', async () => {
        state.photos = collection([])
        state.albums = collection([])
        state.categories = collection([])

        const page = await mountSuspended(HomePage, { route: '/' })

        expect(page.find('.hero-banner').exists()).toBe(true)
        expect(page.find('.hero-banner__photo').exists()).toBe(false)
        expect(page.find('a.album-card').exists()).toBe(false)
        expect(page.text()).not.toContain('Albums en vedette')
        expect(page.find('.marquee').exists()).toBe(false)
    })
})
