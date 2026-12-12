import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GalleryPage from '~/pages/gallery/index.vue'
import type { CollectionParams } from '~/types/api'
import { collection, photos } from '../support/data'

/**
 * Gallery page, mocked API. Business rules RG-GAL.
 */
const { state } = vi.hoisted(() => ({
    state: {
        params: [] as Array<() => CollectionParams>,
        response: null as unknown,
    },
}))

mockNuxtImport('usePhotos', () => (params: () => CollectionParams) => {
    state.params.push(params)

    return { data: computed(() => state.response) }
})
mockNuxtImport('useCategories', () => () => ({ data: ref(collection([])) }))

/** Parameters of the photo request, as they are right now. */
const request = () => state.params.at(-1)!()

const mounted: Array<{ unmount: () => void }> = []

beforeEach(() => {
    state.params.length = 0
})

afterEach(() => {
    mounted.splice(0).forEach(page => page.unmount())
})

async function mount(route = '/gallery') {
    const page = await mountSuspended(GalleryPage, { route })
    mounted.push(page)

    return page
}

const loadMoreButton = (page: Awaited<ReturnType<typeof mount>>) =>
    page.findAll('button').find(button => button.text() === 'Charger plus')

describe('Gallery page', () => {
    it('CT-CF-30 · announces the total, offers to load more, then requests one more batch', async () => {
        state.response = collection(photos(24), 30)
        const page = await mount()

        expect(page.get('.gallery__count').text()).toBe('30 photographies')
        expect(request().itemsPerPage).toBe(24)

        await loadMoreButton(page)!.trigger('click')

        expect(request().itemsPerPage).toBe(48)
    })

    it('CT-CF-30 · offers nothing more once everything is displayed', async () => {
        state.response = collection(photos(24), 24)
        const page = await mount()

        expect(loadMoreButton(page)).toBeUndefined()
    })

    it('CT-CF-31 · changing category starts again from the first batch', async () => {
        state.response = collection(photos(24), 30)
        const page = await mount()
        await loadMoreButton(page)!.trigger('click')
        expect(request().itemsPerPage).toBe(48)

        await navigateTo('/gallery?category=voiture')
        await flushPromises()

        expect(request()).toMatchObject({ 'itemsPerPage': 24, 'category.slug': 'voiture' })
    })

    it('CT-CF-32 · agrees the counter in the singular and opens the lightbox on the chosen tile', async () => {
        state.response = collection(photos(1), 1)
        const page = await mount()

        expect(page.get('.gallery__count').text()).toBe('1 photographie')

        await page.get('button.tile').trigger('click')
        await flushPromises()

        // The lightbox is no longer teleported since #68: it is inside the page.
        expect(page.get('dialog.lightbox').attributes('aria-label')).toBe('Photographie : Photographie 1')
    })
})
