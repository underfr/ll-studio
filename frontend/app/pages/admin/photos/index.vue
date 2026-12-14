<script setup lang="ts">
/** Photo management (list to come with issue #27). */
definePageMeta({ layout: 'admin' })

useHead({ title: 'Photos' })
</script>

<template>
    <section>
        <AdminPageHeader section="Photos" title="Photographies">
            <template #actions>
                <NuxtLink to="/admin/photos/new" class="btn btn-primary">Ajouter une photo</NuxtLink>
            </template>
        </AdminPageHeader>

        <div class="alert" role="note">
            <svg class="size-5 shrink-0 text-info" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path stroke-linecap="round" d="M12 8h.01M11 12h1v4h1" />
            </svg>
            <span>Liste, modification et suppression des photos en préparation (issue #27).</span>
        </div>
    </section>
</template>
