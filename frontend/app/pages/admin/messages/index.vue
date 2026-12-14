<script setup lang="ts">
/**
 * Contact message inbox (issue #42), after the "Dashboard · Messages"
 * mockup: the list on the left, the open message on the right. Below
 * 1024 px, one of the two at a time.
 *
 * The filter, the page and the open message live in the URL
 * (?read=false&page=2&message=12): the filter survives the pagination and
 * the browser back button, and a message can be linked to.
 *
 * Opening an unread message marks it as read, as the entity describes; it
 * can be put back to unread. Every change refreshes the unread counter of
 * the navigation, without reloading the page.
 */
import type { ContactMessage, JsonLdCollection } from '~/types/api'

definePageMeta({ layout: 'admin' })

useHead({ title: 'Messages' })

/** Page size set by the API on the resource. */
const PAGE_SIZE = 25

const route = useRoute()
const { request } = useSession()
const unread = useUnreadMessages()

const unreadOnly = computed(() => route.query.read === 'false')
const page = computed(() => Math.max(1, Number.parseInt(String(route.query.page), 10) || 1))
const selectedId = computed(() => Number.parseInt(String(route.query.message), 10) || null)

const { data: messages, status, error, refresh } = await useAsyncData(
    'admin-messages',
    () => request<JsonLdCollection<ContactMessage>>(`/api/contact_messages?page=${page.value}${unreadOnly.value ? '&read=false' : ''}`),
    { watch: [unreadOnly, page] },
)

const list = computed(() => messages.value?.member ?? [])
const pageCount = computed(() => Math.max(1, Math.ceil((messages.value?.totalItems ?? 0) / PAGE_SIZE)))

/** Text of the live region: confirms an action that moves nothing on screen. */
const notice = ref('')
/** Failure of the read / unread change on the open message. */
const actionError = ref('')
/** Deletion confirmation, and its failure shown inside the dialog. */
const deleteOpen = ref(false)
const deleteError = ref('')
/*
 * A request is running on the open message. The buttons are not disabled
 * meanwhile: a disabled button loses the focus, which would fall back to
 * the top of the page. The actions ignore a second click instead.
 */
const busy = ref(false)

/**
 * Sets the "read" flag, the only field the API lets PATCH change, then
 * updates the list and the counter.
 *
 * @returns the message as the API stored it
 */
async function setRead(message: ContactMessage, read: boolean): Promise<ContactMessage> {
    const updated = await request<ContactMessage>(`/api/contact_messages/${message.id}`, {
        method: 'PATCH',
        body: { read },
        headers: { 'Content-Type': 'application/merge-patch+json' },
    })

    const item = list.value.find(candidate => candidate.id === updated.id)

    if (item) {
        item.read = updated.read
    }

    unread.refresh()

    return updated
}

/**
 * Loads the open message and marks it as read if it was not. A failed
 * marking does not keep the message from being read.
 */
async function openMessage(id: number | null): Promise<ContactMessage | null> {
    if (id === null) {
        return null
    }

    const message = await request<ContactMessage>(`/api/contact_messages/${id}`)

    return message.read ? message : setRead(message, true).catch(() => message)
}

const { data: selected, status: selectedStatus, error: selectedError } = await useAsyncData(
    'admin-message',
    () => openMessage(selectedId.value),
    { watch: [selectedId] },
)

const detailTitle = useTemplateRef<HTMLElement>('detailTitle')
const listTitle = useTemplateRef<HTMLElement>('listTitle')

/*
 * Focus: an opened message takes it, so that the screen reader reads it
 * and Tab reaches its actions. Back to the list (below 1024 px), the link
 * of the message just read gets it again.
 */
let lastOpenedId: number | null = null

watch(() => selected.value?.id, async (id) => {
    actionError.value = ''

    if (id) {
        lastOpenedId = id
        await nextTick()
        detailTitle.value?.focus()
    }
    else if (lastOpenedId !== null) {
        await nextTick()
        document.getElementById(`message-${lastOpenedId}`)?.focus()
    }
})

/** Puts the open message back to unread, or marks it as read again. */
async function toggleRead(): Promise<void> {
    if (!selected.value || busy.value) {
        return
    }

    busy.value = true
    actionError.value = ''

    try {
        selected.value = await setRead(selected.value, !selected.value.read)
        notice.value = selected.value.read ? 'Message marqué comme lu.' : 'Message marqué comme non lu.'
    }
    catch {
        actionError.value = 'Le changement n\'a pas pu être enregistré. Réessayez.'
    }
    finally {
        busy.value = false
    }
}

/** Opens the deletion confirmation. */
function askDelete(): void {
    deleteError.value = ''
    deleteOpen.value = true
}

