<script setup lang="ts">
/**
 * Photo form: upload (issue #29) or edition (issue #27) of the title,
 * alternative text, description, category and visibility.
 *
 * On upload, the file is checked in the browser against the limits of the
 * API (see utils/photoFile.ts), then sent as multipart/form-data. On
 * edition, the API takes no file: the current image is shown and the fields
 * are sent as a JSON merge patch. Every error is written under its field and
 * linked to it, whether it comes from the browser or from a 422 of the API;
 * on submit, the focus goes to the first field to fix.
 *
 * Emits `saved` with the photo returned by the API.
 */
import type AppField from '~/components/AppField.vue'
import type { ApiError, Photo } from '~/types/api'
import type { ImageSize } from '~/utils/photoFile'

const props = defineProps<{
    /** Photo to edit; without it, the form uploads a new one. */
    photo?: Photo
}>()

const emit = defineEmits<{ saved: [photo: Photo] }>()

const { request } = useSession()
const { data: categories, pending: categoriesPending, error: categoriesError } = useCategories()

/** Fields of the form, named like the properties of the API. */
type Field = 'imageFile' | 'title' | 'alt' | 'category'

/** Fields in the order of the page, to focus the first one in error. */
const FIELDS: Field[] = ['imageFile', 'title', 'alt', 'category']

const form = reactive({
    title: props.photo?.title ?? '',
    alt: props.photo?.alt ?? '',
    description: props.photo?.description ?? '',
    category: props.photo?.category?.['@id'] ?? '',
    visible: props.photo?.visible ?? true,
})
const errors = reactive<Record<Field, string>>({ imageFile: '', title: '', alt: '', category: '' })
const formError = ref('')
const submitting = ref(false)

const file = ref<File | null>(null)
const preview = ref('')
const size = ref<ImageSize | null>(null)

const fileInput = ref<HTMLInputElement | null>(null)
const titleField = ref<InstanceType<typeof AppField> | null>(null)
const altField = ref<InstanceType<typeof AppField> | null>(null)
const categorySelect = ref<HTMLSelectElement | null>(null)

const id = useId()
const ids = {
    file: `${id}-file`,
    fileHint: `${id}-file-hint`,
    fileError: `${id}-file-error`,
    description: `${id}-description`,
    category: `${id}-category`,
    categoryError: `${id}-category-error`,
    visible: `${id}-visible`,
    visibleHint: `${id}-visible-hint`,
}

const FILE_HINT = `JPEG, PNG ou WebP, ${formatWeight(PHOTO_MAX_BYTES)} au plus, `
    + `entre ${PHOTO_MIN_SIZE.width} × ${PHOTO_MIN_SIZE.height} et ${PHOTO_MAX_SIZE.width} × ${PHOTO_MAX_SIZE.height} pixels.`

const categoryError = computed(() => errors.category
    || (categoriesError.value ? 'Les catégories n\'ont pas pu être chargées. Rechargez la page.' : ''))

/** Releases the preview of the previous file, if any. */
function releasePreview(): void {
    if (preview.value) {
        URL.revokeObjectURL(preview.value)
    }

    preview.value = ''
    size.value = null
}

onBeforeUnmount(releasePreview)

/** Reads the chosen file, shows its preview and checks it at once. */
async function onFileChange(): Promise<void> {
    releasePreview()
    file.value = fileInput.value?.files?.[0] ?? null
    errors.imageFile = ''

    if (!file.value) {
        return
    }

    const chosen = file.value
    const url = URL.createObjectURL(chosen)
    const dimensions = PHOTO_TYPES.includes(chosen.type) ? await readImageSize(url) : null

    // Another file may have been chosen while this one was decoding.
    if (file.value !== chosen) {
        URL.revokeObjectURL(url)

        return
    }

    if (dimensions) {
        preview.value = url
        size.value = dimensions
    }
    else {
        URL.revokeObjectURL(url)
    }

    errors.imageFile = photoFileError(chosen, dimensions)
}

/** Moves the focus to a field, which the screen reader announces with its error. */
function focusField(field: Field): void {
    const targets: Record<Field, { focus: () => void } | null> = {
        imageFile: fileInput.value,
        title: titleField.value,
        alt: altField.value,
        category: categorySelect.value,
    }

    targets[field]?.focus()
}

