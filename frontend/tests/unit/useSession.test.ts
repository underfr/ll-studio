import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Back office session, business rules RG-ADM-03 and RG-ADM-06 to RG-ADM-09.
 *
 * $api is replaced on the Nuxt application itself: useState stays the real
 * one, so the observed state is the one the pages would see. The router is
 * replaced to observe the redirection to the login page.
 */
const { api, router } = vi.hoisted(() => ({
    api: vi.fn(),
    router: {
        push: vi.fn(),
        currentRoute: { value: { fullPath: '/admin/photos?page=2' } },
    },
}))

mockNuxtImport('useNuxtApp', original => () => {
    const app = original()

    return new Proxy(app, { get: (target, key) => (key === '$api' ? api : Reflect.get(target, key)) })
})

// The real router stays in place for Nuxt: only push and the current route
// are replaced.
mockNuxtImport('useRouter', original => () => {
    const real = original()

    return new Proxy(real, {
        get: (target, key) => (key in router ? router[key as keyof typeof router] : Reflect.get(target, key)),
    })
})

const ADMIN = { '@id': '/api/users/1', 'firstName': 'Studio', 'fullName': 'Studio Admin', 'roles': ['ROLE_ADMIN', 'ROLE_USER'] }

/** Error as thrown by $fetch, status included. */
function httpError(statusCode: number, data: unknown = {}) {
    return Object.assign(new Error(`HTTP ${statusCode}`), { statusCode, data })
}

/** Calls received by $api, reduced to the path and the relevant options. */
function calls() {
    return api.mock.calls.map(([path, options]) => ({
        path,
        method: options?.method ?? 'GET',
        credentials: options?.credentials,
        authorization: options?.headers instanceof Headers ? options.headers.get('Authorization') : undefined,
    }))
}

beforeEach(() => {
    api.mockReset()
    router.push.mockReset()
    clearNuxtState('session')
    localStorage.clear()
    sessionStorage.clear()
})

describe('returnPath', () => {
    it.each([
        ['/admin', '/admin'],
        ['/admin/photos', '/admin/photos'],
        ['/admin/photos/12?view=list', '/admin/photos/12?view=list'],
        ['/admin?tab=1', '/admin?tab=1'],
    ])('CT-UF-09 · follows a back office path: %s', (value, expected) => {
        expect(returnPath(value)).toBe(expected)
    })

    it.each([
        ['missing', undefined],
        ['a number', 42],
        ['an address without a scheme', '//third-party.example'],
        ['an absolute address', 'https://third-party.example/admin'],
        ['a public path', '/gallery'],
        ['a path that merely starts with admin', '/administrator'],
        ['the login page', '/admin/login'],
        ['the login page with a return path', '/admin/login?redirect=/admin/photos'],
    ])('CT-UF-09 · falls back to the dashboard for %s', (_case, value) => {
        expect(returnPath(value)).toBe('/admin')
    })
})