/**
 * Deletes the open message once the dialog is confirmed, then goes back to
 * the list. On failure the dialog stays open with the reason.
 */
async function deleteMessage(): Promise<void> {
    if (!selected.value || busy.value) {
        return
    }

    busy.value = true
    deleteError.value = ''

    try {
        await request(`/api/contact_messages/${selected.value.id}`, { method: 'DELETE' }).catch((error) => {
            // Already deleted elsewhere: the goal is reached all the same.
            if (errorStatus(error) !== 404) {
                throw error
            }
        })
        deleteOpen.value = false
        lastOpenedId = null
        notice.value = 'Message supprimé.'
        await navigateTo({ query: { ...route.query, message: undefined } })
        await refresh()
        unread.refresh()

        // The last message of the last page is gone: show the previous page.
        if (list.value.length === 0 && page.value > 1) {
            await navigateTo({ query: { ...route.query, page: page.value - 1 } })
        }

        listTitle.value?.focus()
    }
    catch {
        deleteError.value = 'La suppression a échoué. Réessayez dans un instant.'
    }
    finally {
        busy.value = false
    }
}

const shortDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })
const longDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeStyle: 'short' })

/**
 * mailto: link to the sender. The address is typed by a visitor: it is
 * percent-encoded, except for the "@" that mail clients expect, so that the
 * link only ever targets that address.
 *
 * @param subject subject to fill in, for a reply
 */
function mailLink(message: ContactMessage, subject?: string): string {
    const address = encodeURIComponent(message.email).replace('%40', '@')

    return subject === undefined ? `mailto:${address}` : `mailto:${address}?subject=${encodeURIComponent(subject)}`
}

const unreadLabel = computed(() => {
    const count = unread.count.value

    if (count === null) {
        return ''
    }

    return count === 0 ? 'Aucun message non lu.' : `${count} ${count > 1 ? 'messages non lus' : 'message non lu'}.`
})
</script>

