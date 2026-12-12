import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import AlbumsPage from '~/pages/albums/index.vue'
import { collection } from '../support/data'

/**
 * Albums page, mocked API. Business rule RG-SER-01.
 */
mockNuxtImport('useAlbums', () => () => ({ data: ref(collection([])) }))
mockNuxtImport('useCategories', () => () => ({ data: ref(collection([])) }))

describe('Albums page', () => {
    it('CT-CF-33 · without any album, shows the empty state and a zero counter', async () => {
        const page = await mountSuspended(AlbumsPage, { route: '/albums?category=animaux' })

        expect(page.get('.albums__count').text()).toBe('0 série')
        expect(page.get('.albums__empty').text()).toBe('Aucune série publiée dans cette catégorie pour le moment.')
        expect(page.find('.albums__grid').exists()).toBe(false)
    })
})
