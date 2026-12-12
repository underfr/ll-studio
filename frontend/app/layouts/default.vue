<script setup lang="ts">
/**
 * Public site layout: sticky header, page content, footer.
 */
</script>

<template>
    <div class="page flex min-h-screen flex-col">
        <a class="skip-link" href="#main-content">Aller au contenu</a>

        <AppHeader />

        <!-- The content receives the focus from the skip link, without a ring:
             the user has just clicked, they already know where they are. -->
        <main id="main-content" class="flex-1 focus:outline-none" tabindex="-1">
            <slot />
        </main>

        <AppFooter />
    </div>
</template>
