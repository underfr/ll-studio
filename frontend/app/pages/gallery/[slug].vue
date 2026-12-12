<script setup lang="ts">
/**
 * Permanent redirect of the old album URLs.
 *
 * Albums lived under /gallery/{slug} before having their own section. This
 * page keeps the links already shared or indexed working.
 *
 * A generic route rule on /gallery/** would have been shorter, but it also
 * catches /gallery itself and so redirected the photo gallery. A dynamic
 * page only applies to sub-paths.
 */
const route = useRoute()

await navigateTo(`/albums/${route.params.slug}`, { redirectCode: 301 })
</script>

<template>
    <div />
</template>
