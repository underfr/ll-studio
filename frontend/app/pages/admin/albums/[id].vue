<script setup lang="ts">
/**
 * Album form (issue #28): creation on /admin/albums/new, edition on
 * /admin/albums/{id}.
 *
 * The composition is sent whole: a PATCH of `photos` replaces the list of
 * the album instead of adding to it (RG-ALB-05). The form therefore starts
 * from the current photos of the album and sends back the full selection.
 * Removing a photo from an album never deletes the photo.
 */
import type AppField from '~/components/AppField.vue'
import type { Album, Category, JsonLdCollection, Photo } from '~/types/api'

definePageMeta({ layout: 'admin' })

const route = useRoute()
const isNew = route.params.id === 'new'

useHead({ title: isNew ? 'Nouvel album' : 'Modifier l\'album' })

const { request } = useSession()

/** Album being edited, null for a creation. */
const album = ref<Album | null>(null)
const categories = ref<Category[]>([])
const photos = ref<Photo[]>([])
const loading = ref(true)
const loadError = ref('')

const form = reactive({
    title: '',
    slug: '',
    description: '',
    /** IRI of the category, empty until one is chosen. */
    category: '',
    visible: true,
    /** IRIs of the selected photos, in the order they were added. */
    photos: [] as string[],
    /** IRI of the cover, empty to fall back on the first photo. */
    coverPhoto: '',
})
const errors = reactive({ title: '', slug: '', category: '' })
const formError = ref('')
const saving = ref(false)

const titleField = ref<InstanceType<typeof AppField> | null>(null)
const slugField = ref<InstanceType<typeof AppField> | null>(null)
const categorySelect = ref<HTMLSelectElement | null>(null)

const categoryId = useId()
const descriptionId = useId()
const coverId = useId()

/** While true, the slug follows the title. Typing in the slug field stops it. */
const slugFollowsTitle = ref(isNew)

/** Selected photos, for the cover menu. */
const selectedPhotos = computed(() => form.photos
    .map(iri => photos.value.find(photo => photo['@id'] === iri))
    .filter((photo): photo is Photo => photo !== undefined))

async function load(): Promise<void> {
    loading.value = true
    loadError.value = ''

    try {
        const [categoryList, photoList, current] = await Promise.all([
            request<JsonLdCollection<Category>>('/api/categories'),
            allMembers<Photo>(request, '/api/photos?itemsPerPage=60'),
            isNew ? Promise.resolve(null) : request<Album>(`/api/albums/${route.params.id}`),
        ])

        categories.value = categoryList.member
        photos.value = photoList
        album.value = current

        if (current) {
            form.title = current.title
            form.slug = current.slug
            form.description = current.description ?? ''
            form.category = current.category['@id']
            form.visible = current.visible
            form.photos = (current.photos ?? []).map(photo => photo['@id'])
            form.coverPhoto = current.coverPhoto?.['@id'] ?? ''
        }
    }
    catch (error) {
        loadError.value = errorStatus(error) === 404
            ? 'Cet album n\'existe pas ou a été supprimé.'
            : apiErrorMessage(error)
    }
    finally {
        loading.value = false
    }
}

load()

watch(() => form.title, (title) => {
    if (slugFollowsTitle.value) {
        form.slug = slugify(title)
    }
})

// A photo taken out of the album can no longer be its cover.
watch(() => form.photos, (selection) => {
    if (form.coverPhoto && !selection.includes(form.coverPhoto)) {
        form.coverPhoto = ''
    }
}, { deep: true })

/** Moves the focus to the first field in error, in the order of the form. */
function focusFirstError(): void {
    if (errors.title) {
        titleField.value?.focus()
    }
    else if (errors.slug) {
        slugField.value?.focus()
    }
    else {
        categorySelect.value?.focus()
    }
}

/** Checks the fields like the API, then creates or updates the album. */
async function submit(): Promise<void> {
    // The button stays enabled during the request: disabling it would drop
    // the focus. A second press is ignored here instead.
    if (saving.value) {
        return
    }

    formError.value = ''
    errors.title = form.title.trim() ? '' : 'Indiquez le titre de l\'album.'
    errors.slug = slugError(form.slug)
    errors.category = form.category ? '' : 'Un album doit appartenir à une catégorie.'

    if (errors.title || errors.slug || errors.category) {
        focusFirstError()

        return
    }

    saving.value = true
    const body = {
        title: form.title.trim(),
        slug: form.slug,
        description: form.description.trim() || null,
        category: form.category,
        visible: form.visible,
        photos: form.photos,
        coverPhoto: form.coverPhoto || null,
    }

    try {
        const saved = album.value
            ? await request<Album>(album.value['@id'], {
                    method: 'PATCH',
                    body,
                    headers: { 'Content-Type': 'application/merge-patch+json' },
                })
            : await request<Album>('/api/albums', {
                    method: 'POST',
                    body,
                    headers: { 'Content-Type': 'application/ld+json' },
                })

        useState<string>('admin-albums-notice').value = `Album « ${saved.title} » ${album.value ? 'enregistré' : 'créé'}.`
        await navigateTo('/admin/albums')
    }
    catch (error) {
        const fields = violationMessages(error)
        errors.title = fields.title ?? ''
        errors.slug = fields.slug ?? ''
        errors.category = fields.category ?? ''

        if (errors.title || errors.slug || errors.category) {
            focusFirstError()
        }
        else {
            formError.value = apiErrorMessage(error)
        }
    }
    finally {
        saving.value = false
    }
}
</script>

