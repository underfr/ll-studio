import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ContactPage from '~/pages/contact.vue'

/**
 * Contact page, business rules RG-CTC-01 to RG-CTC-04.
 *
 * The send function is a test double: the page is judged on what it sends
 * and on what it shows, depending on the answer of the API.
 */
const { send } = vi.hoisted(() => ({ send: vi.fn() }))

mockNuxtImport('useSendContactMessage', () => () => send)

const mounted: Array<{ unmount: () => void }> = []

beforeEach(() => {
    send.mockReset().mockResolvedValue({ '@id': '/api/contact_messages/1', read: false })
})

afterEach(() => {
    mounted.splice(0).forEach(wrapper => wrapper.unmount())
})

async function page() {
    const wrapper = await mountSuspended(ContactPage, { route: '/contact', attachTo: document.body })
    mounted.push(wrapper)

    return wrapper
}

type Page = Awaited<ReturnType<typeof page>>

const FIELDS = ['name', 'email', 'subject', 'message'] as const

const input = (wrapper: Page, name: string) => wrapper.get(`[name="${name}"]`)

async function fill(wrapper: Page, values: Partial<Record<(typeof FIELDS)[number], string>>) {
    for (const [name, value] of Object.entries(values)) {
        await input(wrapper, name).setValue(value)
    }
}

async function submit(wrapper: Page) {
    await wrapper.get('form').trigger('submit')
    await flushPromises()
}

const values = (wrapper: Page) => FIELDS.map(name => (input(wrapper, name).element as HTMLInputElement).value)

const valid = {
    name: 'Camille Martin',
    email: 'camille@exemple.fr',
    subject: 'Mariage en septembre',
    message: 'Bonjour, êtes-vous disponible le 12 septembre ?',
}

function httpError(statusCode: number, data: unknown = {}) {
    return Object.assign(new Error(`HTTP ${statusCode}`), { statusCode, data })
}

describe('Contact page', () => {
    it('CT-CF-80 · an empty form flags the four fields, focuses "Nom" and sends nothing', async () => {
        const wrapper = await page()

        await fill(wrapper, { name: '   ' })
        await submit(wrapper)

        expect(wrapper.findAll('.field__error').map(error => error.text())).toEqual([
            'Merci d\'indiquer votre nom.',
            'Merci d\'indiquer votre adresse e-mail.',
            'Merci d\'indiquer un sujet.',
            'Le message ne peut pas être vide.',
        ])
        expect(document.activeElement).toBe(input(wrapper, 'name').element)

        for (const name of FIELDS) {
            const field = input(wrapper, name)
            expect(field.attributes('aria-invalid'), name).toBe('true')
            expect(wrapper.get(`#${field.attributes('aria-describedby')}`).classes(), name).toContain('field__error')
        }
        expect(send).not.toHaveBeenCalled()
    })

    it('CT-CF-80 · the focus goes to the first field in error, here the address', async () => {
        const wrapper = await page()

        await fill(wrapper, { ...valid, email: 'camille@exemple', message: 'Trop court' })
        await submit(wrapper)

        expect(input(wrapper, 'email').attributes('aria-invalid')).toBe('true')
        expect(document.activeElement).toBe(input(wrapper, 'email').element)
        expect(send).not.toHaveBeenCalled()
    })

    it('CT-CF-81 · a 422 of the API lands under its field, and the input is kept', async () => {
        send.mockRejectedValue(httpError(422, {
            violations: [{ propertyPath: 'email', message: 'Cette adresse e-mail n’est pas valide.' }],
        }))
        const wrapper = await page()

        await fill(wrapper, valid)
        await submit(wrapper)

        expect(wrapper.findAll('.field__error').map(error => error.text())).toEqual(['Cette adresse e-mail n’est pas valide.'])
        expect(document.activeElement).toBe(input(wrapper, 'email').element)
        expect(values(wrapper)).toEqual(Object.values(valid))
    })

    it('CT-CF-81 · a network failure, a 429 and a server error each get their own message, the input is kept', async () => {
        const failures: Array<[unknown, string | RegExp]> = [
            [new Error('fetch failed'), /^Le message n'a pas pu partir : la connexion au serveur a échoué\./],
            [
                httpError(429, { detail: 'Trop de messages envoyés depuis cette connexion. Réessayez dans 60 minutes.' }),
                'Trop de messages envoyés depuis cette connexion. Réessayez dans 60 minutes.',
            ],
            [httpError(500), 'Le service est momentanément indisponible. Réessayez dans quelques minutes : votre saisie est conservée.'],
        ]
        const wrapper = await page()
        await fill(wrapper, valid)

        for (const [failure, message] of failures) {
            send.mockRejectedValueOnce(failure)
            await submit(wrapper)

            const alert = wrapper.get('[role="alert"]').text()
            if (typeof message === 'string') {
                expect(alert).toBe(message)
            }
            else {
                expect(alert).toMatch(message)
            }
            expect(values(wrapper)).toEqual(Object.values(valid))
        }
        expect(send).toHaveBeenCalledTimes(3)
    })

    it('CT-CF-82 · the trimmed message is sent, then the confirmation takes the focus', async () => {
        const wrapper = await page()

        await fill(wrapper, { name: `  ${valid.name} `, email: ` ${valid.email}`, subject: valid.subject, message: `${valid.message}\n` })
        await submit(wrapper)

        expect(send).toHaveBeenCalledWith(valid)
        expect(wrapper.find('form').exists()).toBe(false)
        expect(document.activeElement?.textContent?.trim()).toBe('Message envoyé')
    })

    it('CT-CF-82 · "Écrire un autre message" brings back an empty form, with the focus on "Nom"', async () => {
        const wrapper = await page()
        await fill(wrapper, valid)
        await submit(wrapper)

        const another = wrapper.findAll('button').find(button => button.text() === 'Écrire un autre message')!
        await another.trigger('click')
        await flushPromises()

        expect(values(wrapper)).toEqual(['', '', '', ''])
        expect(document.activeElement).toBe(input(wrapper, 'name').element)
    })

    it('CT-CF-83 · the trap field is out of reach of people', async () => {
        const wrapper = await page()
        const trap = input(wrapper, 'website')

        expect(trap.attributes('tabindex')).toBe('-1')
        expect(trap.element.closest('[aria-hidden="true"]')).not.toBeNull()
    })

    it('CT-CF-83 · a filled trap field sends nothing but shows the normal confirmation', async () => {
        const wrapper = await page()

        await fill(wrapper, valid)
        await input(wrapper, 'website').setValue('https://spam.example')
        await submit(wrapper)

        expect(send).not.toHaveBeenCalled()
        expect(wrapper.text()).toContain('Message envoyé')
    })
})
