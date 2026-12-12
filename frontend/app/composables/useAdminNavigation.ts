import type { NavigationLink } from '~/composables/usePublicNavigation'

/**
 * Single source of the back office navigation.
 *
 * Same principle as usePublicNavigation: the desktop sidebar and the mobile
 * top bar read the same list.
 */
const ADMIN_LINKS: readonly NavigationLink[] = [
    { label: 'Tableau de bord', path: '/admin' },
    { label: 'Photos', path: '/admin/photos' },
    { label: 'Albums', path: '/admin/albums' },
    { label: 'Catégories', path: '/admin/categories' },
    { label: 'Messages', path: '/admin/messages' },
]

/**
 * Back office navigation links and the rule that highlights the current one.
 *
 * @returns the links and isActive(path), true when the path is the current
 *          section
 */
export function useAdminNavigation() {
    const route = useRoute()

    /**
     * The dashboard is only active on /admin exactly: every other section
     * also starts with /admin. Sections stay active on their sub-pages, so
     * /admin/photos/12 highlights "Photos".
     */
    function isActive(path: string): boolean {
        if (path === '/admin') {
            return route.path === '/admin' || route.path === '/admin/'
        }

        return route.path === path || route.path.startsWith(`${path}/`)
    }

    return {
        links: ADMIN_LINKS,
        isActive,
    }
}