<template>
    <section>
        <AdminPageHeader section="Albums" :title="isNew ? 'Nouvel album' : 'Modifier l\'album'">
            Le titre, le slug et la catégorie sont obligatoires.

            <template #actions>
                <NuxtLink to="/admin/albums" class="btn btn-ghost">Retour aux albums</NuxtLink>
            </template>
        </AdminPageHeader>

        <p v-if="loading" class="flex items-center gap-3 text-base-content/70">
            <span class="loading loading-spinner loading-sm" aria-hidden="true" />
            Chargement...
        </p>

        <div v-else-if="loadError" class="alert alert-error alert-soft" role="alert">
            <span>{{ loadError }}</span>
            <button type="button" class="btn btn-sm" @click="load">Réessayer</button>
        </div>

        <form v-else class="flex max-w-4xl flex-col gap-6" novalidate @submit.prevent="submit">
            <div class="empty:absolute" role="alert">
                <div v-if="formError" class="alert alert-error alert-soft text-sm">{{ formError }}</div>
            </div>

            <div class="grid gap-4 md:grid-cols-2">
                <AppField
                    ref="titleField"
                    v-model="form.title"
                    label="Titre"
                    name="title"
                    maxlength="120"
                    required
                    :error="errors.title"
                />

                <AppField
                    ref="slugField"
                    v-model="form.slug"
                    label="Slug (minuscules, chiffres et tirets)"
                    name="slug"
                    maxlength="140"
                    autocomplete="off"
                    spellcheck="false"
                    required
                    :error="errors.slug"
                    @input="slugFollowsTitle = false"
                />
            </div>

            <div class="fieldset">
                <label :for="descriptionId" class="fieldset-legend">Description (facultative)</label>
                <textarea
                    :id="descriptionId"
                    v-model="form.description"
                    name="description"
                    rows="4"
                    class="textarea w-full border-base-content/50"
                />
            </div>

            <div class="grid gap-4 md:grid-cols-2">
                <div class="fieldset">
                    <label :for="categoryId" class="fieldset-legend">Catégorie</label>
                    <select
                        :id="categoryId"
                        ref="categorySelect"
                        v-model="form.category"
                        name="category"
                        class="select w-full"
                        :class="errors.category ? 'select-error' : 'border-base-content/50'"
                        required
                        :aria-invalid="errors.category ? 'true' : undefined"
                        :aria-describedby="errors.category ? `${categoryId}-error` : undefined"
                    >
                        <option value="" disabled>Choisir une catégorie</option>
                        <option v-for="category in categories" :key="category['@id']" :value="category['@id']">
                            {{ category.name }}
                        </option>
                    </select>
                    <p v-if="errors.category" :id="`${categoryId}-error`" class="text-sm text-error">
                        {{ errors.category }}
                    </p>
                </div>

                <label class="label mt-8 cursor-pointer gap-3 self-start text-base-content">
                    <input v-model="form.visible" type="checkbox" name="visible" class="toggle toggle-primary">
                    Visible sur le site
                </label>
            </div>

            <fieldset class="fieldset">
                <legend class="fieldset-legend">Photos de l'album</legend>
                <p class="text-sm text-base-content/70">
                    {{ form.photos.length }} photo{{ form.photos.length > 1 ? 's' : '' }} sélectionnée{{ form.photos.length > 1 ? 's' : '' }}.
                    Retirer une photo de l'album ne la supprime pas.
                </p>

                <p v-if="photos.length === 0" class="text-base-content/70">
                    Aucune photo dans la photothèque pour l'instant.
                </p>

                <ul v-else class="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    <li v-for="photo in photos" :key="photo['@id']">
                        <label
                            class="flex h-full cursor-pointer flex-col overflow-hidden rounded-box border-2 bg-base-100"
                            :class="form.photos.includes(photo['@id']) ? 'border-primary' : 'border-base-300'"
                        >
                            <!-- Decorative: the title of the photo names the checkbox. -->
                            <img :src="mediaUrl(photo.contentUrl)" alt="" class="aspect-4/3 w-full object-cover" loading="lazy">
                            <span class="flex items-start gap-2 p-2 text-sm">
                                <input v-model="form.photos" type="checkbox" :value="photo['@id']" class="checkbox checkbox-sm checkbox-primary mt-0.5">
                                <span>
                                    {{ photo.title }}
                                    <span v-if="photo.visible === false" class="badge badge-ghost badge-sm ml-1">masquée</span>
                                </span>
                            </span>
                        </label>
                    </li>
                </ul>
            </fieldset>

            <div class="fieldset max-w-md">
                <label :for="coverId" class="fieldset-legend">Photo de couverture</label>
                <select :id="coverId" v-model="form.coverPhoto" name="coverPhoto" class="select w-full border-base-content/50">
                    <option value="">Aucune : la première photo de l'album</option>
                    <option v-for="photo in selectedPhotos" :key="photo['@id']" :value="photo['@id']">
                        {{ photo.title }}
                    </option>
                </select>
            </div>

            <div class="flex flex-wrap gap-2">
                <button type="submit" class="btn btn-primary">
                    <span v-if="saving" class="loading loading-spinner loading-sm" aria-hidden="true" />
                    {{ isNew ? 'Créer l\'album' : 'Enregistrer' }}
                </button>
                <NuxtLink to="/admin/albums" class="btn btn-ghost">Annuler</NuxtLink>
            </div>
        </form>
    </section>
</template>
