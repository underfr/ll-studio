import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import AppFooter from '~/components/AppFooter.vue'
import AppHeader from '~/components/AppHeader.vue'
import AppMobileMenu from '~/components/AppMobileMenu.vue'

/**
 * Public navigation, business rules RG-NAV.
 */
const mounted: Array<{ unmount: () => void }> = []
const added: HTMLElement[] = []

afterEach(() => {
    mounted.splice(0).forEach(wrapper => wrapper.unmount())
    added.splice(0).forEach(element => element.remove())
    document.getElementById('__nuxt')?.removeAttribute('inert')
})

async function menu() {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    added.push(trigger)
    trigger.focus()

    const wrapper = await mountSuspended(AppMobileMenu, {
        props: {
            'open': false,
            'onUpdate:open': (value: boolean) => wrapper.setProps({ open: value }),
        },
        attachTo: document.body,
    })
    mounted.push(wrapper)

    await wrapper.setProps({ open: true })
    await flushPromises()

    return { wrapper, trigger }
}

describe('AppMobileMenu', () => {
    it('CT-CF-20 · on opening, focus goes to the close button and the panel carries the expected id', async () => {
        await menu()

        expect(document.activeElement?.getAttribute('aria-label')).toBe('Fermer le menu')
        expect(document.getElementById('mobile-menu')?.getAttribute('role')).toBe('dialog')
        // The panel is outside #__nuxt, which holds the whole site: the entire
        // page becomes inert. Scroll locking, done by the daisyUI stylesheet,
        // is checked end to end (CT-E2E-03).
        expect(document.getElementById('__nuxt')?.inert).toBe(true)
    })

    it.each([
        ['the Escape key', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))],
        ['a click on the overlay', () => document.querySelector<HTMLElement>('.mobile-menu__overlay')!.click()],
        ['a click on a link', () => document.querySelector<HTMLElement>('.mobile-menu__link')!.click()],
    ])('CT-CF-20 · closes with %s and gives the focus back', async (_gesture, close) => {
        const { wrapper, trigger } = await menu()

        close()
        await flushPromises()

        expect(wrapper.props('open')).toBe(false)
        expect(document.activeElement).toBe(trigger)
        expect(document.getElementById('__nuxt')?.inert).toBe(false)
    })
})

describe('AppHeader', () => {
    it('CT-CF-21 · offers the four sections, the Admin link, an inert EN button and a burger tied to the panel', async () => {
        const header = await mountSuspended(AppHeader)
        mounted.push(header)

        const sections = header.findAll('.nav__link').map(link => link.text())
        expect(sections).toEqual(['Accueil', 'Galerie', 'Albums', 'Contact'])
        expect(header.get('a.nav__admin').attributes('href')).toBe('/admin')

        const languageButtons = header.findAll('button').filter(button => button.text() === 'EN')
        expect(languageButtons.length).toBeGreaterThan(0)
        for (const button of languageButtons) {
            expect(button.attributes('disabled')).toBeDefined()
        }

        expect(header.get('button.burger').attributes('aria-controls')).toBe('mobile-menu')
    })
})

describe('AppFooter', () => {
    it('CT-CF-22 · repeats the sections and leaves Instagram inert as long as no link exists', async () => {
        const footer = await mountSuspended(AppFooter)
        mounted.push(footer)

        expect(footer.findAll('.site-footer__link').map(link => link.text())).toEqual(['Accueil', 'Galerie', 'Albums', 'Contact'])
        expect(footer.find('a.site-footer__social').exists()).toBe(false)
        expect(footer.find('span.site-footer__social--inactive').exists()).toBe(true)
    })
})
