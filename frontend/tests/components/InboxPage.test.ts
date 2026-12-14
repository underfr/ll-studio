import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import InboxPage from '~/pages/admin/messages/index.vue'
import type { ContactMessage } from '~/types/api'

/**
 * Back office inbox, business rules RG-BMS-01, RG-BMS-02, RG-BMS-04 to
 * RG-BMS-06 and the refresh of the counter (RG-BMS-03).
 *
 * The session is a test double around a small in-memory API: the screen is
 * judged on the requests it sends and on what it shows.
 */
const { session, api } = vi.hoisted(() => ({
    session: {
        request: vi.fn(),
        // The global route guard lets the administrator through.
        restore: vi.fn(),
        isAdmin: { value: true },
    },
    api: {
        messages: [] as ContactMessage[],
        total: 0,
        failDelete: 0,
        failPatch: false,
    },
}))

mockNuxtImport('useSession', () => () => session)

function message(id: number, read = false, overrides: Partial<ContactMessage> = {}): ContactMessage {
    return {
        '@id': `/api/contact_messages/${id}`,
        '@type': 'ContactMessage',
        id,
        name: `Visiteur ${id}`,
        email: `visiteur${id}@exemple.fr`,
        subject: `Sujet ${id}`,
        message: `Texte du message ${id}.`,
        read,
        createdAt: `2026-12-${String(id).padStart(2, '0')}T10:00:00+00:00`,
        ...overrides,
    }
}

function httpError(statusCode: number) {
    return Object.assign(new Error(`HTTP ${statusCode}`), { statusCode, data: {} })
}

/** Answers like the API: newest first, read filter, PATCH of "read", DELETE. */
async function fakeApi(path: string, options: { method?: string, body?: { read: boolean } } = {}) {
    const [route, query = ''] = path.split('?')
    const parameters = new URLSearchParams(query)
    const id = Number(route!.split('/').at(-1))
    const found = api.messages.find(item => item.id === id)

    if (route === '/api/contact_messages') {
        const members = parameters.get('read') === 'false' ? api.messages.filter(item => !item.read) : api.messages
        const total = parameters.get('read') === 'false' ? members.length : Math.max(api.total, members.length)

        return { member: structuredClone(members), totalItems: total }
    }

    if (options.method === 'DELETE') {
        if (api.failDelete) {
            api.failDelete--
            throw httpError(500)
        }
        if (!found) {
            throw httpError(404)
        }
        api.messages = api.messages.filter(item => item !== found)

        return null
    }

    if (!found) {
        throw httpError(404)
    }

    if (options.method === 'PATCH') {
        if (api.failPatch) {
            throw httpError(500)
        }
        found.read = options.body!.read
    }

    return structuredClone(found)
}

const mounted: Array<{ unmount: () => void }> = []

beforeEach(() => {
    api.messages = [message(3), message(2), message(1, true)]
    api.total = 0
    api.failDelete = 0
    api.failPatch = false
    session.request.mockReset().mockImplementation(fakeApi)
    session.restore.mockReset().mockResolvedValue(true)
    clearNuxtState()
})

afterEach(() => {
    mounted.splice(0).forEach(wrapper => wrapper.unmount())
})

