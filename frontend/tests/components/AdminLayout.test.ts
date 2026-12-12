import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import AdminLayout from '~/layouts/admin.vue'

/**
 * Back office layout, business rules RG-ADM-09, RG-ADM-10 and RG-ADM-12.
 */
const { session, navigation } = vi.hoisted(() => ({
    session: {
        logout: vi.fn(),
        // The global route guard lets everything through: the test is about
        // the layout.
        restore: vi.fn(),
        isAdmin: { value: true },
    },
    navigation: vi.fn(),
}))

// The account must be a real ref for the layout to unwrap it.
mockNuxtImport('useSession', () => () => ({ ...session, account: ref({ fullName: 'Studio Administration' }) }))
mockNuxtImport('navigateTo', () => navigation)

const mounted: Array<{ unmount: () => void }> = []

beforeEach(() => {
    session.logout.mockReset().mockResolvedValue(undefined)
    session.restore.mockReset().mockResolvedValue(true)
    navigation.mockReset()
})

afterEach(() => {
    mounted.splice(0).forEach(wrapper => wrapper.unmount())
})

async function layout(route = '/admin/photos/12') {
    const wrapper = await mountSuspended(AdminLayout, {
        route,
        slots: { default: () => h('p', { class: 'page-content' }, 'Contenu') },
        // Attached to the document so that focus can be observed.
        attachTo: document.body,
    })
    mounted.push(wrapper)

    return wrapper
}

describe('Back office layout', () => {
    it('CT-CF-55 · back office navigation of its own, active section flagged on a sub-page', async () => {
        const wrapper = await layout()
        const links = wrapper.findAll('.nav__link')

        expect(links.map(link => link.text())).toEqual(['Tableau de bord', 'Photos', 'Albums', 'Catégories', 'Messages'])
        expect(wrapper.findAll('.nav__link[aria-current="page"]').map(link => link.text())).toEqual(['Photos'])
        expect(wrapper.find('.site-header').exists()).toBe(false)
        expect(wrapper.get('.skip-link').attributes('href')).toBe('#main-content')
        expect(wrapper.get('main#main-content .page-content').text()).toBe('Contenu')
    })

    it('CT-CF-55 · shows the logged-in account and goes back to the login page after logging out', async () => {
        const wrapper = await layout()

        expect(wrapper.get('.sidebar__account').text()).toBe('Studio Administration')

        await wrapper.get('.sidebar__logout').trigger('click')
        await flushPromises()

        expect(session.logout).toHaveBeenCalledOnce()
        expect(navigation).toHaveBeenCalledWith('/admin/login')
    })

    it('CT-CF-56 · the mobile panel opens with a button, takes the focus and makes the rest inert', async () => {
        const wrapper = await layout()
        const button = wrapper.get('button[aria-controls="admin-panel"]')

        expect(button.attributes('aria-expanded')).toBe('false')

        await button.trigger('click')
        await flushPromises()

        expect(button.attributes('aria-expanded')).toBe('true')
        expect((wrapper.get('.drawer-toggle').element as HTMLInputElement).checked).toBe(true)
        expect((wrapper.get('.drawer-content').element as HTMLElement).inert).toBe(true)
        expect(document.activeElement?.getAttribute('aria-label')).toBe('Fermer le menu')
    })

    it('CT-CF-56 · Escape closes the panel and gives the focus back to the button', async () => {
        const wrapper = await layout()
        await wrapper.get('button[aria-controls="admin-panel"]').trigger('click')
        await flushPromises()

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        await flushPromises()

        expect((wrapper.get('.drawer-toggle').element as HTMLInputElement).checked).toBe(false)
        expect((wrapper.get('.drawer-content').element as HTMLElement).inert).toBe(false)
        expect(document.activeElement?.getAttribute('aria-label')).toBe('Ouvrir le menu')
    })

    it('CT-CF-56 · a link of the panel closes it, even the one of the displayed section', async () => {
        const wrapper = await layout('/admin/photos')
        await wrapper.get('button[aria-controls="admin-panel"]').trigger('click')
        await flushPromises()

        await wrapper.findAll('.nav__link').find(link => link.text() === 'Photos')!.trigger('click')
        await flushPromises()

        expect(wrapper.get('button[aria-controls="admin-panel"]').attributes('aria-expanded')).toBe('false')
    })
})
