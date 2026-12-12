import type { Account } from '~/types/api'

/**
 * Back office session (issue #25).
 *
 * The access token (1 h) only lives in memory: it is written neither to a
 * readable cookie nor to localStorage, where an injected script could read
 * it. It is therefore lost on every reload, and restored by
 * /api/token/refresh from the HttpOnly cookie that the API set at login and
 * that JavaScript never sees (issue #62).
 *
 * Since the back office is rendered in the browser only (routeRules in
 * nuxt.config.ts), these functions never run on the Nuxt server: no token
 * can end up in the HTML or in the payload of a page.
 */

type RequestOptions = NonNullable<Parameters<typeof $fetch>[1]>

/** State shared by every useSession() caller, through useState('session'). */
interface SessionState {
    /** Access token, null until a login or a refresh succeeds. */
    token: string | null
    /** Logged-in account, loaded from /api/me. */
    account: Account | null
    /**
     * True once the API has been asked at least once. Without a session, the
     * guard redirects to the login page, which goes through the guard again:
     * without this flag, every visit would trigger two refreshes doomed to
     * fail instead of one.
     */
    checked: boolean
}

/** Login page, the only back office page open without a session. */
const LOGIN_PAGE = '/admin/login'

/**
 * Refresh in progress, shared by every caller.
 *
 * The refresh token is single use: if two expired requests each started
 * their own refresh, the second would present a token already consumed,
 * would be denied, and would close the session. Simultaneous callers
 * therefore wait for the same promise.
 */
let pendingRefresh: Promise<boolean> | null = null

/**
 * Path to go back to after login, taken from the `redirect` query parameter.
 *
 * Only back office paths are accepted. Without this filter, a crafted link
 * such as "/admin/login?redirect=//third-party.example" would send the
 * administrator, just logged in, to another site.
 *
 * @param value raw value of the query parameter
 * @returns the value when it is a back office path other than the login
 *          page, "/admin" otherwise
 */
export function returnPath(value: unknown): string {
    if (typeof value !== 'string') {
        return '/admin'
    }

    const isBackOffice = value === '/admin'
        || value.startsWith('/admin/')
        || value.startsWith('/admin?')

    if (!isBackOffice || value.startsWith(LOGIN_PAGE)) {
        return '/admin'
    }

    return value
}

/**
 * HTTP status of an error thrown by $fetch, if there is one.
 *
 * @returns the status code, undefined for a network error
 */
export function errorStatus(error: unknown): number | undefined {
    return (error as { statusCode?: number } | null)?.statusCode
}

/**
 * Back office session: login, logout, restoration after a reload and
 * authenticated requests with transparent token renewal.
 *
 * @returns the logged-in account, whether it is an administrator, and the
 *          login, restore, logout and request functions
 */
export function useSession() {
    const state = useState<SessionState>('session', () => ({ token: null, account: null, checked: false }))
    const api = useNuxtApp().$api as typeof $fetch

    // Captured now: after an await, useRoute and navigateTo no longer have
    // access to the application context.
    const router = useRouter()

    const account = computed(() => state.value.account)
    const isAdmin = computed(() => state.value.account?.roles?.includes('ROLE_ADMIN') ?? false)

    /**
     * Forgets the session in the browser, without telling the API. The state
     * stays "checked": we now know that no session is open.
     */
    function forget(): void {
        state.value = { token: null, account: null, checked: true }
    }

    /**
     * Gets a new access token from the cookie.
     *
     * @returns false when the cookie is missing, expired or revoked
     */
    function refresh(): Promise<boolean> {
        pendingRefresh ??= api<{ token: string }>('/api/token/refresh', {
            method: 'POST',
            // Required for the browser to attach the cookie to a request
            // sent to another origin than the page's.
            credentials: 'include',
        })
            .then(({ token }) => {
                state.value.token = token

                return true
            })
            .catch(() => {
                forget()

                return false
            })
            .finally(() => {
                pendingRefresh = null
            })

        return pendingRefresh
    }

    /**
     * Authenticated request to the API.
     *
     * A 401 most often means that the access token has expired: the request
     * is replayed once after a refresh. If the refresh fails in turn, the
     * session is over and the administrator is sent back to the login page,
     * with what is needed to come back to the page they were on.
     *
     * @param path API path
     * @param options $fetch options; the Authorization header is added
     * @returns the response body
     * @throws the $fetch error for any status other than 401, or an Error
     *         when the session has expired (after redirecting to login)
     */
    async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
        const call = () => {
            const headers = new Headers(options.headers as HeadersInit | undefined)
            headers.set('Authorization', `Bearer ${state.value.token}`)

            return api<T>(path, { ...options, headers })
        }

        if (!state.value.token && !(await refresh())) {
            return expireSession()
        }

        try {
            return await call()
        }
        catch (error) {
            if (errorStatus(error) !== 401) {
                throw error
            }

            if (!(await refresh())) {
                return expireSession()
            }

            return await call()
        }
    }

    /**
     * Ends an expired session: forgets it, then redirects to the login page
     * with the reason and the current path to come back to.
     *
     * @throws always, so that the caller does not go on as if the request
     *         had succeeded
     */
    async function expireSession(): Promise<never> {
        forget()

        await router.push({
            path: LOGIN_PAGE,
            query: {
                reason: 'expired',
                redirect: returnPath(router.currentRoute.value.fullPath),
            },
        })

        throw new Error('Session expirée.')
    }

    /** Loads the account of the token bearer from /api/me. */
    async function loadAccount(): Promise<void> {
        state.value.account = await request<Account>('/api/me')
    }

    /**
     * Opens a session. API errors (401, 429...) are propagated as is: the
     * login screen words them.
     *
     * @param email login identifier
     * @param password clear-text password, sent once and never stored
     * @throws the $fetch error when the API refuses the credentials
     */
    async function login(email: string, password: string): Promise<void> {
        const { token } = await api<{ token: string }>('/api/login', {
            method: 'POST',
            body: { email, password },
            // Without this option, the browser would ignore the refresh token
            // cookie set by the response.
            credentials: 'include',
        })

        state.value.token = token
        await loadAccount()
    }

    /**
     * Restores the session after a page reload.
     *
     * @returns true when a session is open, without ever throwing: an
     *          unreachable API counts as no session here
     */
    async function restore(): Promise<boolean> {
        if (state.value.account) {
            return true
        }

        if (state.value.checked) {
            return false
        }

        state.value.checked = true

        if (!(await refresh())) {
            return false
        }

        try {
            await loadAccount()

            return true
        }
        catch {
            forget()

            return false
        }
    }

    /**
     * Closes the session: the API revokes the refresh token and clears the
     * cookie. The session is forgotten in the browser even when the API does
     * not answer, so that it never looks open when it is not.
     */
    async function logout(): Promise<void> {
        try {
            await api('/api/token/invalidate', { method: 'POST', credentials: 'include' })
        }
        catch {
            // Nothing to report: without a valid cookie, the session is
            // already closed.
        }
        finally {
            forget()
        }
    }

    return {
        account,
        isAdmin,
        login,
        restore,
        logout,
        request,
    }
}
