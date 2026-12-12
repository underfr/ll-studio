<script setup lang="ts">
/** List of the published albums, filtered by category. */
useHead({ title: 'Albums' })

const route = useRoute()

/*
 * As in the gallery, the filter lives in the URL: /albums?category=spectacle
 * is a link that can be shared and indexed.
 */
const activeCategory = computed(() => String(route.query.category ?? ''))

const { data: albums } = await useAlbums(() => ({
    itemsPerPage: 24,
    'category.slug': activeCategory.value || undefined,
}))

const { data: categories } = await useCategories()

const albumList = computed(() => albums.value?.member ?? [])
const total = computed(() => albums.value?.totalItems ?? 0)
const availableCategories = computed(() => categories.value?.member ?? [])
</script>

<template>
    <div class="albums px-5.5 pt-10 pb-20 desktop:px-10 desktop:pt-13 desktop:pb-25">
        <div class="mb-6.5">
            <p class="eyebrow">Séries photographiques</p>
            <h1 class="font-display text-[clamp(56px,6.5vw,90px)] tracking-[-1.5px]">Albums</h1>
        </div>

        <AppCategoryFilters
            :categories="availableCategories"
            :active="activeCategory"
            base="/albums"
        />

        <p class="albums__count mt-5.5 mb-4 font-mono text-[11px] uppercase tracking-[2px] text-base-content/60" aria-live="polite">
            {{ total }} {{ total > 1 ? 'séries' : 'série' }}
        </p>

        <!--
            auto-fill rather than auto-fit, as on the home page: two albums
            alone keep the intended card size instead of stretching.
        -->
        <div
            v-if="albumList.length"
            class="albums__grid grid gap-3.5 tablet:grid-cols-[repeat(auto-fill,minmax(260px,1fr))] tablet:gap-5"
        >
            <AppAlbumCard
                v-for="(album, position) in albumList"
                :key="album['@id']"
                :album="album"
                :priority="position < 4"
            />
        </div>

        <p v-else class="albums__empty alert">
            Aucune série publiée dans cette catégorie pour le moment.
        </p>
    </div>
</template>
