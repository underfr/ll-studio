import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Public navigation, business rules RG-NAV-01 and RG-NAV-02.
 */
const { route } = vi.hoisted(() => ({ route: { path: '/' } }))

mockNuxtImport('useRoute', () => () => route)

describe('usePublicNavigation', () => {
    beforeEach(() => {
        route.path = '/'
    })

    it('CT-UF-06 · offers four entries, in the order of the mockup', () => {
        expect(usePublicNavigation().links).toEqual([
            { label: 'Accueil', path: '/' },
            { label: 'Galerie', path: '/gallery' },
            { label: 'Albums', path: '/albums' },
            { label: 'Contact', path: '/contact' },
        ])
    })

    it.each([
        ['/', ['/']],
        ['/gallery', ['/gallery']],
        ['/albums', ['/albums']],
        ['/albums/puy-du-fou-2024', ['/albums']],
        ['/albumsx', []],
        ['/contact', ['/contact']],
    ])('CT-UF-05 · on %s, the active entry is %j', (path, active) => {
        route.path = path
        const { links, isActive } = usePublicNavigation()

        expect(links.filter(link => isActive(link.path)).map(link => link.path)).toEqual(active)
    })
})
