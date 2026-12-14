<script setup lang="ts">
/**
 * Photo upload (issue #29).
 *
 * After an upload, the page stays on an empty form, ready for the next
 * photo: a series is often added in one go. The confirmation takes the
 * focus, since the button that had it disappears with the old form.
 */
import type { Photo } from '~/types/api'

definePageMeta({ layout: 'admin' })

useHead({ title: 'Ajouter une photo' })

const added = ref('')
const formKey = ref(0)
const confirmation = ref<HTMLElement | null>(null)

/** Confirms the upload and starts again from an empty form. */
async function onSaved(photo: Photo): Promise<void> {
    added.value = photo.title
    formKey.value++
    await nextTick()
    confirmation.value?.focus()
}
</script>

<template>
    <section>
        <AdminPageHeader section="Photos" title="Ajouter une photo">
            L'image est vérifiée avant l'envoi : format, poids et dimensions.

            <template #actions>
                <NuxtLink to="/admin/photos" class="btn btn-ghost">Retour aux photos</NuxtLink>
            </template>
        </AdminPageHeader>

        <div
            v-if="added"
            ref="confirmation"
            class="alert alert-success alert-soft mb-6 max-w-2xl focus:outline-2 focus:outline-offset-2"
            tabindex="-1"
        >
            La photo « {{ added }} » a été ajoutée. Vous pouvez en ajouter une autre.
        </div>

        <!-- A new key gives an empty form and releases the previous preview. -->
        <AdminPhotoForm :key="formKey" @saved="onSaved" />
    </section>
</template>
