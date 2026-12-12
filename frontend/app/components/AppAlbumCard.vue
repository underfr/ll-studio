<script setup lang="ts">
import type { Album } from '~/types/api'

/**
 * Card of an album, on the daisyUI "card": the cover photo as background, a
 * gradient overlay, the category as a badge and the title at the bottom.
 * Used by the home page and the albums page.
 */
defineProps<{
    /** Album to display; its cover may be missing. */
    album: Album
    /** The first cards of a page load eagerly instead of waiting for scroll. */
    priority?: boolean
}>()
</script>

<template>
    <!-- The mobile mockup lays cards out in 3/2, the desktop one in 4/5. -->
    <NuxtLink
        :to="`/albums/${album.slug}`"
        class="album-card card group relative aspect-3/2 justify-end overflow-hidden bg-base-200 shadow-sm desktop:aspect-4/5"
    >
        <img
            v-if="album.coverPhoto"
            class="album-card__photo absolute inset-0 size-full object-cover transition-transform duration-600 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-104 group-focus-visible:scale-104"
            :src="mediaUrl(album.coverPhoto.contentUrl)"
            :alt="album.coverPhoto.alt"
            :loading="priority ? 'eager' : 'lazy'"
            decoding="async"
        >
        <span class="absolute inset-0 bg-linear-to-b from-neutral/0 from-45% to-neutral/90" />

        <span class="card-body relative flex-none gap-2 p-4 desktop:p-5.5">
            <span class="badge badge-primary badge-sm font-mono uppercase tracking-wider">
                {{ album.category.name }} · {{ album.photoCount }}
                {{ album.photoCount > 1 ? 'photos' : 'photo' }}
            </span>
            <span class="card-title font-display text-[28px] font-medium leading-tight text-neutral-content desktop:text-3xl">
                {{ album.title }}
            </span>
        </span>
    </NuxtLink>
</template>