async function page(route = '/admin/messages') {
    const wrapper = await mountSuspended(InboxPage, { route, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    return wrapper
}

type Page = Awaited<ReturnType<typeof page>>

const button = (wrapper: Page, text: string) => wrapper.findAll('button').find(item => item.text() === text)
const dialog = () => document.querySelector('dialog')
const dialogButton = (text: string) => [...document.querySelectorAll('dialog button')]
    .find(item => item.textContent?.trim() === text) as HTMLButtonElement
const calls = (method: string) => session.request.mock.calls.filter(([, options]) => options?.method === method)
const counterReads = () => session.request.mock.calls.filter(([path]) => path === '/api/contact_messages?read=false&itemsPerPage=1').length

describe('Inbox', () => {
    it('CT-CF-90 · lists the messages, the unread ones with a marker read aloud', async () => {
        const wrapper = await page()

        expect(session.request).toHaveBeenCalledWith('/api/contact_messages?page=1')
        const items = wrapper.findAll('.inbox__item')
        expect(items.map(item => item.find('.truncate').text())).toEqual(['Visiteur 3', 'Visiteur 2', 'Visiteur 1'])
        expect(items.map(item => item.find('.sr-only').exists() ? item.find('.sr-only').text() : '')).toEqual(['Non lu,', 'Non lu,', ''])
        expect(wrapper.get('#inbox-list-title').text()).toBe('Tous les messages')
    })

    it('CT-CF-90 · the "Non lus" filter is sent to the API, marked as current, and kept by the page links', async () => {
        api.messages = Array.from({ length: 30 }, (_, rank) => message(30 - rank))
        const wrapper = await page('/admin/messages?read=false')

        expect(session.request).toHaveBeenCalledWith('/api/contact_messages?page=1&read=false')
        expect(wrapper.get('#inbox-list-title').text()).toBe('Messages non lus')

        const filters = wrapper.get('nav[aria-label="Filtrer les messages"]').findAll('a')
        expect(filters.map(link => [link.text(), link.attributes('aria-current')])).toEqual([['Tous', undefined], ['Non lus', 'page']])

        const pages = wrapper.get('nav[aria-label="Pages de messages"]')
        expect(pages.text()).toContain('Page 1 sur 2')
        const next = pages.findAll('a').find(link => link.text() === 'Page suivante')!
        expect(new URLSearchParams(next.attributes('href')!.split('?')[1]).get('read')).toBe('false')
        expect(new URLSearchParams(next.attributes('href')!.split('?')[1]).get('page')).toBe('2')
    })

    it('CT-CF-91 · opening an unread message marks it as read, refreshes the counter and focuses its heading', async () => {
        const wrapper = await page()

        // The link of the message leads to ?message=3; following it is a navigation.
        expect(wrapper.get('#message-3').attributes('href')).toBe('/admin/messages?message=3')
        await navigateTo({ query: { message: 3 } })
        await flushPromises()

        const patch = calls('PATCH')
        expect(patch).toHaveLength(1)
        expect(patch[0]).toEqual(['/api/contact_messages/3', {
            method: 'PATCH',
            body: { read: true },
            headers: { 'Content-Type': 'application/merge-patch+json' },
        }])
        expect(counterReads()).toBe(1)

        const detail = wrapper.get('article')
        expect(detail.get('h2').text()).toBe('Visiteur 3')
        expect(detail.text()).toContain('visiteur3@exemple.fr')
        expect(detail.text()).toContain('Sujet 3')
        expect(detail.text()).toContain('Texte du message 3.')
        expect(document.activeElement).toBe(detail.get('h2').element)
        expect(wrapper.get('#message-3').find('.sr-only').exists()).toBe(false)
    })

    it('CT-CF-91 · "Marquer comme non lu" sends read false, announces it and refreshes the counter', async () => {
        const wrapper = await page('/admin/messages?message=3')

        await button(wrapper, 'Marquer comme non lu')!.trigger('click')
        await flushPromises()

        expect(calls('PATCH').at(-1)![1]).toMatchObject({ method: 'PATCH', body: { read: false } })
        expect(wrapper.get('p[role="status"]').text()).toBe('Message marqué comme non lu.')
        expect(button(wrapper, 'Marquer comme lu')).toBeDefined()
        expect(counterReads()).toBe(2)
    })

    it('CT-CF-91 · a failed automatic marking does not keep the message from being read', async () => {
        api.failPatch = true
        const wrapper = await page('/admin/messages?message=3')

        expect(calls('PATCH')).toHaveLength(1)
        expect(wrapper.get('article h2').text()).toBe('Visiteur 3')
    })

    it('CT-CF-92 · cancelling the confirmation deletes nothing', async () => {
        const wrapper = await page('/admin/messages?message=2')

        await button(wrapper, 'Supprimer')!.trigger('click')
        await flushPromises()
        expect(dialog()?.querySelector('h2')?.textContent).toBe('Supprimer ce message ?')

        dialogButton('Annuler').click()
        await flushPromises()

        expect(dialog()).toBeNull()
        expect(calls('DELETE')).toHaveLength(0)
    })

    it('CT-CF-92 · confirming deletes the message, keeps the filter and announces it', async () => {
        const wrapper = await page('/admin/messages?read=false&message=2')
        const before = counterReads()

        await button(wrapper, 'Supprimer')!.trigger('click')
        await flushPromises()
        dialogButton('Supprimer définitivement').click()
        await flushPromises()

        expect(calls('DELETE')).toEqual([['/api/contact_messages/2', { method: 'DELETE' }]])
        expect(dialog()).toBeNull()
        expect(wrapper.get('p[role="status"]').text()).toBe('Message supprimé.')
        await vi.waitFor(() => expect(useRouter().currentRoute.value.query).toEqual({ read: 'false' }))
        await flushPromises()
        expect(wrapper.findAll('.inbox__item').map(item => item.attributes('id'))).toEqual(['message-3'])
        expect(counterReads()).toBeGreaterThan(before)
    })

    it('CT-CF-92 · a failure keeps the dialog open with its reason, cleared when it is opened again', async () => {
        api.failDelete = 1
        const wrapper = await page('/admin/messages?message=2')

        await button(wrapper, 'Supprimer')!.trigger('click')
        await flushPromises()
        dialogButton('Supprimer définitivement').click()
        await flushPromises()

        expect(dialog()?.querySelector('[role="alert"]')?.textContent?.trim()).toBe('La suppression a échoué. Réessayez dans un instant.')
        expect(wrapper.find('#message-2').exists()).toBe(true)

        dialogButton('Annuler').click()
        await flushPromises()
        await button(wrapper, 'Supprimer')!.trigger('click')
        await flushPromises()

        expect(dialog()?.querySelector('[role="alert"]')?.textContent?.trim()).toBe('')
    })

    it('CT-CF-92 · a message already deleted elsewhere counts as deleted', async () => {
        const wrapper = await page('/admin/messages?message=2')
        api.messages = api.messages.filter(item => item.id !== 2)

        await button(wrapper, 'Supprimer')!.trigger('click')
        await flushPromises()
        dialogButton('Supprimer définitivement').click()
        await flushPromises()

        expect(dialog()).toBeNull()
        expect(wrapper.get('p[role="status"]').text()).toBe('Message supprimé.')
    })

    it('CT-CF-93 · an unknown message, then another failure, each get their own message', async () => {
        const wrapper = await page('/admin/messages?message=99')

        expect(wrapper.get('.inbox__detail [role="alert"]').text()).toBe('Ce message est introuvable : il a peut-être été supprimé.')

        session.request.mockImplementation(async (path: string, options?: { method?: string }) => {
            if (path === '/api/contact_messages/3' && !options) {
                throw httpError(500)
            }

            return fakeApi(path, options)
        })
        await navigateTo({ query: { message: 3 } })
        await flushPromises()

        expect(wrapper.get('.inbox__detail [role="alert"]').text()).toBe('Le message n\'a pas pu être ouvert. Réessayez dans un instant.')
    })

    it('CT-CF-93 · the reply link only ever targets the address of the sender', async () => {
        api.messages = [message(4, true, { email: 'camille+photo@exemple.fr?cc=autre@exemple.fr', subject: 'Mariage & photos' })]
        const wrapper = await page('/admin/messages?message=4')

        const links = wrapper.get('article').findAll('a')
        expect(links[0]!.attributes('href')).toBe('mailto:camille%2Bphoto@exemple.fr%3Fcc%3Dautre%40exemple.fr')
        expect(links.find(link => link.text() === 'Répondre par e-mail')!.attributes('href'))
            .toBe('mailto:camille%2Bphoto@exemple.fr%3Fcc%3Dautre%40exemple.fr?subject=Re%3A%20Mariage%20%26%20photos')
    })
})
