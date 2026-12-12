<script setup lang="ts">
import type { Photo } from '~/types/api'

/**
 * Full-screen lightbox, on the daisyUI "modal" and the native <dialog>
 * element (issue #68).
 *
 * Opened with showModal(), the dialog goes above everything, makes the rest
 * of the page inert, and daisyUI locks the scroll. The rest is written here
 * (RG-LBX): arrow navigation that loops, preloading of the neighbours,
 * closing on a click outside the photograph, focus kept inside the dialog
 * and given back to where it came from.
 */
const props = defineProps<{
    /** Photos the lightbox can browse, in display order. */
    photos: Photo[]
}>()

/** Index of the displayed photograph, null when the lightbox is closed. */
const index = defineModel<number | null>('index', { required: true })

const dialog = ref<HTMLDialogElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)

/** Element that had the focus before opening, to give it back afterwards. */
let focusOrigin: HTMLElement | null = null

const isOpen = computed(() => index.value !== null)
const photo = computed(() => index.value === null ? null : props.photos[index.value] ?? null)
const hasSeveral = computed(() => props.photos.length > 1)

function close(): void {
    index.value = null
}

/**
 * Closes as soon as the click lands anywhere other than on the photograph,
 * its caption or a control.
 *
 * The test looks at the real target of the click rather than at a
 * background layer: the stage and its margins cover the overlay, so a plain
 * handler on the overlay left a wide dead zone around the image.
 */
function onClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null

    if (target?.closest('.lightbox__photo, .lightbox__caption, button')) {
        return
    }

    close()
}

/**
 * Moves through the photos. Navigation loops: after the last photograph
 * comes the first one.
 *
 * @param step -1 for the previous photo, 1 for the next one
 */
function move(step: number): void {
    if (index.value === null || props.photos.length === 0) {
        return
    }

    index.value = (index.value + step + props.photos.length) % props.photos.length
}

/**
 * Preloads the neighbours so that navigation does not flash an empty frame
 * between two photographs.
 */
function preloadNeighbours(): void {
    if (index.value === null || !import.meta.client) {
        return
    }

    for (const step of [-1, 1]) {
        const neighbour = props.photos[(index.value + step + props.photos.length) % props.photos.length]

        if (neighbour) {
            const image = new Image()
            image.src = mediaUrl(neighbour.contentUrl)
        }
    }
}

/** Escape closes, the arrows browse, Tab stays inside the dialog. */
function onKeydown(event: KeyboardEvent): void {
    if (!isOpen.value) {
        return
    }

    if (event.key === 'Escape') {
        event.preventDefault()
        close()

        return
    }

    if (event.key === 'ArrowLeft') {
        event.preventDefault()
        move(-1)

        return
    }

    if (event.key === 'ArrowRight') {
        event.preventDefault()
        move(1)

        return
    }

    // The focus stays trapped: the native dialog would let Tab leave for the
    // browser interface after the last control.
    trapFocus(event, dialog.value)
}

onMounted(() => document.addEventListener('keydown', onKeydown))

onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))

/*
 * The original focus is recorded as soon as the lightbox opens, before the
 * dialog renders: it is the element that opened it, most often a tile.
 * immediate covers a lightbox mounted already open (issue #71).
 */
watch(isOpen, (open) => {
    if (open && import.meta.client) {
        focusOrigin = document.activeElement as HTMLElement | null
    }
}, { immediate: true })

/*
 * The dialog is opened as a modal as soon as it appears in the document,
 * whether on mount or later: a <dialog> rendered without showModal() would
 * stay invisible (issue #71). Once removed from the document, it is no
 * longer modal and the page is interactive again: the focus can then go
 * back to where it came from.
 */
watch(dialog, (element) => {
    if (element) {
        // showModal does not exist in every test environment.
        if (typeof element.showModal === 'function' && !element.open) {
            element.showModal()
        }
        closeButton.value?.focus()
        preloadNeighbours()

        return
    }

    focusOrigin?.focus()
    focusOrigin = null
}, { flush: 'post' })

watch(index, () => {
    if (isOpen.value) {
        preloadNeighbours()
    }
})
</script>

