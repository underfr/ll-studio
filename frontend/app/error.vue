<script setup lang="ts">
import type { NuxtError } from '#app'

/**
 * Error screen of the public site.
 *
 * Nuxt renders this component instead of app.vue: without an explicit
 * <NuxtLayout>, the page would lose the header, the footer and the skip
 * link, and would leave the site's look at the very moment the visitor is
 * already lost.
 */
const props = defineProps<{
    /** Error raised by Nuxt or by a page through createError(). */
    error: NuxtError
}>()

const isNotFound = computed(() => props.error.statusCode === 404)

const title = computed(() => isNotFound.value
    ? "Cette page n'existe pas."
    : "Quelque chose s'est mal passé.")

/*
 * The displayed text comes from `data.detail`, which our own createError
 * calls fill. The Nuxt statusMessage is deliberately not used: on an unknown
 * route it reads "Page not found: /the-requested-path", in English and
 * echoing back what the visitor typed. Everything else falls back to a fixed
 * sentence, so that nothing internal is ever exposed.
 */
const message = computed(() => {
    const detail = (props.error.data as { detail?: string } | undefined)?.detail

    if (detail) {
        return detail
    }

    return isNotFound.value
        ? 'Cette adresse ne correspond à aucune page du site.'
        : "Le serveur n'a pas pu répondre. Vous pouvez réessayer dans un instant."
})

useHead(() => ({
    title: isNotFound.value ? 'Page introuvable' : 'Erreur',
    // An error page has no place in a search engine index.
    meta: [{ name: 'robots', content: 'noindex' }],
}))

/**
 * Leaves the error state, then navigates to the given path.
 *
 * Plain anchors are used, not <NuxtLink>: the component's internal click
 * handler navigates on its own and leaves the error screen mounted, so the
 * address changed while the page did not. The href attribute stays real, so
 * the link opens in a new tab and is announced correctly to assistive
 * technologies.
 */
async function leave(path: string): Promise<void> {
    await clearError({ redirect: path })
}
</script>

<template>
    <NuxtLayout>
        <section class="error-page mx-auto max-w-360 px-5.5 py-24 desktop:px-10">
            <p class="section__kicker eyebrow">Erreur {{ error.statusCode }}</p>

            <h1 class="error-page__title mt-4 max-w-[16ch] font-display text-[clamp(40px,7vw,76px)] tracking-[-1px]">{{ title }}</h1>

            <p class="error-page__message mt-6 max-w-[48ch] text-base-content/70">{{ message }}</p>

            <div class="mt-10 flex flex-wrap items-center gap-x-7 gap-y-4">
                <a href="/" class="button btn btn-primary" @click.prevent="leave('/')">
                    Retour à l'accueil
                </a>

                <a
                    v-if="isNotFound"
                    href="/gallery"
                    class="section__link link link-hover link-secondary font-mono text-xs uppercase tracking-wider"
                    @click.prevent="leave('/gallery')"
                >
                    Voir la galerie
                </a>
            </div>
        </section>
    </NuxtLayout>
</template>
