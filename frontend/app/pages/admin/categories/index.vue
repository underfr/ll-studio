<script setup lang="ts">
/**
 * Category management (issue #28): list, creation, edition and deletion.
 *
 * The form and the confirmation open in an AdminDialog. A category still
 * used by photos or albums cannot be deleted: the API answers 409 with a
 * French message (issue #88), shown as is in the confirmation.
 */
import type AppField from '~/components/AppField.vue'
import type { Category, JsonLdCollection } from '~/types/api'

definePageMeta({ layout: 'admin' })

useHead({ title: 'Catégories' })

const { request } = useSession()

const categories = ref<Category[]>([])
const loading = ref(true)
const loadError = ref('')

/** Outcome of the last action, announced politely. */
const notice = ref('')
const noticeRegion = ref<HTMLElement | null>(null)

/** Category being edited, null for a creation. */
const editing = ref<Category | null>(null)
const formOpen = ref(false)
const form = reactive({ name: '', slug: '' })
const errors = reactive({ name: '', slug: '' })
const formError = ref('')
const saving = ref(false)
const nameField = ref<InstanceType<typeof AppField> | null>(null)
const slugField = ref<InstanceType<typeof AppField> | null>(null)

/** While true, the slug follows the name. Typing in the slug field stops it. */
const slugFollowsName = ref(true)

/** Category awaiting deletion confirmation, null when the dialog is closed. */
const deleting = ref<Category | null>(null)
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
        categories.value = (await request<JsonLdCollection<Category>>('/api/categories')).member
    }
    catch (error) {
        loadError.value = apiErrorMessage(error)
    }
    finally {
        loading.value = false
    }
}

load()

watch(() => form.name, (name) => {
    if (slugFollowsName.value) {
        form.slug = slugify(name)
    }
})

/** Opens the form, empty for a creation, filled for an edition. */
function openForm(category: Category | null): void {
    editing.value = category
    // The slug of an existing category is in public URLs: it never follows the name.
    slugFollowsName.value = category === null
    form.name = category?.name ?? ''
    form.slug = category?.slug ?? ''
    errors.name = ''
    errors.slug = ''
    formError.value = ''
    formOpen.value = true
}

/** Checks the fields like the API, then creates or updates the category. */
async function submit(): Promise<void> {
    // The button stays enabled during the request: disabling it would drop
    // the focus. A second press is ignored here instead.
    if (saving.value) {
        return
    }

    formError.value = ''
    errors.name = form.name.trim() ? '' : 'Indiquez le nom de la catégorie.'
    errors.slug = slugError(form.slug)

    if (errors.name || errors.slug) {
        (errors.name ? nameField : slugField).value?.focus()

        return
    }

    saving.value = true
    const body = { name: form.name.trim(), slug: form.slug }

    try {
        const saved = editing.value
            ? await request<Category>(editing.value['@id'], {
                    method: 'PATCH',
                    body,
                    headers: { 'Content-Type': 'application/merge-patch+json' },
                })
            : await request<Category>('/api/categories', {
                    method: 'POST',
                    body,
                    headers: { 'Content-Type': 'application/ld+json' },
                })

        notice.value = `Catégorie « ${saved.name} » ${editing.value ? 'modifiée' : 'créée'}.`
        formOpen.value = false
        // Updated in place rather than reloaded: the rows, and the button the
        // focus goes back to, stay in the page. Same order as the API.
        categories.value = [...categories.value.filter(item => item.id !== saved.id), saved]
            .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
    }
    catch (error) {
        const fields = violationMessages(error)
        errors.name = fields.name ?? ''
        errors.slug = fields.slug ?? ''

        if (errors.name || errors.slug) {
            (errors.name ? nameField : slugField).value?.focus()
        }
        else {
            formError.value = apiErrorMessage(error)
        }
    }
    finally {
        saving.value = false
    }
}

function askDelete(category: Category): void {
    deleteError.value = ''
    deleting.value = category
}

/**
 * Deletes the category. On a refusal, the dialog stays open with the API
 * message. On success, the row disappears with the button that had the
 * focus: the focus goes to the announcement instead.
 */
