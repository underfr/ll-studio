<script setup lang="ts">
import type { Photo } from '~/types/api'

/**
 * Tile of a photograph in the gallery.
 *
 * Two variants, taken from the two mockups:
 * - "masonry" lets the image breathe and only reveals the caption on hover
 * - "grid" forces a square and always shows the caption
 *
 * The tile is a button: it opens the photograph in the lightbox. A <figure>
 * would have been more meaningful, but the content model of <button> does
 * not allow it; the accessible name carries the intent instead.
 */
const props = withDefaults(defineProps<{
    /** Photo to display. */
    photo: Photo
    /** Layout of the tile, matching the gallery display mode. */
    variant?: 'masonry' | 'grid'
    /** The first tiles of a page load eagerly instead of waiting for scroll. */
    priority?: boolean
    /**
     * The masonry of an album goes without captions: the category and the
     * title of the album are already announced by the cover banner.
     */
    withCaption?: boolean
}>(), {
    variant: 'masonry',
    priority: false,
    withCaption: true,
})

defineEmits<{
    /** The visitor asked to enlarge the photo, by click or keyboard. */
    open: []
}>()

const isGrid = computed(() => props.variant === 'grid')

/*
 * In masonry, the mockup only reveals the overlay and the caption on hover.
 * Hiding them is reserved for devices that can hover: on a touch screen the
 * caption would otherwise stay out of reach.
 */
const reveal = computed(() => isGrid.value
    ? ''
    : 'transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-visible:opacity-100')
</script>

<template>
    <!--
        In masonry, the image stays in the flow: it gives the tile its height,
        so each photograph keeps its proportions. In grid, the tile forces a
        square and the image fills it by cropping.
    -->
    <button
        type="button"
        class="tile group relative block w-full cursor-pointer overflow-hidden rounded-box bg-base-200 text-left shadow-sm"
        :class="isGrid ? 'tile--grid aspect-square' : 'tile--masonry'"
        :aria-label="`Agrandir : ${photo.title}`"
        @click="$emit('open')"
    >
        <img
            class="tile__photo block w-full transition-transform duration-600 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-103"
            :class="isGrid ? 'absolute inset-0 h-full object-cover' : 'h-auto'"
            :src="mediaUrl(photo.contentUrl)"
            :alt="photo.alt"
            :loading="priority ? 'eager' : 'lazy'"
            decoding="async"
        >

        <!--
            Overlay already dense at mid-height: in grid, the gold category
            climbs up to there when the title wraps on two lines. It keeps
            4.5:1 there on all twelve demo photos (issue #33).
        -->
        <span
            v-if="withCaption"
            class="tile__overlay pointer-events-none absolute inset-0 bg-linear-to-b from-neutral/0 from-15% via-neutral/80 via-55% to-neutral/90"
            :class="reveal"
        />

        <!-- The caption sits on the image, never below it. -->
        <span
            v-if="withCaption"
            class="tile__caption pointer-events-none absolute flex flex-col"
            :class="[isGrid ? 'inset-x-4.5 bottom-4.5' : 'inset-x-3.5 bottom-3.5', reveal]"
        >
            <span v-if="photo.category" class="tile__category font-mono text-[11px] uppercase tracking-[2px] text-accent">{{ photo.category.name }}</span>
            <span
                class="tile__title font-display font-medium leading-tight text-neutral-content"
                :class="isGrid ? 'text-2xl' : 'text-xl'"
            >{{ photo.title }}</span>
        </span>
    </button>
</template>
