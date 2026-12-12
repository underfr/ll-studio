import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppCategoryFilters from '~/components/AppCategoryFilters.vue'
import GalleryViewToggle from '~/components/GalleryViewToggle.vue'
import { category } from '../support/data'

/**
 * Filters and display mode, business rules RG-GAL-02, RG-GAL-03 and RG-SER-01.
 * The state lives in the URL: so the addresses produced by the links are
 * what gets checked.
 */
const { route } = vi.hoisted(() => ({ route: { path: '/gallery', query: {} as Record<string, string> } }))

mockNuxtImport('useRoute', () => () => route)

/** Query parameters of a link address, and its path. */
function target(link: { attributes: (name: string) => string | undefined }) {
    const url = new URL(link.attributes('href')!, 'http://example.test')

    return { path: url.pathname, params: Object.fromEntries(url.searchParams) }
}

const categories = [category('Spectacle'), category('Voiture')]

beforeEach(() => {
    route.query = {}
})

describe('AppCategoryFilters', () => {
    it('CT-CF-13 · "Tout" removes the filter, a category sets it, the display mode is kept', async () => {
        route.query = { view: 'grid', category: 'voiture' }
        const filters = await mountSuspended(AppCategoryFilters, { props: { categories, active: 'voiture', base: '/gallery' } })
        const [all, spectacle, voiture] = filters.findAll('a')

        expect(target(all!)).toEqual({ path: '/gallery', params: { view: 'grid' } })
        expect(target(spectacle!)).toEqual({ path: '/gallery', params: { view: 'grid', category: 'spectacle' } })
        expect(voiture!.attributes('aria-current')).toBe('true')
        expect(all!.attributes('aria-current')).toBeUndefined()
    })

    it('CT-CF-13 · without a filter, "Tout" is the active entry', async () => {
        const filters = await mountSuspended(AppCategoryFilters, { props: { categories, active: '', base: '/gallery' } })

        expect(filters.findAll('a')[0]!.attributes('aria-current')).toBe('true')
    })

    it('CT-CF-14 · loops back to the given page, here the albums', async () => {
        route.path = '/albums'
        const filters = await mountSuspended(AppCategoryFilters, { props: { categories, active: '', base: '/albums' } })

        for (const link of filters.findAll('a')) {
            expect(target(link).path).toBe('/albums')
        }
    })
})

describe('GalleryViewToggle', () => {
    it('CT-CF-15 · switching mode keeps the category filter', async () => {
        route.query = { category: 'voiture' }
        const toggle = await mountSuspended(GalleryViewToggle, { props: { active: 'masonry' } })
        const [masonry, grid] = toggle.findAll('a')

        expect(target(grid!)).toEqual({ path: '/gallery', params: { category: 'voiture', view: 'grid' } })
        expect(target(masonry!)).toEqual({ path: '/gallery', params: { category: 'voiture' } })
        expect(masonry!.attributes('aria-current')).toBe('true')
        expect(grid!.attributes('aria-current')).toBeUndefined()
    })
})
