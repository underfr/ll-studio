<script setup lang="ts">
/**
 * "LL Studio" logo: initials in Cormorant, word in gold Space Mono.
 *
 * Two sizes, 26 px on desktop and 22 px on mobile, chosen by the prop rather
 * than by an internal media query, so that the bar hosting it stays in
 * charge of its own layout.
 *
 * It leads back to the public home page by default. The back office points
 * it to its dashboard, with an accessible name that says so.
 */
withDefaults(defineProps<{
    /** Size variant, chosen by the bar that hosts the logo. */
    size?: 'desktop' | 'mobile'
    /** Link target. */
    to?: string
    /** Accessible name of the link, in French like the rest of the UI. */
    label?: string
}>(), {
    size: 'desktop',
    to: '/',
    label: 'LL Studio, retour à l\'accueil',
})
</script>

<template>
    <NuxtLink
        :to="to"
        class="logo flex items-baseline whitespace-nowrap"
        :class="size === 'desktop' ? 'gap-2.5' : 'gap-2'"
        :aria-label="label"
    >
        <span
            class="font-display font-semibold leading-none tracking-[-0.5px] text-base-content"
            :class="size === 'desktop' ? 'text-[26px]' : 'text-[22px]'"
        >LL</span>
        <span
            class="font-mono uppercase leading-none text-secondary"
            :class="size === 'desktop' ? 'text-[10px] tracking-[3px]' : 'text-[8px] tracking-[2px]'"
        >Studio</span>
    </NuxtLink>
</template>
