import type { ContactMessage, JsonLdCollection } from '~/types/api'

/**
 * Number of unread contact messages (issue #42), shown by the back-office
 * navigation, the dashboard and the inbox.
 *
 * Shared through useState: when the inbox marks a message as read, it calls
 * refresh() and every badge follows, without reloading the page.
 *
 * @returns count, null until the first answer, and refresh()
 */
export function useUnreadMessages() {
    const count = useState<number | null>('unread-messages', () => null)
    const { request } = useSession()

    /**
     * Asks the API again. A failure keeps the last known value: the badge is
     * a convenience, not worth an error message.
     */
    async function refresh(): Promise<void> {
        try {
            // One item is enough: only totalItems is read.
            const unread = await request<JsonLdCollection<ContactMessage>>('/api/contact_messages?read=false&itemsPerPage=1')
            count.value = unread.totalItems
        }
        catch {
            // Keep the last known value.
        }
    }

    return { count, refresh }
}
