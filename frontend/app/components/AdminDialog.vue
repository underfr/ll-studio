<script setup lang="ts">
/**
 * Back office modal window: category form, deletion confirmations
 * (issue #28).
 *
 * Same mechanics as AppLightbox, on the daisyUI "modal" and the native
 * <dialog>: showModal() makes the rest of the page inert and moves the focus
 * to the first field or button, Escape closes, Tab stays inside, and the
 * focus goes back to the element that opened the dialog.
 *
 * When that element no longer exists (the row of a deleted item), the page
 * moves the focus itself.
 *
 * Slots: the default slot is the body, under the title.
 */
defineProps<{
    /** Heading of the dialog, also its accessible name. */
    title: string
}>()

/** Whether the dialog is displayed. */
const open = defineModel<boolean>('open', { required: true })

const dialog = ref<HTMLDialogElement | null>(null)
const titleId = `${useId()}-title`

/** Element that had the focus before opening, to give it back afterwards. */
let focusOrigin: HTMLElement | null = null

// Recorded before the dialog renders: it is the button that opened it.
watch(open, (value) => {
    if (value) {
        focusOrigin = document.activeElement as HTMLElement | null
    }
}, { immediate: true })

watch(dialog, (element) => {
    if (element) {
        if (typeof element.showModal === 'function' && !element.open) {
            element.showModal()
        }

        return
    }

    if (focusOrigin?.isConnected) {
        focusOrigin.focus()
    }
    focusOrigin = null
}, { flush: 'post' })
</script>

<template>
    <!-- Escape fires "cancel": it goes through the model so the page state follows. -->
    <dialog
        v-if="open"
        ref="dialog"
        class="modal"
        :aria-labelledby="titleId"
        @cancel.prevent="open = false"
        @keydown="trapFocus($event, dialog)"
    >
        <div class="modal-box flex flex-col gap-5">
            <h2 :id="titleId" class="font-display text-3xl">{{ title }}</h2>
            <slot />
        </div>
    </dialog>
</template>
