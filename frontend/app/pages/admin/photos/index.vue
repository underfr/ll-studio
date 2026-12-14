<script setup lang="ts">
/**
 * Photo management (issue #27): list with thumbnails, filters and
 * pagination of the API, publication toggle and deletion.
 *
 * The filters and the page live in the URL, like on the gallery: a
 * reload, the back button or a shared link give the same list. The list is
 * read with the session, so that hidden photos appear too.
 */
import type { JsonLdCollection, Photo } from '~/types/api'

definePageMeta({ layout: 'admin' })

useHead({ title: 'Photos' })

const route = useRoute()
const router = useRouter()
const { request } = useSession()
const { data: categories } = useCategories()

/** Photos per page, sent to the API so that the page count matches. */
const PAGE_SIZE = 24

const page = computed(() => Math.max(1, Number(route.query.page) || 1))

/** Values of the filter form, copied from the URL and applied on submit. */
const filters = reactive({ title: '', category: '', visible: '' })

watch(() => route.query, (query) => {
    filters.title = String(query.title ?? '')
    filters.category = String(query.category ?? '')
    filters.visible = String(query.visible ?? '')
}, { immediate: true })

const { data, status, error, refresh } = await useAsyncData(
    'admin-photos',
    () => request<JsonLdCollection<Photo>>('/api/photos', {
        // $fetch drops undefined values from the query string.
        query: {
            page: page.value,
            itemsPerPage: PAGE_SIZE,
            title: route.query.title || undefined,
            'category.slug': route.query.category || undefined,
            visible: route.query.visible || undefined,
        },
    }),
    { watch: [() => route.query] },
)

const photos = computed(() => data.value?.member ?? [])
const total = computed(() => data.value?.totalItems ?? 0)
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))
const filtered = computed(() => Boolean(route.query.title || route.query.category || route.query.visible))

/** Applies the filters, back to the first page. */
function applyFilters(): void {
    router.push({
        query: {
            title: filters.title.trim() || undefined,
            category: filters.category || undefined,
            visible: filters.visible || undefined,
        },
    })
}

/** Link to another page of the list, filters kept. */
function pageLink(target: number) {
    return { query: { ...route.query, page: target > 1 ? target : undefined } }
}

/** Result of the last action, announced by the status region. */
const notice = ref('')
const noticeElement = ref<HTMLElement | null>(null)
const busy = ref<string | null>(null)

/**
 * Publishes or hides a photo. The row is updated in place: the focus stays
 * on its button, whose label now offers the opposite action.
 */
async function toggleVisibility(photo: Photo): Promise<void> {
    // Not `disabled` on the button: Chromium drops the focus of a disabled element.
    if (busy.value === photo['@id']) {
        return
    }

    busy.value = photo['@id']
    notice.value = ''

    try {
        const updated = await request<Photo>(photo['@id'], {
            method: 'PATCH',
            // API Platform answers 415 to application/json on PATCH.
            headers: { 'Content-Type': 'application/merge-patch+json' },
            body: { visible: !photo.visible },
        })

        photo.visible = updated.visible
        notice.value = `« ${photo.title} » est ${photo.visible ? 'publiée sur le site' : 'masquée du site'}.`
    }
    catch (failure) {
        notice.value = `« ${photo.title} » n'a pas été modifiée : ${apiErrorMessage(failure)}`
    }
    finally {
        busy.value = null
    }
}

/* Deletion, confirmed in a modal dialog. */
const dialog = ref<HTMLDialogElement | null>(null)
const toDelete = ref<Photo | null>(null)
const deleteError = ref('')
const deleting = ref(false)

/**
 * Asks for confirmation. The native dialog keeps the focus inside, closes
 * with Escape and gives the focus back to the button that opened it.
 */
async function confirmDelete(photo: Photo): Promise<void> {
    toDelete.value = photo
    deleteError.value = ''
    // The content must be rendered first, for autofocus to find its button.
    await nextTick()
    dialog.value?.showModal()
}

