<script setup lang="ts">
/**
 * Last section of the home page, right before the footer: a full-width call
 * to action leading to the contact page.
 */
</script>

<template>
    <section class="call-to-action hero border-t border-base-300 bg-base-200 px-5.5 py-12 desktop:px-10 desktop:py-24">
        <div class="hero-content w-full flex-col gap-6 p-0 text-center">
            <p class="font-display text-[clamp(40px,5.5vw,80px)] font-medium italic leading-none tracking-[-1px]">
                Créons quelque chose d'inoubliable.
            </p>

            <NuxtLink to="/contact" class="btn btn-primary w-full tablet:w-auto">Prendre contact</NuxtLink>
        </div>
    </section>
</template>
