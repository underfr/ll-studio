<script setup lang="ts">
/**
 * Album management (issue #28): list and deletion. Creation and edition
 * live on /admin/albums/new and /admin/albums/{id}. The order and the
 * highlighting of the series are issue #30.
 *
 * Deleting an album never deletes its photos (RG-ALB-06): only their link
 * to the album goes.
 */
import type { Album } from '~/types/api'

definePageMeta({ layout: 'admin' })

useHead({ title: 'Albums' })

const { request } = useSession()

const albums = ref<Album[]>([])
const loading = ref(true)
const loadError = ref('')

/**
 * Outcome of the last action, announced politely. The form page leaves its
 * own message here before coming back to the list.
 */
const flash = useState('admin-albums-notice', () => '')
const notice = ref(flash.value)
flash.value = ''
const noticeRegion = ref<HTMLElement | null>(null)

/** Album awaiting deletion confirmation, null when the dialog is closed. */
const deleting = ref<Album | null>(null)
const deleteError = ref('')
const removing = ref(false)

const deleteOpen = computed({
    get: () => deleting.value !== null,
    set: (value) => {
        if (!value) {
            deleting.value = null
        }
    },
})

async function load(): Promise<void> {
    loading.value = true
    loadError.value = ''

    try {
        albums.value = await allMembers<Album>(request, '/api/albums?itemsPerPage=60')
    }
    catch (error) {
        loadError.value = apiErrorMessage(error)
    }
    finally {
        loading.value = false
    }
}

load()

// Coming back from the form, the focus starts on its confirmation.
onMounted(() => {
    if (notice.value) {
        noticeRegion.value?.focus()
    }
})

function askDelete(album: Album): void {
    deleteError.value = ''
    deleting.value = album
}

/**
 * Deletes the album. On success, the row disappears with the button that
 * had the focus: the focus goes to the announcement instead.
 */
async function confirmDelete(): Promise<void> {
    const album = deleting.value

    if (!album || removing.value) {
        return
    }

    removing.value = true
    deleteError.value = ''

    try {
        await request(album['@id'], { method: 'DELETE' })
        deleting.value = null
        albums.value = albums.value.filter(item => item.id !== album.id)
        notice.value = `Album « ${album.title} » supprimé. Ses photos restent dans la photothèque.`
        await nextTick()
        noticeRegion.value?.focus()
    }
    catch (error) {
        deleteError.value = apiErrorMessage(error)
    }
    finally {
        removing.value = false
    }
}
</script>

<template>
    <section>
        <AdminPageHeader section="Albums" title="Séries">
            Les séries regroupent des photos autour d'un même sujet.

            <template #actions>
                <NuxtLink to="/admin/albums/new" class="btn btn-primary">Nouvel album</NuxtLink>
            </template>
        </AdminPageHeader>

        <!-- Always in the DOM, so that screen readers announce each new message. -->
        <div ref="noticeRegion" class="empty:absolute focus:outline-none" role="status" tabindex="-1">
            <div v-if="notice" class="alert alert-success alert-soft mb-6">{{ notice }}</div>
        </div>

        <p v-if="loading" class="flex items-center gap-3 text-base-content/70">
            <span class="loading loading-spinner loading-sm" aria-hidden="true" />
            Chargement des albums...
        </p>

        <div v-else-if="loadError" class="alert alert-error alert-soft" role="alert">
            <span>{{ loadError }}</span>
            <button type="button" class="btn btn-sm" @click="load">Réessayer</button>
        </div>

        <p v-else-if="albums.length === 0" class="text-base-content/70">
            Aucun album pour l'instant.
        </p>

        <div v-else class="overflow-x-auto rounded-box border border-base-300 bg-base-100">
            <table class="table">
                <caption class="sr-only">Albums du portfolio, du plus récent au plus ancien</caption>
                <thead>
                    <tr>
                        <th scope="col"><span class="sr-only">Couverture</span></th>
                        <th scope="col">Titre</th>
                        <th scope="col">Catégorie</th>
                        <th scope="col">Visibilité</th>
                        <th scope="col">Photos</th>
                        <th scope="col"><span class="sr-only">Actions</span></th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="album in albums" :key="album['@id']">
                        <td class="w-20">
                            <!-- Decorative: the title next to it names the album. -->
                            <img
                                v-if="album.coverPhoto"
                                :src="mediaUrl(album.coverPhoto.contentUrl)"
                                alt=""
                                class="size-14 rounded-box object-cover"
                                loading="lazy"
                            >
                            <span v-else class="block size-14 rounded-box bg-base-200" />
                        </td>
                        <th scope="row" class="min-w-40">
                            <span class="block font-medium">{{ album.title }}</span>
                            <span class="block font-mono text-xs text-base-content/70">{{ album.slug }}</span>
                        </th>
                        <td>{{ album.category.name }}</td>
                        <td>
                            <span class="badge" :class="album.visible ? 'badge-success badge-soft' : 'badge-ghost'">
                                {{ album.visible ? 'Visible' : 'Masqué' }}
                            </span>
                        </td>
                        <td>{{ album.photoCount }}</td>
                        <td>
                            <div class="flex justify-end gap-2">
                                <NuxtLink :to="`/admin/albums/${album.id}`" class="btn btn-ghost btn-sm">
                                    Modifier<span class="sr-only"> l'album {{ album.title }}</span>
                                </NuxtLink>
                                <button type="button" class="btn btn-ghost btn-sm text-error" @click="askDelete(album)">
                                    Supprimer<span class="sr-only"> l'album {{ album.title }}</span>
                                </button>
                            </div>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>

        <AdminDialog v-model:open="deleteOpen" title="Supprimer l'album">
            <p>
                Supprimer l'album « {{ deleting?.title }} » ? Ses photos ne sont pas supprimées :
                elles restent dans la photothèque et dans leurs autres albums.
            </p>

            <div class="empty:absolute" role="alert">
                <div v-if="deleteError" class="alert alert-error alert-soft text-sm">{{ deleteError }}</div>
            </div>

            <div class="modal-action">
                <button type="button" class="btn btn-ghost" @click="deleteOpen = false">Annuler</button>
                <button type="button" class="btn btn-error" @click="confirmDelete">
                    <span v-if="removing" class="loading loading-spinner loading-sm" aria-hidden="true" />
                    Supprimer l'album
                </button>
            </div>
        </AdminDialog>
    </section>
</template>
