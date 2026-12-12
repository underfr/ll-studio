<script setup lang="ts">
import type { Category } from '~/types/api'

/**
 * Category filters, shared by the gallery and the albums page: daisyUI
 * buttons, filled for the active category.
 *
 * They are links, not buttons: the filter lives in the URL
 * (`?category=<slug>`), so every state of the page can be shared, indexed
 * and navigated with the browser back and forward buttons.
 */
const props = defineProps<{
    /** Categories offered as filters. */
    categories: Category[]
    /** Active slug, empty string when no filter applies. */
    active: string
    /** Page the links point back to, such as "/gallery". */
    base: string
}>()

const route = useRoute()

/**
 * Link to the page filtered on one category. Keeps the other query
 * parameters, notably the display mode.
 *
 * @param slug category slug, empty string to remove the filter
 */
function toCategory(slug: string) {
    const query = { ...route.query }

    if (slug) {
        query.category = slug
    }
    else {
        delete query.category
    }

    return { path: props.base, query }
}
</script>

<template>
    <nav class="filters flex flex-wrap gap-2.5" aria-label="Filtrer par catégorie">
        <NuxtLink
            class="btn btn-sm font-mono uppercase tracking-wider"
            :class="active === '' ? 'btn-primary' : 'btn-outline'"
            :to="toCategory('')"
            :aria-current="active === '' ? 'true' : undefined"
        >
            Tout
        </NuxtLink>

        <NuxtLink
            v-for="category in categories"
            :key="category['@id']"
            class="btn btn-sm font-mono uppercase tracking-wider"
            :class="active === category.slug ? 'btn-primary' : 'btn-outline'"
            :to="toCategory(category.slug)"
            :aria-current="active === category.slug ? 'true' : undefined"
        >
            {{ category.name }}
        </NuxtLink>
    </nav>
</template>