/** Checks every field in the browser, with the rules of the API. */
function validate(): void {
    if (!props.photo) {
        errors.imageFile = file.value
            ? photoFileError(file.value, size.value)
            : 'Choisissez le fichier de la photo.'
    }

    errors.title = form.title.trim() ? '' : 'Indiquez le titre de la photo.'
    errors.alt = form.alt.trim() ? '' : 'Le texte alternatif est obligatoire pour l\'accessibilité.'
    errors.category = form.category ? '' : 'Choisissez une catégorie.'
}

/**
 * Builds the multipart body expected by POST /api/photos.
 *
 * The API decodes every text field that holds valid JSON, so a title such
 * as "2024" would arrive as a number and be refused. Every value is
 * therefore sent JSON-encoded, which the API turns back into the exact
 * string or boolean.
 */
function buildBody(): FormData {
    const body = new FormData()
    body.append('imageFile', file.value!)
    body.append('title', JSON.stringify(form.title.trim()))
    body.append('alt', JSON.stringify(form.alt.trim()))
    body.append('category', JSON.stringify(form.category))
    body.append('visible', JSON.stringify(form.visible))

    if (form.description.trim()) {
        body.append('description', JSON.stringify(form.description.trim()))
    }

    return body
}

/**
 * Sends the form: an upload in multipart, or a partial update. API Platform
 * only accepts application/merge-patch+json on PATCH, and answers 415 to
 * application/json.
 */
function save(): Promise<Photo> {
    if (!props.photo) {
        return request<Photo>('/api/photos', { method: 'POST', body: buildBody() })
    }

    return request<Photo>(props.photo['@id'], {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/merge-patch+json' },
        body: {
            title: form.title.trim(),
            alt: form.alt.trim(),
            // An emptied description is removed, not kept as an empty text.
            description: form.description.trim() || null,
            category: form.category,
            visible: form.visible,
        },
    })
}

/**
 * Shows the errors of a refused save: the violations of a 422 under their
 * fields, anything else above the form.
 */
function showApiErrors(error: unknown): void {
    const violations = (error as { data?: ApiError } | null)?.data?.violations

    if (errorStatus(error) !== 422 || !violations?.length) {
        formError.value = apiErrorMessage(error)

        return
    }

    const others: string[] = []

    for (const { propertyPath, message } of violations) {
        if (propertyPath in errors) {
            errors[propertyPath as Field] ||= message
        }
        else {
            others.push(message)
        }
    }

    formError.value = others.length
        ? others.join(' ')
        : 'La photo n\'a pas été enregistrée : corrigez les champs signalés.'
}

/** Checks the form, saves the photo, then hands it to the page. */
async function submit(): Promise<void> {
    formError.value = ''
    validate()

    const firstInvalid = FIELDS.find(field => errors[field])

    if (firstInvalid) {
        focusField(firstInvalid)

        return
    }

    submitting.value = true

    try {
        emit('saved', await save())
    }
    catch (error) {
        showApiErrors(error)

        const field = FIELDS.find(name => errors[name])

        if (field) {
            focusField(field)
        }
    }
    finally {
        submitting.value = false
    }
}
</script>

