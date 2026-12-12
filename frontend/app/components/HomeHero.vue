<script setup lang="ts">
import type { Photo } from '~/types/api'

/**
 * Opening banner, on the daisyUI "hero". The background photograph is the
 * most recent published one: the home page renews itself with every
 * addition, with no manual step.
 */
defineProps<{
    /** Background photo; the dark background shows alone without it. */
    photo?: Photo
}>()
</script>

<template>
    <section class="hero-banner hero relative min-h-[660px] items-end justify-items-start overflow-hidden bg-neutral desktop:min-h-[820px]">
        <img
            v-if="photo"
            class="hero-banner__photo absolute inset-0 size-full object-cover"
            :src="mediaUrl(photo.contentUrl)"
            :alt="photo.alt"
            fetchpriority="high"
            decoding="async"
        >

        <!--
            The photograph comes from the API and can be very bright. The
            overlay is therefore already dense where the text starts, at a
            third of the height: the gold eyebrow, the most fragile element,
            keeps 4.5:1 there on all twelve demo photos, on mobile as on
            desktop (issue #33). The mockups left the photo bare at that spot.
        -->
        <div
            class="hero-banner__overlay absolute inset-0 bg-linear-to-b from-neutral/30 via-neutral/80 via-35% to-neutral/90 desktop:from-neutral/50 desktop:via-neutral/75 desktop:to-neutral/85"
        />

        <div class="hero-banner__copy hero-content relative w-full max-w-none flex-col items-start justify-end px-5.5 pb-10 desktop:px-10 desktop:pb-14">
            <p class="font-mono text-[clamp(11px,1vw,12px)] uppercase tracking-[clamp(3px,0.4vw,5px)] text-accent">
                Photographe · Multimédia
            </p>

            <h1 class="max-w-[14ch] font-display text-[clamp(52px,8vw,115px)] font-semibold leading-[0.93] tracking-[-2px] text-neutral-content">
                La lumière raconte ce que les mots taisent.
            </h1>

            <p class="max-w-[520px] text-[clamp(15px,1.2vw,17px)] leading-relaxed text-neutral-content/90">
                Nature, spectacle, espace, automobile, événements : je capture l'instant
                où la scène bascule dans le sublime.
            </p>

            <!-- On mobile, the mockup stacks the buttons at full width. -->
            <div class="mt-1.5 flex w-full flex-col gap-3.5 tablet:w-auto tablet:flex-row">
                <!-- On the photo, the focus ring turns cream: the deep gold
                     of the buttons would not stand out there. -->
                <NuxtLink to="/gallery" class="btn btn-primary focus-visible:outline-neutral-content">Voir la galerie</NuxtLink>
                <NuxtLink
                    to="/contact"
                    class="btn btn-outline border-neutral-content/50 text-neutral-content hover:border-neutral-content hover:bg-neutral-content/10 focus-visible:border-neutral-content focus-visible:bg-neutral-content/10 focus-visible:outline-neutral-content active:bg-neutral-content/20"
                >
                    Me réserver
                </NuxtLink>
            </div>
        </div>
    </section>
</template>
