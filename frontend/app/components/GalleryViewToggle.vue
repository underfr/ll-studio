<script setup lang="ts">
/**
 * Switch between the two display modes of the gallery, on the daisyUI
 * "join".
 *
 * Like the filters, the mode lives in the URL (`?view=grid`, masonry being
 * the default and left out): a link to the gallery in grid mode stays a
 * shareable link.
 */

/** Display modes of the gallery, matching the AppPhotoCard variants. */
export type DisplayMode = 'masonry' | 'grid'

defineProps<{
    /** Mode currently displayed, read from the URL by the page. */
    active: DisplayMode
}>()

const route = useRoute()

/**
 * Link to the gallery in the given mode, keeping the other query parameters
 * (notably the category filter).
 */
function toMode(mode: DisplayMode) {
    const query = { ...route.query }

    if (mode === 'grid') {
        query.view = 'grid'
    }
    else {
        delete query.view
    }

    return { path: '/gallery', query }
}
</script>

<template>
    <div class="view-toggle flex items-center gap-2.5">
        <span id="view-toggle-label" class="font-mono text-[11px] uppercase tracking-[2px] text-base-content/60">Affichage</span>

        <div class="join" role="group" aria-labelledby="view-toggle-label">
            <NuxtLink
                class="btn btn-sm join-item font-mono"
                :class="active === 'masonry' ? 'btn-primary' : 'btn-outline'"
                :to="toMode('masonry')"
                :aria-current="active === 'masonry' ? 'true' : undefined"
            >
                Mosaïque
            </NuxtLink>
            <NuxtLink
                class="btn btn-sm join-item font-mono"
                :class="active === 'grid' ? 'btn-primary' : 'btn-outline'"
                :to="toMode('grid')"
                :aria-current="active === 'grid' ? 'true' : undefined"
            >
                Grille
            </NuxtLink>
        </div>
    </div>
</template>
