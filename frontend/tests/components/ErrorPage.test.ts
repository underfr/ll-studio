import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ErrorPage from '~/error.vue'

/**
 * Global error page, business rules RG-ERR-02 to RG-ERR-04.
 */
const { state } = vi.hoisted(() => ({
    state: {
        clearError: vi.fn(),
        heads: [] as unknown[],
    },
}))

mockNuxtImport('clearError', () => state.clearError)
mockNuxtImport('useHead', () => (head: unknown) => {
    state.heads.push(typeof head === 'function' ? head() : head)
})

beforeEach(() => {
    state.clearError.mockReset()
    state.heads.length = 0
})

async function mount(error: Record<string, unknown>) {
    return mountSuspended(ErrorPage, { props: { error } })
}

/** Did the page ask not to be indexed? */
const notIndexable = () => state.heads.some(head =>
    (head as { meta?: Array<{ name?: string, content?: string }> })?.meta
        ?.some(meta => meta.name === 'robots' && meta.content === 'noindex'))

describe('Error page', () => {
    it('CT-CF-40 · on a 404, shows the message provided by the application', async () => {
        const page = await mount({ statusCode: 404, statusMessage: 'Cette série n’existe pas.', data: { detail: 'Cette série n’existe pas.' } })

        expect(page.get('.section__kicker').text()).toBe('Erreur 404')
        expect(page.get('.error-page__title').text()).toBe('Cette page n\'existe pas.')
        expect(page.get('.error-page__message').text()).toBe('Cette série n’existe pas.')
    })

    it('CT-CF-41 · without a message from the application, never shows the Nuxt one nor the requested address', async () => {
        const page = await mount({ statusCode: 404, statusMessage: 'Page not found: /made-up-address' })

        expect(page.get('.error-page__message').text()).toBe('Cette adresse ne correspond à aucune page du site.')
        expect(page.text()).not.toContain('/made-up-address')
        expect(page.text()).not.toContain('Page not found')
    })

    it('CT-CF-42 · on a 500, shows a fixed message and no link to the gallery', async () => {
        const page = await mount({ statusCode: 500, statusMessage: 'SQLSTATE[23000] internal detail', message: 'internal trace' })

        expect(page.get('.error-page__title').text()).toBe('Quelque chose s\'est mal passé.')
        expect(page.get('.error-page__message').text()).toBe('Le serveur n\'a pas pu répondre. Vous pouvez réessayer dans un instant.')
        expect(page.text()).not.toContain('SQLSTATE')
        expect(page.text()).not.toContain('Voir la galerie')
    })

    it('CT-CF-43 · its links really leave the error screen, and the page cannot be indexed', async () => {
        const page = await mount({ statusCode: 404 })

        expect(notIndexable()).toBe(true)

        await page.get('a.button').trigger('click')
        expect(state.clearError).toHaveBeenLastCalledWith({ redirect: '/' })

        await page.get('a.section__link').trigger('click')
        expect(state.clearError).toHaveBeenLastCalledWith({ redirect: '/gallery' })
    })
})