<template>
    <section class="inbox">
        <AdminPageHeader section="Messages" title="Boîte de réception">
            {{ unreadLabel }}
        </AdminPageHeader>

        <p class="sr-only" role="status">{{ notice }}</p>

        <div class="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
            <!-- List: hidden below 1024 px while a message is open. -->
            <section class="inbox__list flex flex-col gap-4" :class="{ 'max-lg:hidden': selectedId }" aria-labelledby="inbox-list-title">
                <div class="flex flex-wrap items-center justify-between gap-3">
                    <h2 id="inbox-list-title" ref="listTitle" class="font-display text-2xl focus:outline-none" tabindex="-1">
                        {{ unreadOnly ? 'Messages non lus' : 'Tous les messages' }}
                    </h2>

                    <nav class="join" aria-label="Filtrer les messages">
                        <NuxtLink
                            :to="{ query: {} }"
                            class="btn btn-sm join-item"
                            :class="{ 'btn-active': !unreadOnly }"
                            :aria-current="unreadOnly ? undefined : 'page'"
                        >
                            Tous
                        </NuxtLink>
                        <NuxtLink
                            :to="{ query: { read: 'false' } }"
                            class="btn btn-sm join-item"
                            :class="{ 'btn-active': unreadOnly }"
                            :aria-current="unreadOnly ? 'page' : undefined"
                        >
                            Non lus
                        </NuxtLink>
                    </nav>
                </div>

                <div v-if="error" class="alert alert-error alert-soft text-sm" role="alert">
                    <span>Les messages n'ont pas pu être chargés.</span>
                    <button type="button" class="btn btn-sm" @click="refresh()">Réessayer</button>
                </div>

                <p v-else-if="status === 'success' && list.length === 0" class="alert text-sm">
                    {{ unreadOnly ? 'Aucun message non lu.' : 'Aucun message pour le moment.' }}
                </p>

                <ul v-else class="flex flex-col gap-2" :aria-busy="status === 'pending'">
                    <li v-for="message in list" :key="message['@id']">
                        <NuxtLink
                            :id="`message-${message.id}`"
                            :to="{ query: { ...route.query, message: message.id } }"
                            class="inbox__item card card-border block bg-base-100 p-4 transition-colors hover:bg-base-200"
                            :class="{ 'border-primary bg-base-200': message.id === selectedId }"
                            :aria-current="message.id === selectedId ? 'true' : undefined"
                        >
                            <span class="flex items-baseline justify-between gap-3">
                                <span class="flex min-w-0 items-center gap-2" :class="message.read ? 'font-normal' : 'font-semibold'">
                                    <span v-if="!message.read" class="size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                                    <span v-if="!message.read" class="sr-only">Non lu, </span>
                                    <span class="truncate">{{ message.name }}</span>
                                </span>
                                <time class="shrink-0 font-mono text-xs text-base-content/70" :datetime="message.createdAt">
                                    {{ shortDate.format(new Date(message.createdAt)) }}
                                </time>
                            </span>
                            <span class="mt-1 block truncate text-sm text-secondary">{{ message.subject }}</span>
                            <span class="mt-1 line-clamp-2 text-sm text-base-content/70">{{ message.message }}</span>
                        </NuxtLink>
                    </li>
                </ul>

                <nav v-if="pageCount > 1" class="flex items-center justify-between gap-3" aria-label="Pages de messages">
                    <NuxtLink
                        v-if="page > 1"
                        :to="{ query: { ...route.query, page: page - 1 } }"
                        class="btn btn-sm"
                    >
                        Page précédente
                    </NuxtLink>
                    <span v-else />
                    <span class="font-mono text-xs text-base-content/70">Page {{ page }} sur {{ pageCount }}</span>
                    <NuxtLink
                        v-if="page < pageCount"
                        :to="{ query: { ...route.query, page: page + 1 } }"
                        class="btn btn-sm"
                    >
                        Page suivante
                    </NuxtLink>
                    <span v-else />
                </nav>
            </section>

            <!-- Open message: hidden below 1024 px until one is chosen. -->
            <section class="inbox__detail card card-border bg-base-100 lg:sticky lg:top-8" :class="{ 'max-lg:hidden': !selectedId }" aria-label="Message ouvert">
                <div class="card-body gap-5">
                    <NuxtLink :to="{ query: { ...route.query, message: undefined } }" class="link link-hover link-secondary self-start text-sm lg:hidden">
                        Retour à la liste
                    </NuxtLink>

                    <p v-if="!selectedId" class="text-base-content/70">
                        Choisissez un message dans la liste pour le lire.
                    </p>

                    <p v-else-if="selectedStatus === 'pending'" class="text-base-content/70" role="status">
                        Ouverture du message...
                    </p>

                    <p v-else-if="!selected" class="alert alert-error alert-soft text-sm" role="alert">
                        {{ errorStatus(selectedError) === 404
                            ? 'Ce message est introuvable : il a peut-être été supprimé.'
                            : 'Le message n\'a pas pu être ouvert. Réessayez dans un instant.' }}
                    </p>

                    <article v-else class="flex flex-col gap-5" aria-labelledby="message-title">
                        <header class="flex flex-col gap-1 border-b border-base-300 pb-5">
                            <div class="flex flex-wrap items-baseline justify-between gap-3">
                                <h2 id="message-title" ref="detailTitle" class="font-display text-3xl focus:outline-none" tabindex="-1">
                                    {{ selected.name }}
                                </h2>
                                <time class="font-mono text-xs text-base-content/70" :datetime="selected.createdAt">
                                    {{ longDate.format(new Date(selected.createdAt)) }}
                                </time>
                            </div>
                            <a :href="mailLink(selected)" class="link link-hover self-start text-sm">{{ selected.email }}</a>
                            <p class="font-semibold text-secondary">{{ selected.subject }}</p>
                        </header>

                        <!-- Plain text kept as typed, line breaks included. -->
                        <p class="whitespace-pre-line break-words">{{ selected.message }}</p>

                        <div v-if="actionError" class="alert alert-error alert-soft text-sm" role="alert">
                            {{ actionError }}
                        </div>

                        <div class="flex flex-wrap gap-2 border-t border-base-300 pt-5">
                            <a :href="mailLink(selected, `Re: ${selected.subject}`)" class="btn btn-primary btn-sm">Répondre par e-mail</a>
                            <button type="button" class="btn btn-sm" @click="toggleRead">
                                {{ selected.read ? 'Marquer comme non lu' : 'Marquer comme lu' }}
                            </button>
                            <button type="button" class="btn btn-sm btn-error btn-outline" @click="askDelete">
                                Supprimer
                            </button>
                        </div>
                    </article>
                </div>
            </section>
        </div>

        <!-- "Annuler" comes first and takes the focus, so that Enter does not delete by mistake. -->
        <AdminDialog v-model:open="deleteOpen" title="Supprimer ce message ?">
            <p>Le message de {{ selected?.name }} sera effacé définitivement.</p>

            <div class="empty:absolute" role="alert">
                <div v-if="deleteError" class="alert alert-error alert-soft text-sm">{{ deleteError }}</div>
            </div>

            <div class="modal-action">
                <button type="button" class="btn btn-ghost" @click="deleteOpen = false">Annuler</button>
                <button type="button" class="btn btn-error" @click="deleteMessage">
                    <span v-if="busy" class="loading loading-spinner loading-sm" aria-hidden="true" />
                    Supprimer définitivement
                </button>
            </div>
        </AdminDialog>
    </section>
</template>
