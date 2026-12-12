import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'

/**
 * Back office navigation, business rule RG-ADM-10.
 */
const { route } = vi.hoisted(() => ({ route: { path: '/admin' } }))

mockNuxtImport('useRoute', () => () => route)

describe('useAdminNavigation', () => {
    it('CT-UF-16 · five sections, in the intended order', () => {
        expect(useAdminNavigation().links.map(link => [link.label, link.path])).toEqual([
            ['Tableau de bord', '/admin'],
            ['Photos', '/admin/photos'],
            ['Albums', '/admin/albums'],
            ['Catégories', '/admin/categories'],
            ['Messages', '/admin/messages'],
        ])
    })

    it.each([
        ['/admin', ['Tableau de bord']],
        ['/admin/', ['Tableau de bord']],
        ['/admin/photos', ['Photos']],
        ['/admin/photos/12', ['Photos']],
        ['/admin/photosx', []],
        ['/gallery', []],
    ])('CT-UF-16 · on %s, active section: %j', (path, active) => {
        route.path = path
        const { links, isActive } = useAdminNavigation()

        expect(links.filter(link => isActive(link.path)).map(link => link.label)).toEqual(active)
    })
})
