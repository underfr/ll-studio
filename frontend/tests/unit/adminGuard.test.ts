import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RouteLocationNormalized } from 'vue-router'
import guard from '~/middleware/admin.global'

/**
 * Back office route guard, business rules RG-ADM-01 to RG-ADM-03 and RG-ADM-05.
 *
 * The session is a test double: what is checked here is the decision the
 * guard makes depending on the session state, not the session itself.
 */
const { session, navigation } = vi.hoisted(() => ({
    session: {
        restore: vi.fn(),
        logout: vi.fn(),
        isAdmin: { value: false },
    },
    navigation: vi.fn(),
}))

mockNuxtImport('useSession', () => () => session)
mockNuxtImport('navigateTo', () => navigation)

function route(path: string): RouteLocationNormalized {
    const url = new URL(path, 'http://example.test')

    return {
        path: url.pathname,
        fullPath: path,
        query: Object.fromEntries(url.searchParams),
    } as unknown as RouteLocationNormalized
}

/** Runs the guard towards the given target, from the home page. */
function guardNavigation(target: string) {
    return guard(route(target), route('/'))
}

function sessionState(loggedIn: boolean, admin = loggedIn) {
    session.restore.mockResolvedValue(loggedIn)
    session.isAdmin.value = admin
}

beforeEach(() => {
    session.restore.mockReset()
    session.logout.mockReset()
    navigation.mockReset()
})

describe('Back office route guard', () => {
    it('CT-UF-17 · ignores public pages', async () => {
        await guardNavigation('/gallery')
        await guardNavigation('/administrator')

        expect(session.restore).not.toHaveBeenCalled()
        expect(navigation).not.toHaveBeenCalled()
    })

    it('CT-UF-17 · without a session, redirects to the login page with the requested page', async () => {
        sessionState(false)

        await guardNavigation('/admin/photos?page=2')

        expect(navigation).toHaveBeenCalledWith({ path: '/admin/login', query: { redirect: '/admin/photos?page=2' } })
    })

    it('CT-UF-17 · lets a logged-in administrator through', async () => {
        sessionState(true)

        expect(await guardNavigation('/admin/photos')).toBeUndefined()
        expect(navigation).not.toHaveBeenCalled()
    })

    it('CT-UF-17 · closes the session of an account without ROLE_ADMIN and says so', async () => {
        sessionState(true, false)

        await guardNavigation('/admin')

        expect(session.logout).toHaveBeenCalledOnce()
        expect(navigation).toHaveBeenCalledWith({ path: '/admin/login', query: { reason: 'denied' } })
    })

    it('CT-UF-17 · leaves the login page open without a session', async () => {
        sessionState(false)

        expect(await guardNavigation('/admin/login')).toBeUndefined()
        expect(navigation).not.toHaveBeenCalled()
    })

    it.each([
        ['/admin/login?redirect=/admin/albums', '/admin/albums'],
        ['/admin/login?redirect=//third-party.example', '/admin'],
        ['/admin/login', '/admin'],
    ])('CT-UF-17 · already logged in, %s redirects to %s', async (target, expected) => {
        sessionState(true)

        await guardNavigation(target)

        expect(navigation).toHaveBeenCalledWith(expected, { replace: true })
    })
})
