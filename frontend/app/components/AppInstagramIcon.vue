<script setup lang="ts">
/**
 * Instagram mark, drawn as an outline to match the graphic style of the
 * site: thin strokes, no fill. It inherits the color of the surrounding text
 * through currentColor.
 *
 * The icon is purely decorative: the label next to it already carries the
 * information, so it is hidden from screen readers.
 */
withDefaults(defineProps<{
    /** Width and height, in pixels. */
    size?: number
}>(), { size: 18 })
</script>

<template>
    <svg
        :width="size"
        :height="size"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
        focusable="false"
    >
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
    </svg>
</template>
