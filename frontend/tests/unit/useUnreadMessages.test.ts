import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Unread counter of the inbox, business rule RG-BMS-03.
 */
const { request } = vi.hoisted(() => ({ request: vi.fn() }))

mockNuxtImport('useSession', () => () => ({ request }))

beforeEach(() => {
    request.mockReset()
    clearNuxtState('unread-messages')
})

describe('useUnreadMessages', () => {
    it('CT-UF-22 · reads the total of unread messages from a single-item page', async () => {
        request.mockResolvedValue({ member: [{}], totalItems: 3 })
        const { count, refresh } = useUnreadMessages()

        expect(count.value).toBeNull()
        await refresh()

        expect(request).toHaveBeenCalledWith('/api/contact_messages?read=false&itemsPerPage=1')
        expect(count.value).toBe(3)
    })

    it('CT-UF-22 · every screen shares the same count', async () => {
        request.mockResolvedValue({ member: [], totalItems: 2 })

        await useUnreadMessages().refresh()

        expect(useUnreadMessages().count.value).toBe(2)
    })

    it('CT-UF-22 · a failed refresh keeps the last known value, without an error', async () => {
        const { count, refresh } = useUnreadMessages()
        request.mockResolvedValueOnce({ member: [], totalItems: 4 })
        await refresh()

        request.mockRejectedValueOnce(new Error('network'))
        await expect(refresh()).resolves.toBeUndefined()

        expect(count.value).toBe(4)
    })
})
