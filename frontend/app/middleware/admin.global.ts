/**
 * Back office route guard (issue #25).
 *
 * Global rather than declared page by page: every route under /admin is
 * protected by default, and a page added later cannot be left unprotected
 * by mistake. Only the login page stays open.
 *
 * It is only an interface convenience. Security relies on the API, which
 * checks the token and the role on every operation: bypassing this guard
 * would at best show empty screens.
 */
export default defineNuxtRouteMiddleware(async (to) => {
    const isBackOffice = to.path === '/admin' || to.path.startsWith('/admin/')

    // The back office is rendered in the browser: the server has nothing to
    // guard.
    if (import.meta.server || !isBackOffice) {
        return
    }

    const session = useSession()
    const loggedIn = await session.restore()

    if (to.path === '/admin/login') {
        // Already logged in: no need to see the form again.
        if (loggedIn && session.isAdmin.value) {
            return navigateTo(returnPath(to.query.redirect), { replace: true })
        }

        return
    }

    if (!loggedIn) {
        return navigateTo({ path: '/admin/login', query: { redirect: to.fullPath } })
    }

    // A valid account without ROLE_ADMIN has nothing to do here: its session
    // is closed so as not to leave a useless token in circulation.
    if (!session.isAdmin.value) {
        await session.logout()

        return navigateTo({ path: '/admin/login', query: { reason: 'denied' } })
    }
})