async function confirmDelete(): Promise<void> {
    const category = deleting.value

    if (!category || removing.value) {
        return
    }

    removing.value = true
    deleteError.value = ''

    try {
        await request(category['@id'], { method: 'DELETE' })
        deleting.value = null
        categories.value = categories.value.filter(item => item.id !== category.id)
        notice.value = `Catégorie « ${category.name} » supprimée.`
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
        <AdminPageHeader section="Catégories" title="Catégories">
            Les univers qui servent de filtres sur la galerie et la page des albums.

            <template #actions>
                <button type="button" class="btn btn-primary" @click="openForm(null)">
                    Nouvelle catégorie
                </button>
            </template>
        </AdminPageHeader>

        <!-- Always in the DOM, so that screen readers announce each new message. -->
        <div ref="noticeRegion" class="empty:absolute focus:outline-none" role="status" tabindex="-1">
            <div v-if="notice" class="alert alert-success alert-soft mb-6">{{ notice }}</div>
        </div>

        <p v-if="loading" class="flex items-center gap-3 text-base-content/70">
            <span class="loading loading-spinner loading-sm" aria-hidden="true" />
            Chargement des catégories...
        </p>

        <div v-else-if="loadError" class="alert alert-error alert-soft" role="alert">
            <span>{{ loadError }}</span>
            <button type="button" class="btn btn-sm" @click="load">Réessayer</button>
        </div>

        <p v-else-if="categories.length === 0" class="text-base-content/70">
            Aucune catégorie pour l'instant.
        </p>

        <div v-else class="overflow-x-auto rounded-box border border-base-300 bg-base-100">
            <table class="table">
                <caption class="sr-only">Catégories du portfolio</caption>
                <thead>
                    <tr>
                        <th scope="col">Nom</th>
                        <th scope="col">Slug</th>
                        <th scope="col">Photos</th>
                        <th scope="col"><span class="sr-only">Actions</span></th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="category in categories" :key="category['@id']">
                        <th scope="row" class="font-medium">{{ category.name }}</th>
                        <td class="font-mono text-sm">{{ category.slug }}</td>
                        <td>{{ category.photoCount ?? 0 }}</td>
                        <td>
                            <div class="flex justify-end gap-2">
                                <button type="button" class="btn btn-ghost btn-sm" @click="openForm(category)">
                                    Modifier<span class="sr-only"> la catégorie {{ category.name }}</span>
                                </button>
                                <button type="button" class="btn btn-ghost btn-sm text-error" @click="askDelete(category)">
                                    Supprimer<span class="sr-only"> la catégorie {{ category.name }}</span>
                                </button>
                            </div>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>

        <AdminDialog v-model:open="formOpen" :title="editing ? 'Modifier la catégorie' : 'Nouvelle catégorie'">
            <div class="empty:absolute" role="alert">
                <div v-if="formError" class="alert alert-error alert-soft text-sm">{{ formError }}</div>
            </div>

            <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
                <AppField
                    ref="nameField"
                    v-model="form.name"
                    label="Nom"
                    name="name"
                    maxlength="50"
                    required
                    :error="errors.name"
                />

                <AppField
                    ref="slugField"
                    v-model="form.slug"
                    label="Slug (minuscules, chiffres et tirets)"
                    name="slug"
                    maxlength="60"
                    autocomplete="off"
                    spellcheck="false"
                    required
                    :error="errors.slug"
                    @input="slugFollowsName = false"
                />

                <div class="modal-action">
                    <button type="button" class="btn btn-ghost" @click="formOpen = false">Annuler</button>
                    <button type="submit" class="btn btn-primary">
                        <span v-if="saving" class="loading loading-spinner loading-sm" aria-hidden="true" />
                        {{ editing ? 'Enregistrer' : 'Créer la catégorie' }}
                    </button>
                </div>
            </form>
        </AdminDialog>

        <AdminDialog v-model:open="deleteOpen" title="Supprimer la catégorie">
            <p>Supprimer la catégorie « {{ deleting?.name }} » ? Cette action est définitive.</p>

            <div class="empty:absolute" role="alert">
                <div v-if="deleteError" class="alert alert-error alert-soft text-sm">{{ deleteError }}</div>
            </div>

            <div class="modal-action">
                <button type="button" class="btn btn-ghost" @click="deleteOpen = false">Annuler</button>
                <button type="button" class="btn btn-error" @click="confirmDelete">
                    <span v-if="removing" class="loading loading-spinner loading-sm" aria-hidden="true" />
                    Supprimer
                </button>
            </div>
        </AdminDialog>
    </section>
</template>
