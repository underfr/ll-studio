/**
 * Single source of the public navigation.
 *
 * The desktop navbar, the mobile side panel and the footer read the same
 * list: adding an entry here makes it appear everywhere, with no risk of
 * divergence.
 */

/** Entry of a navigation menu. */
export interface NavigationLink {
    /** Displayed label, as it appears on the mockup (in French). */
    label: string
    /** Internal path, passed to <NuxtLink>. */
    path: string
}

const PUBLIC_LINKS: readonly NavigationLink[] = [
    { label: 'Accueil', path: '/' },
    { label: 'Galerie', path: '/gallery' },
    { label: 'Albums', path: '/albums' },
    { label: 'Contact', path: '/contact' },
]

/**
 * Public navigation links and the rule that highlights the current one.
 *
 * @returns the links and isActive(path), true when the path is the current
 *          section
 */
export function usePublicNavigation() {
    const route = useRoute()

    /**
     * The home page is only active on an exact match; the other sections
     * stay active on their sub-pages, so /albums stays highlighted while
     * /albums/puy-du-fou-2024 is displayed.
     */
    function isActive(path: string): boolean {
        if (path === '/') {
            return route.path === '/'
        }

        return route.path === path || route.path.startsWith(`${path}/`)
    }

    return {
        links: PUBLIC_LINKS,
        isActive,
    }
}
