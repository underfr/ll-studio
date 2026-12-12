<script setup lang="ts">
/**
 * Header shared by the back office pages: section, title, description and a
 * slot for the page actions (add button, filters...), which the screens of
 * iterations 8 and 9 will fill.
 *
 * Slots: the default slot is the description under the title; `actions`
 * holds the buttons aligned on the right.
 */
defineProps<{
    /** Section name shown above the title, e.g. "Photos". */
    section: string
    /** Main heading of the page, rendered as the page's only h1. */
    title: string
}>()
</script>

<template>
    <header class="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div class="max-w-2xl">
            <p class="font-mono text-xs uppercase tracking-[0.3em] text-secondary">
                {{ section }}
            </p>
            <h1 class="mt-2 font-display text-4xl lg:text-5xl">{{ title }}</h1>
            <p v-if="$slots.default" class="mt-3 text-base-content/70">
                <slot />
            </p>
        </div>

        <div v-if="$slots.actions" class="flex flex-wrap gap-2">
            <slot name="actions" />
        </div>
    </header>
</template>
