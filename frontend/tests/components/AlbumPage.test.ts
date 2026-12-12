import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import AlbumPage from '~/pages/albums/[slug].vue'
import { album, collection, photo } from '../support/data'

/**
 * Album page, mocked API. Business rules RG-SER-04 and RG-SER-06.
 */
const { state } = vi.hoisted(() => ({ state: { album: null as unknown, photos: null as unknown } }))

mockNuxtImport('useAlbum', () => async () => ({ album: computed(() => state.album) }))
mockNuxtImport('usePhotos', () => () => ({ data: ref(state.photos) }))

describe('Album page', () => {
    it('CT-CF-35 · without a cover, uses its first published photo as the banner', async () => {
        state.album = album({ coverPhoto: undefined })
        state.photos = collection([photo(3), photo(4)])

        const page = await mountSuspended(AlbumPage, { route: '/albums/puy-du-fou-2024' })

        expect(page.get('.album-cover__photo').attributes('src')).toContain('/photo-3.jpg')
    })

    it('CT-CF-35 · without any published photo, tells the visitor so', async () => {
        state.album = album({ coverPhoto: undefined, photoCount: 0 })
        state.photos = collection([])

        const page = await mountSuspended(AlbumPage, { route: '/albums/puy-du-fou-2024' })

        expect(page.get('.album__empty').text()).toBe('Cette série ne contient encore aucune photographie publiée.')
        expect(page.find('.album-cover__photo').exists()).toBe(false)
    })
})
