<script setup lang="ts">
/** Photo management (placeholder until issues #27 and #29). */
definePageMeta({ layout: 'admin' })

useHead({ title: 'Photos' })
</script>

<template>
    <section>
        <AdminPageHeader section="Photos" title="Photographies" />

        <div class="alert" role="note">
            <svg class="size-5 shrink-0 text-info" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path stroke-linecap="round" d="M12 8h.01M11 12h1v4h1" />
            </svg>
            <span>Écran en préparation : liste, ajout, modification et suppression à l'issue #27, envoi des fichiers à l'issue #29.</span>
        </div>
    </section>
</template>
