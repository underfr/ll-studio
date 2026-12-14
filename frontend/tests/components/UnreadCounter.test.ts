import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import AdminLayout from '~/layouts/admin.vue'
import Dashboard from '~/pages/admin/index.vue'

/**
 * Counter of unread messages in the navigation and on the dashboard,
 * business rule RG-BMS-03.
 */
const { session, unread } = vi.hoisted(() => ({
    session: {
        request: vi.fn(),
        logout: vi.fn(),
        restore: vi.fn(),
        isAdmin: { value: true },
    },
    unread: { total: 0 },
}))

mockNuxtImport('useSession', () => () => ({ ...session, account: ref({ firstName: 'Studio', fullName: 'Studio Administration' }) }))

const mounted: Array<{ unmount: () => void }> = []

beforeEach(() => {
    session.request.mockReset().mockImplementation(async () => ({ member: [], totalItems: unread.total }))
    session.restore.mockReset().mockResolvedValue(true)
    clearNuxtState('unread-messages')
})

afterEach(() => {
    mounted.splice(0).forEach(wrapper => wrapper.unmount())
})

async function layout() {
    const wrapper = await mountSuspended(AdminLayout, {
        route: '/admin',
        slots: { default: () => h('p', 'Contenu') },
    })
    mounted.push(wrapper)
    await flushPromises()

    return wrapper
}

/** Accessible name of the "Messages" link: its text, hidden parts included. */
async function messagesLinkName(): Promise<string> {
    const wrapper = await layout()
    const link = wrapper.findAll('.nav__link').find(item => item.attributes('href') === '/admin/messages')!

    return link.text().replace(/\s+/g, ' ')
}

describe('Unread counter', () => {
    it('CT-CF-94 · the navigation reads the count when the back office opens and shows it on the Messages link', async () => {
        unread.total = 2

        expect(await messagesLinkName()).toBe('Messages 2 non lus')
        expect(session.request).toHaveBeenCalledWith('/api/contact_messages?read=false&itemsPerPage=1')
    })

    it('CT-CF-94 · without unread messages, the link has no badge', async () => {
        unread.total = 0

        expect(await messagesLinkName()).toBe('Messages')
    })

    it('CT-CF-94 · the dashboard card says how many messages are unread', async () => {
        for (const [total, line] of [[2, '2 messages non lus'], [1, '1 message non lu'], [0, 'Aucun message non lu']] as const) {
            unread.total = total
            await useUnreadMessages().refresh()

            const wrapper = await mountSuspended(Dashboard, { route: '/admin' })
            mounted.push(wrapper)

            expect(wrapper.get('.dashboard__unread').text(), String(total)).toBe(line)
        }
    })
})
