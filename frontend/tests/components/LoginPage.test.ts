import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LoginPage from '~/pages/admin/login.vue'

/**
 * Login screen, business rules RG-ADM-02 to RG-ADM-04 and RG-ADM-07.
 *
 * The session is a test double: the screen is judged on what it displays and
 * on what it asks of the session, depending on the answer it gets.
 */
const { session, navigation } = vi.hoisted(() => ({
    session: {
        login: vi.fn(),
        logout: vi.fn(),
        // Called by the global route guard when the test sets the route.
        restore: vi.fn(),
        isAdmin: { value: true },
    },
    navigation: vi.fn(),
}))

mockNuxtImport('useSession', () => () => session)
mockNuxtImport('navigateTo', () => navigation)

const mounted: Array<{ unmount: () => void }> = []

beforeEach(() => {
    session.login.mockReset()
    session.logout.mockReset()
    session.restore.mockReset().mockResolvedValue(false)
    session.isAdmin.value = true
    navigation.mockReset()
})

afterEach(() => {
    mounted.splice(0).forEach(wrapper => wrapper.unmount())
})

async function page(route = '/admin/login') {
    const wrapper = await mountSuspended(LoginPage, { route, attachTo: document.body })
    mounted.push(wrapper)

    return wrapper
}

async function submit(wrapper: Awaited<ReturnType<typeof page>>, email: string, password: string) {
    await wrapper.get('input[name="email"]').setValue(email)
    await wrapper.get('input[name="password"]').setValue(password)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
}

const alertText = (wrapper: Awaited<ReturnType<typeof page>>) => wrapper.get('[role="alert"]').text()

function httpError(statusCode: number, data: unknown = {}) {
    return Object.assign(new Error(`HTTP ${statusCode}`), { statusCode, data })
}

describe('Login screen', () => {
    it('CT-CF-51 · an incomplete submission flags each field and moves the focus to the first one', async () => {
        const wrapper = await page()

        await submit(wrapper, '   ', '')

        expect(wrapper.findAll('.field__error').map(message => message.text())).toEqual([
            'Indiquez votre adresse e-mail.',
            'Indiquez votre mot de passe.',
        ])
        expect(document.activeElement?.getAttribute('name')).toBe('email')
        expect(session.login).not.toHaveBeenCalled()
    })

    it('CT-CF-51 · the fields work with password managers', async () => {
        const wrapper = await page()

        expect(wrapper.get('input[name="email"]').attributes('autocomplete')).toBe('username')
        expect(wrapper.get('input[name="password"]').attributes('autocomplete')).toBe('current-password')
        expect(wrapper.get('input[name="password"]').attributes('type')).toBe('password')
    })

    it('CT-CF-52 · refused credentials: neutral message, address kept, password to type again', async () => {
        session.login.mockRejectedValue(httpError(401, { code: 401, message: 'Identifiants invalides.' }))
        const wrapper = await page()

        await submit(wrapper, 'admin@ll-studio.test', 'wrong')

        expect(session.login).toHaveBeenCalledWith('admin@ll-studio.test', 'wrong')
        expect(alertText(wrapper)).toBe('Adresse e-mail ou mot de passe incorrect.')
        expect((wrapper.get('input[name="email"]').element as HTMLInputElement).value).toBe('admin@ll-studio.test')
        expect((wrapper.get('input[name="password"]').element as HTMLInputElement).value).toBe('')
        expect(document.activeElement?.getAttribute('name')).toBe('password')
        expect(navigation).not.toHaveBeenCalled()
    })

    it.each([
        [429, { message: 'Trop de tentatives de connexion échouées, veuillez réessayer dans 15 minutes.' }, 'Trop de tentatives de connexion échouées, veuillez réessayer dans 15 minutes.'],
        [429, {}, 'Trop de tentatives de connexion. Réessayez dans quelques minutes.'],
        [500, {}, 'Le service est momentanément indisponible. Réessayez plus tard.'],
    ])('CT-CF-52 · a %i response shows the intended message', async (status, data, expected) => {
        session.login.mockRejectedValue(httpError(status, data))
        const wrapper = await page()

        await submit(wrapper, 'admin@ll-studio.test', 'secret')

        expect(alertText(wrapper)).toBe(expected)
    })

    it.each([
        ['/admin/login?redirect=/admin/albums', '/admin/albums'],
        ['/admin/login?redirect=//third-party.example', '/admin'],
    ])('CT-CF-53 · an administrator logged in from %s lands on %s', async (route, expected) => {
        session.login.mockResolvedValue(undefined)
        const wrapper = await page(route)

        await submit(wrapper, 'admin@ll-studio.test', 'secret')

        expect(navigation).toHaveBeenCalledWith(expected, { replace: true })
    })

    it('CT-CF-53 · an account without ROLE_ADMIN is refused and its session closed straight away', async () => {
        session.login.mockResolvedValue(undefined)
        session.isAdmin.value = false
        const wrapper = await page()

        await submit(wrapper, 'reader@ll-studio.test', 'secret')

        expect(session.logout).toHaveBeenCalledOnce()
        expect(alertText(wrapper)).toBe('Ce compte n\'a pas accès à l\'administration.')
        expect(navigation).not.toHaveBeenCalled()
    })

    it('CT-CF-54 · sent back for an expired session, the screen gives the reason', async () => {
        const wrapper = await page('/admin/login?reason=expired&redirect=/admin/photos')

        expect(wrapper.get('[role="status"]').text())
            .toBe('Votre session a expiré. Reconnectez-vous pour reprendre où vous en étiez.')
        expect(alertText(wrapper)).toBe('')
    })
})