<template>
    <!--
        The Escape key fires "cancel" on a native dialog: it is routed through
        close(), so that the state and the focus follow.
    -->
    <dialog
        v-if="isOpen && photo"
        ref="dialog"
        class="lightbox modal bg-neutral/95"
        aria-modal="true"
        :aria-label="`Photographie : ${photo.title}`"
        @cancel.prevent="close"
        @click="onClick"
    >
        <div class="flex h-dvh w-screen flex-col">
            <!--
                On this dark background, the hover, focus and active states
                are redefined: the daisyUI ones, designed for a light
                background, put a cream fill under a light icon.
            -->
            <div class="flex items-center justify-between px-5.5 py-4 desktop:px-10">
                <p class="lightbox__counter font-mono text-[11px] tracking-[2px] text-neutral-content/60">
                    {{ (index ?? 0) + 1 }} / {{ photos.length }}
                </p>

                <button
                    ref="closeButton"
                    type="button"
                    class="btn btn-circle btn-ghost text-neutral-content hover:bg-neutral-content/10 focus-visible:bg-neutral-content/10 active:bg-neutral-content/20"
                    aria-label="Fermer la visionneuse"
                    @click="close"
                >
                    <svg class="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path stroke-linecap="round" d="M6 6l12 12M18 6L6 18" />
                    </svg>
                </button>
            </div>

            <!--
                From 900 px, a horizontal margin is reserved for the arrows, so
                that the photograph never slides under them.
            -->
            <figure class="m-0 flex min-h-0 flex-1 flex-col items-center justify-center gap-5 px-5.5 pb-2 desktop:px-26 desktop:pb-6">
                <!--
                    The image box hugs the rendered image instead of stretching
                    over the whole stage: a click right next to the photograph
                    does close the lightbox.
                -->
                <img
                    :key="photo['@id']"
                    class="lightbox__photo h-auto max-h-full min-h-0 w-auto max-w-full rounded-box object-contain"
                    :src="mediaUrl(photo.contentUrl)"
                    :alt="photo.alt"
                    decoding="async"
                >

                <figcaption class="lightbox__caption flex max-w-[720px] flex-col gap-1.5 text-center">
                    <p v-if="photo.category" class="lightbox__category font-mono text-[11px] uppercase tracking-[3px] text-accent">
                        {{ photo.category.name }}
                    </p>
                    <p class="font-display text-[clamp(24px,3vw,34px)] font-medium leading-tight text-neutral-content">
                        {{ photo.title }}
                    </p>
                    <p v-if="photo.description" class="lightbox__description text-sm leading-relaxed text-neutral-content/70">
                        {{ photo.description }}
                    </p>
                </figcaption>
            </figure>

            <!--
                On mobile, the arrows sit under the caption: on the sides, they
                would overlap a photograph that already takes the full width.
                From 900 px, they go back to the sides; "contents" removes the
                group box.
            -->
            <div v-if="hasSeveral" class="flex justify-center gap-4.5 pb-6.5 desktop:contents">
                <button
                    type="button"
                    class="btn btn-circle btn-outline btn-lg border-neutral-content/30 text-neutral-content hover:border-neutral-content hover:bg-neutral-content/10 focus-visible:border-neutral-content focus-visible:bg-neutral-content/10 active:bg-neutral-content/20 desktop:absolute desktop:top-1/2 desktop:left-6 desktop:-translate-y-1/2"
                    aria-label="Photographie précédente"
                    @click="move(-1)"
                >
                    <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M15 6l-6 6 6 6" />
                    </svg>
                </button>
                <button
                    type="button"
                    class="btn btn-circle btn-outline btn-lg border-neutral-content/30 text-neutral-content hover:border-neutral-content hover:bg-neutral-content/10 focus-visible:border-neutral-content focus-visible:bg-neutral-content/10 active:bg-neutral-content/20 desktop:absolute desktop:top-1/2 desktop:right-6 desktop:-translate-y-1/2"
                    aria-label="Photographie suivante"
                    @click="move(1)"
                >
                    <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M9 6l6 6-6 6" />
                    </svg>
                </button>
            </div>
        </div>
    </dialog>
</template>
