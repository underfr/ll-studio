<script setup lang="ts">
import type { Category } from '~/types/api'

/**
 * Scrolling band of the photographic categories, fed by the API.
 *
 * The list is rendered twice and the animation translates by exactly half
 * of the width: the loop therefore has no visible seam. The second copy is
 * hidden from screen readers, which would otherwise read the same labels
 * twice.
 *
 * Content that moves on its own for more than five seconds must be
 * stoppable (WCAG 2.2.2, issue #33): the button at the end of the band
 * pauses and resumes the scrolling. When the user asked for reduced motion,
 * nothing scrolls and the button disappears.
 */
defineProps<{
    /** Categories to display, in the order returned by the API. */
    categories: Category[]
}>()

const paused = ref(false)
</script>

<template>
    <div class="marquee relative overflow-hidden border-y border-base-300" role="group" aria-label="Univers photographiques">
        <div
            class="flex w-max animate-marquee gap-12 px-5.5 py-5 motion-reduce:animate-none desktop:px-10"
            :class="{ '[animation-play-state:paused]': paused }"
        >
            <p
                v-for="category in categories"
                :key="category['@id']"
                class="whitespace-nowrap font-display text-[clamp(22px,2.1vw,30px)] italic text-base-content/70"
            >
                {{ category.name }}
            </p>
            <p
                v-for="category in categories"
                :key="`copy-${category['@id']}`"
                class="whitespace-nowrap font-display text-[clamp(22px,2.1vw,30px)] italic text-base-content/70"
                aria-hidden="true"
            >
                {{ category.name }}
            </p>
        </div>

        <button
            type="button"
            class="marquee__pause btn btn-circle btn-sm absolute top-1/2 right-3 -translate-y-1/2 motion-reduce:hidden desktop:right-5"
            :aria-label="paused ? 'Reprendre le défilement des univers' : 'Mettre en pause le défilement des univers'"
            @click="paused = !paused"
        >
            <svg v-if="paused" class="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M8 5.5v13l10.5-6.5z" />
            </svg>
            <svg v-else class="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
            </svg>
        </button>
    </div>
</template>
