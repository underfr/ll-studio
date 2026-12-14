<script setup lang="ts">
/**
 * Edition of a photo (issue #27): title, alternative text, description,
 * category and visibility. The photo is read with the session, so that a
 * hidden photo can be edited too.
 */
import type { Photo } from '~/types/api'

definePageMeta({ layout: 'admin' })

const route = useRoute()
const { request } = useSession()

const { data: photo, error, status } = await useAsyncData(
    `admin-photo-${route.params.id}`,
    () => request<Photo>(`/api/photos/${route.params.id}`),
)

useHead({ title: () => photo.value ? `Modifier « ${photo.value.title} »` : 'Modifier une photo' })

const loadError = computed(() => {
    if (!error.value) {
        return ''
    }

    return errorStatus(error.value) === 404
        ? 'Cette photo n\'existe pas ou a été supprimée.'
        : apiErrorMessage(error.value)
})

const saved = ref(false)
const confirmation = ref<HTMLElement | null>(null)

/** Keeps the saved values and confirms, with the focus on the message. */
async function onSaved(updated: Photo): Promise<void> {
    photo.value = updated
    saved.value = true
    await nextTick()
    confirmation.value?.focus()
}
</script>

<template>
    <section>
        <AdminPageHeader section="Photos" :title="photo ? `Modifier « ${photo.title} »` : 'Modifier une photo'">
            <template #actions>
                <NuxtLink to="/admin/photos" class="btn btn-ghost">Retour aux photos</NuxtLink>
            </template>
        </AdminPageHeader>

        <p v-if="status === 'pending'" class="flex items-center gap-2" role="status">
            <span class="loading loading-spinner loading-sm" aria-hidden="true" />
            Chargement de la photo...
        </p>

        <div v-else-if="loadError" class="alert alert-error alert-soft max-w-2xl" role="alert">
            {{ loadError }}
        </div>

        <template v-else-if="photo">
            <div
                v-if="saved"
                ref="confirmation"
                class="alert alert-success alert-soft mb-6 max-w-2xl focus:outline-2 focus:outline-offset-2"
                tabindex="-1"
            >
                Les modifications ont été enregistrées.
            </div>

            <!-- A new attempt hides the previous confirmation, which could contradict its result. -->
            <AdminPhotoForm :photo="photo" @submit="saved = false" @saved="onSaved" />
        </template>
    </section>
</template>
