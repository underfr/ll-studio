<script setup lang="ts">
import type { DisplayMode } from '~/components/GalleryViewToggle.vue'

/**
 * Photo gallery: every visible photograph, filtered by category, in masonry
 * or grid mode, with the lightbox.
 */
useHead({ title: 'Galerie' })

const route = useRoute()

/*
 * The whole state of the gallery lives in the URL: filtered category and
 * display mode. Each view can then be shared, indexed and navigated with the
 * back and forward buttons.
 */
const activeCategory = computed(() => String(route.query.category ?? ''))
const activeMode = computed<DisplayMode>(() => route.query.view === 'grid' ? 'grid' : 'masonry')

/*
 * The mockup has no pagination. Rather than inventing one, the page loads a
 * generous first batch and offers to load more only when something is left
 * to see.
 */
const PAGE_SIZE = 24
const requestedCount = ref(PAGE_SIZE)

// Changing the filter starts again from the first batch.
watch(activeCategory, () => {
    requestedCount.value = PAGE_SIZE
})

const { data: photos } = await usePhotos(() => ({
    itemsPerPage: requestedCount.value,
    'category.slug': activeCategory.value || undefined,
}))

const { data: categories } = await useCategories()

const photoList = computed(() => photos.value?.member ?? [])
const total = computed(() => photos.value?.totalItems ?? 0)
const availableCategories = computed(() => categories.value?.member ?? [])
const hasMore = computed(() => total.value > photoList.value.length)

/** Index of the photograph open in the lightbox (issue #22). */
const openPhoto = ref<number | null>(null)
</script>

<template>
    <div class="gallery px-5.5 pt-10 pb-20 desktop:px-10 desktop:pt-13 desktop:pb-25">
        <div class="mb-6.5 flex flex-wrap items-end justify-between gap-5">
            <div>
                <p class="eyebrow">Archive complète</p>
                <h1 class="font-display text-[clamp(56px,6.5vw,90px)] tracking-[-1.5px]">Galerie</h1>
            </div>

            <GalleryViewToggle :active="activeMode" />
        </div>

        <AppCategoryFilters :categories="availableCategories" :active="activeCategory" base="/gallery" />

        <p class="gallery__count mt-5.5 mb-4 font-mono text-[11px] uppercase tracking-[2px] text-base-content/60" aria-live="polite">
            {{ total }} {{ total > 1 ? 'photographies' : 'photographie' }}
        </p>

        <!--
            Masonry in CSS columns: the tiles keep their original proportions
            and arrange themselves, with no JavaScript measurement and no
            layout shift while the images load.
        -->
        <div
            :class="activeMode === 'grid'
                ? 'grid grid-cols-2 gap-2 tablet:grid-cols-3 desktop:grid-cols-5'
                : 'columns-1 gap-4 *:mb-4 *:break-inside-avoid tablet:columns-2 desktop:columns-3'"
        >
            <AppPhotoCard
                v-for="(photo, position) in photoList"
                :key="photo['@id']"
                :photo="photo"
                :variant="activeMode"
                :priority="position < 3"
                @open="openPhoto = position"
            />
        </div>

        <AppLightbox v-model:index="openPhoto" :photos="photoList" />

        <div v-if="hasMore" class="mt-10 flex justify-center">
            <button type="button" class="btn btn-primary" @click="requestedCount += PAGE_SIZE">
                Charger plus
            </button>
        </div>
    </div>
</template>