/**
 * Deletes the photo, then reloads the list. Its row, which held the focus,
 * is gone: the focus goes to the confirmation message instead.
 */
async function deletePhoto(): Promise<void> {
    const photo = toDelete.value

    if (!photo) {
        return
    }

    deleting.value = true
    deleteError.value = ''

    try {
        await request(photo['@id'], { method: 'DELETE' })
        dialog.value?.close()
        notice.value = `« ${photo.title} » a été supprimée.`

        // The last photo of a page is gone: show the page before.
        if (photos.value.length === 1 && page.value > 1) {
            await router.replace(pageLink(page.value - 1))
        }
        else {
            await refresh()
        }

        await nextTick()
        noticeElement.value?.focus()
    }
    catch (failure) {
        deleteError.value = apiErrorMessage(failure)
    }
    finally {
        deleting.value = false
    }
}

/** Upload date, the French way: "18 août 2024". */
function formatDate(date: string | undefined): string {
    return date ? new Date(date).toLocaleDateString('fr-FR', { dateStyle: 'long' }) : ''
}
</script>

<template>
    <section>
        <AdminPageHeader section="Photos" title="Photographies">
            Publiez, masquez, modifiez ou supprimez les photos du portfolio.

            <template #actions>
                <NuxtLink to="/admin/photos/new" class="btn btn-primary">Ajouter une photo</NuxtLink>
            </template>
        </AdminPageHeader>

        <form
            class="mb-6 grid items-end gap-x-4 gap-y-2 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_auto]"
            role="search"
            aria-label="Filtrer les photos"
            @submit.prevent="applyFilters"
        >
            <AppField v-model="filters.title" label="Titre contient" type="search" name="title" />

            <div class="fieldset">
                <label for="filter-category" class="fieldset-legend">Catégorie</label>
                <select id="filter-category" v-model="filters.category" class="select w-full border-base-content/50">
                    <option value="">Toutes</option>
                    <option v-for="category in categories?.member ?? []" :key="category['@id']" :value="category.slug">
                        {{ category.name }}
                    </option>
                </select>
            </div>

            <div class="fieldset">
                <label for="filter-visible" class="fieldset-legend">Visibilité</label>
                <select id="filter-visible" v-model="filters.visible" class="select w-full border-base-content/50">
                    <option value="">Toutes</option>
                    <option value="true">Publiées</option>
                    <option value="false">Masquées</option>
                </select>
            </div>

            <div class="flex gap-2 pb-1">
                <button type="submit" class="btn btn-primary">Filtrer</button>
                <NuxtLink v-if="filtered" to="/admin/photos" class="btn btn-ghost">Tout afficher</NuxtLink>
            </div>
        </form>

        <!--
            Status region, always in the DOM so that its messages are
            announced. The message takes the focus after a deletion.
        -->
        <div role="status">
            <p
                v-if="notice"
                ref="noticeElement"
                class="mb-4 rounded-box bg-base-200 px-4 py-3 text-sm focus:outline-2 focus:outline-offset-2"
                tabindex="-1"
            >
                {{ notice }}
            </p>
        </div>

        <div v-if="error" class="alert alert-error alert-soft" role="alert">
            <span>La liste n'a pas pu être chargée : {{ apiErrorMessage(error) }}</span>
            <button type="button" class="btn btn-sm" @click="() => refresh()">Réessayer</button>
        </div>

        <template v-else>
            <p class="mb-3 text-sm text-base-content/70" aria-live="polite">
                <template v-if="status === 'pending'">Chargement des photos...</template>
                <template v-else>
                    {{ total }} {{ total > 1 ? 'photos' : 'photo' }}{{ filtered ? ' pour ces filtres' : '' }}<template v-if="pageCount > 1">, page {{ page }} sur {{ pageCount }}</template>
                </template>
            </p>

            <div v-if="photos.length" class="overflow-x-auto rounded-box border border-base-300 bg-base-100">
                <table class="table">
                    <caption class="sr-only">Photos du portfolio, page {{ page }} sur {{ pageCount }}</caption>
                    <thead>
                        <tr>
                            <th scope="col">Image</th>
                            <th scope="col">Titre</th>
                            <th scope="col">Catégorie</th>
                            <th scope="col">Visibilité</th>
                            <th scope="col">Ajoutée le</th>
                            <th scope="col">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="photo in photos" :key="photo['@id']">
                            <td>
                                <img
                                    :src="mediaUrl(photo.contentUrl)"
                                    :alt="photo.alt"
                                    width="64"
                                    height="64"
                                    loading="lazy"
                                    class="size-16 max-w-none rounded-field object-cover"
                                >
                            </td>
                            <th scope="row" class="font-medium">{{ photo.title }}</th>
                            <td>{{ photo.category?.name }}</td>
                            <td>
                                <span class="badge badge-soft" :class="photo.visible ? 'badge-success' : 'badge-neutral'">
                                    {{ photo.visible ? 'Publiée' : 'Masquée' }}
                                </span>
                            </td>
                            <td class="whitespace-nowrap">{{ formatDate(photo.createdAt) }}</td>
                            <td>
                                <!-- The hidden text names the photo: "Masquer" alone would be ambiguous out of the table. -->
                                <div class="flex flex-wrap gap-1">
                                    <button
                                        type="button"
                                        class="btn btn-ghost btn-sm"
                                        :aria-busy="busy === photo['@id']"
                                        @click="toggleVisibility(photo)"
                                    >
                                        {{ photo.visible ? 'Masquer' : 'Publier' }}<span class="sr-only"> « {{ photo.title }} »</span>
                                    </button>
                                    <NuxtLink :to="`/admin/photos/${photo.id}`" class="btn btn-ghost btn-sm">
                                        Modifier<span class="sr-only"> « {{ photo.title }} »</span>
                                    </NuxtLink>
                                    <button type="button" class="btn btn-ghost btn-sm text-error" @click="confirmDelete(photo)">
                                        Supprimer<span class="sr-only"> « {{ photo.title }} »</span>
                                    </button>
                                </div>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <p v-else-if="status !== 'pending'" class="alert">
                {{ filtered ? 'Aucune photo ne correspond à ces filtres.' : 'Aucune photo pour le moment.' }}
            </p>

            <nav v-if="pageCount > 1" class="mt-6 flex items-center justify-center gap-2" aria-label="Pages de la liste">
                <NuxtLink v-if="page > 1" :to="pageLink(page - 1)" class="btn btn-ghost">Page précédente</NuxtLink>
                <span class="text-sm">Page {{ page }} sur {{ pageCount }}</span>
                <NuxtLink v-if="page < pageCount" :to="pageLink(page + 1)" class="btn btn-ghost">Page suivante</NuxtLink>
            </nav>
        </template>

        <dialog ref="dialog" class="modal" aria-labelledby="delete-title" @close="toDelete = null">
            <div v-if="toDelete" class="modal-box">
                <h2 id="delete-title" class="font-display text-2xl">Supprimer cette photo ?</h2>
                <p class="mt-3">
                    « {{ toDelete.title }} » sera retirée du site et de ses albums, et son fichier effacé.
                    Cette action est définitive.
                </p>

                <div v-if="deleteError" class="alert alert-error alert-soft mt-4 text-sm" role="alert">
                    {{ deleteError }}
                </div>

                <div class="modal-action">
                    <!-- The focus starts on the harmless choice. -->
                    <button type="button" class="btn btn-ghost" autofocus @click="dialog?.close()">Annuler</button>
                    <button type="button" class="btn btn-error" :disabled="deleting" @click="deletePhoto">
                        <span v-if="deleting" class="loading loading-spinner loading-sm" aria-hidden="true" />
                        {{ deleting ? 'Suppression...' : 'Supprimer définitivement' }}
                    </button>
                </div>
            </div>
        </dialog>
    </section>
</template>