describe('useSession', () => {
    it('CT-UF-10 · logging in sends the cookie, then reads the account with the token, without storing anything', async () => {
        api.mockResolvedValueOnce({ token: 'token-1' }).mockResolvedValueOnce(ADMIN)
        const session = useSession()

        await session.login('admin@ll-studio.test', 'secret')

        expect(calls()).toEqual([
            { path: '/api/login', method: 'POST', credentials: 'include', authorization: undefined },
            { path: '/api/me', method: 'GET', credentials: undefined, authorization: 'Bearer token-1' },
        ])
        expect(api.mock.calls[0]![1].body).toEqual({ email: 'admin@ll-studio.test', password: 'secret' })
        expect(session.account.value?.fullName).toBe('Studio Admin')
        expect(session.isAdmin.value).toBe(true)
        expect(localStorage.length).toBe(0)
        expect(sessionStorage.length).toBe(0)
        expect(document.cookie).not.toContain('token-1')
    })

    it('CT-UF-11 · a request refused with a 401 is replayed once with the renewed token', async () => {
        api.mockResolvedValueOnce({ token: 'old' }).mockResolvedValueOnce(ADMIN)
        const session = useSession()
        await session.login('admin@ll-studio.test', 'secret')
        api.mockReset()

        api.mockRejectedValueOnce(httpError(401))
            .mockResolvedValueOnce({ token: 'new' })
            .mockResolvedValueOnce({ totalItems: 3 })

        const result = await session.request('/api/photos')

        expect(result).toEqual({ totalItems: 3 })
        expect(calls()).toEqual([
            { path: '/api/photos', method: 'GET', credentials: undefined, authorization: 'Bearer old' },
            { path: '/api/token/refresh', method: 'POST', credentials: 'include', authorization: undefined },
            { path: '/api/photos', method: 'GET', credentials: undefined, authorization: 'Bearer new' },
        ])
    })

    it('CT-UF-11 · an error other than 401 is passed on without refreshing', async () => {
        api.mockResolvedValueOnce({ token: 'token' }).mockResolvedValueOnce(ADMIN)
        const session = useSession()
        await session.login('admin@ll-studio.test', 'secret')
        api.mockReset()
        api.mockRejectedValueOnce(httpError(422))

        await expect(session.request('/api/photos')).rejects.toMatchObject({ statusCode: 422 })
        expect(calls().map(call => call.path)).toEqual(['/api/photos'])
    })

    it('CT-UF-12 · if the refresh fails, the session is forgotten and the user goes back to the login page', async () => {
        api.mockResolvedValueOnce({ token: 'token' }).mockResolvedValueOnce(ADMIN)
        const session = useSession()
        await session.login('admin@ll-studio.test', 'secret')
        api.mockReset()
        api.mockRejectedValueOnce(httpError(401)).mockRejectedValueOnce(httpError(401))

        await expect(session.request('/api/photos')).rejects.toThrow('Session expirée.')

        expect(session.account.value).toBeNull()
        expect(router.push).toHaveBeenCalledWith({
            path: '/admin/login',
            query: { reason: 'expired', redirect: '/admin/photos?page=2' },
        })
    })

    it('CT-UF-13 · simultaneous requests only trigger one refresh', async () => {
        const session = useSession()
        let release!: (value: { token: string }) => void
        api.mockImplementation((path: string) => path === '/api/token/refresh'
            ? new Promise((resolve) => { release = resolve })
            : Promise.resolve({ path }))

        const requests = Promise.all([
            session.request('/api/photos'),
            session.request('/api/albums'),
            session.request('/api/categories'),
        ])
        await Promise.resolve()
        release({ token: 'shared' })
        await requests

        const paths = calls().map(call => call.path)
        expect(paths.filter(path => path === '/api/token/refresh')).toHaveLength(1)
        expect(calls().filter(call => call.path !== '/api/token/refresh').map(call => call.authorization))
            .toEqual(['Bearer shared', 'Bearer shared', 'Bearer shared'])
    })

    it('CT-UF-14 · restoring reopens the session through the cookie, then no longer queries the API', async () => {
        api.mockResolvedValueOnce({ token: 'restored' }).mockResolvedValueOnce(ADMIN)
        const session = useSession()

        expect(await session.restore()).toBe(true)
        expect(await session.restore()).toBe(true)

        expect(calls().map(call => call.path)).toEqual(['/api/token/refresh', '/api/me'])
        expect(session.account.value?.firstName).toBe('Studio')
    })

    it('CT-UF-14 · without a session, the API is only queried once', async () => {
        api.mockRejectedValue(httpError(401))
        const session = useSession()

        expect(await session.restore()).toBe(false)
        expect(await session.restore()).toBe(false)

        expect(calls().map(call => call.path)).toEqual(['/api/token/refresh'])
    })

    it('CT-UF-14 · an unreachable API amounts to no session, without throwing', async () => {
        api.mockResolvedValueOnce({ token: 'token' }).mockRejectedValueOnce(new TypeError('Failed to fetch'))
        const session = useSession()

        expect(await session.restore()).toBe(false)
        expect(session.account.value).toBeNull()
    })

    it('CT-UF-15 · logging out revokes the session on the API side, and forgets it even if the API fails', async () => {
        api.mockResolvedValueOnce({ token: 'token' }).mockResolvedValueOnce(ADMIN)
        const session = useSession()
        await session.login('admin@ll-studio.test', 'secret')
        api.mockReset()
        api.mockRejectedValueOnce(new TypeError('Failed to fetch'))

        await session.logout()

        expect(calls()).toEqual([
            { path: '/api/token/invalidate', method: 'POST', credentials: 'include', authorization: undefined },
        ])
        expect(session.account.value).toBeNull()
        expect(session.isAdmin.value).toBe(false)
    })
})