<template>
    <form class="photo-form flex max-w-2xl flex-col gap-4" novalidate @submit.prevent="submit">
        <p class="text-sm text-base-content/70">
            Tous les champs sont obligatoires, sauf la description.
        </p>

        <!-- Always in the DOM, so that the message is announced as soon as it appears. -->
        <div class="empty:absolute" role="alert">
            <div v-if="formError" class="alert alert-error alert-soft text-sm">
                {{ formError }}
            </div>
        </div>

        <!-- The API cannot replace the file of an existing photo: it is only shown. -->
        <figure v-if="photo" class="flex flex-col gap-2">
            <img
                :src="mediaUrl(photo.contentUrl)"
                :alt="photo.alt"
                class="max-h-72 w-fit max-w-full rounded-box border border-base-300 object-contain"
            >
            <figcaption class="text-sm text-base-content/70">
                Fichier : {{ photo.filePath }}. L'image ne peut pas être remplacée : pour en changer, ajoutez une nouvelle photo.
            </figcaption>
        </figure>

        <div v-else class="field fieldset" :class="{ 'field--error': errors.imageFile }">
            <label :for="ids.file" class="field__label fieldset-legend">Fichier de la photo</label>
            <p :id="ids.fileHint" class="text-sm text-base-content/70">{{ FILE_HINT }}</p>

            <input
                :id="ids.file"
                ref="fileInput"
                type="file"
                name="imageFile"
                :accept="PHOTO_TYPES.join(',')"
                required
                class="file-input w-full"
                :class="errors.imageFile ? 'file-input-error' : 'border-base-content/50'"
                :aria-invalid="errors.imageFile ? 'true' : undefined"
                :aria-describedby="errors.imageFile ? `${ids.fileHint} ${ids.fileError}` : ids.fileHint"
                @change="onFileChange"
            >

            <!-- The check runs after the file is decoded: its result is announced. -->
            <div aria-live="polite">
                <p v-if="errors.imageFile" :id="ids.fileError" class="field__error text-sm text-error">
                    {{ errors.imageFile }}
                </p>

                <figure v-if="preview && size && file" class="mt-2 flex flex-col gap-2">
                    <img
                        :src="preview"
                        alt="Aperçu de l'image choisie"
                        class="max-h-72 w-fit max-w-full rounded-box border border-base-300 object-contain"
                    >
                    <figcaption class="text-sm text-base-content/70">
                        {{ file.name }}, {{ size.width }} × {{ size.height }} px, {{ formatWeight(file.size) }}
                    </figcaption>
                </figure>
            </div>
        </div>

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
            ref="altField"
            v-model="form.alt"
            label="Texte alternatif"
            name="alt"
            hint="Décrivez ce que montre la photo, pour les personnes qui ne la voient pas."
            required
            :error="errors.alt"
        />

        <div class="field fieldset">
            <label :for="ids.description" class="field__label fieldset-legend">Description</label>

            <textarea
                :id="ids.description"
                v-model="form.description"
                name="description"
                rows="4"
                class="textarea w-full border-base-content/50"
            />
        </div>

        <div class="field fieldset" :class="{ 'field--error': categoryError }">
            <label :for="ids.category" class="field__label fieldset-legend">Catégorie</label>

            <select
                :id="ids.category"
                ref="categorySelect"
                v-model="form.category"
                name="category"
                required
                class="select w-full"
                :class="categoryError ? 'select-error' : 'border-base-content/50'"
                :aria-invalid="categoryError ? 'true' : undefined"
                :aria-describedby="categoryError ? ids.categoryError : undefined"
            >
                <option value="" disabled>
                    {{ categoriesPending ? 'Chargement des catégories...' : 'Choisir une catégorie' }}
                </option>
                <option v-for="category in categories?.member ?? []" :key="category['@id']" :value="category['@id']">
                    {{ category.name }}
                </option>
            </select>

            <p v-if="categoryError" :id="ids.categoryError" class="field__error text-sm text-error">
                {{ categoryError }}
            </p>
        </div>

        <div class="fieldset">
            <label :for="ids.visible" class="flex cursor-pointer items-center gap-3 font-medium">
                <input
                    :id="ids.visible"
                    v-model="form.visible"
                    type="checkbox"
                    name="visible"
                    class="toggle toggle-primary"
                    :aria-describedby="ids.visibleHint"
                >
                Publier la photo sur le site
            </label>
            <p :id="ids.visibleHint" class="text-sm text-base-content/70">
                Une photo masquée reste dans l'administration mais n'apparaît pas sur le site.
            </p>
        </div>

        <button type="submit" class="btn btn-primary mt-2 self-start" :disabled="submitting">
            <span v-if="submitting" class="loading loading-spinner loading-sm" aria-hidden="true" />
            <template v-if="photo">{{ submitting ? 'Enregistrement...' : 'Enregistrer les modifications' }}</template>
            <template v-else>{{ submitting ? 'Envoi en cours...' : 'Ajouter la photo' }}</template>
        </button>
    </form>
</template>
