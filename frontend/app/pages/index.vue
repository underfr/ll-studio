<script setup lang="ts">
useHead({ title: 'Accueil' })

/*
 * The three collections the page needs. They load in parallel during
 * server rendering: the HTML sent to the visitor already holds the photos
 * and the albums, with no wait in the browser.
 */
const { data: photos } = await usePhotos(() => ({ itemsPerPage: 2 }))
const { data: albums } = await useAlbums(() => ({ itemsPerPage: 4 }))
const { data: categories } = await useCategories()

/** The latest photo opens the page, the next one illustrates the about block. */
const heroPhoto = computed(() => photos.value?.member[0])
const portraitPhoto = computed(() => photos.value?.member[1])

const featuredAlbums = computed(() => albums.value?.member ?? [])
const categoryList = computed(() => categories.value?.member ?? [])
</script>

<template>
    <div>
        <HomeHero :photo="heroPhoto" />

        <HomeMarquee v-if="categoryList.length" :categories="categoryList" />

        <section v-if="featuredAlbums.length" class="px-5.5 py-14 desktop:px-10 desktop:py-20">
            <div class="mb-8 flex flex-wrap items-end justify-between gap-4 desktop:mb-10">
                <div>
                    <p class="eyebrow mb-1.5">Travail sélectionné</p>
                    <h2 class="font-display text-[clamp(40px,4.5vw,64px)] tracking-[-1px]">Albums en vedette</h2>
                </div>

                <NuxtLink to="/albums" class="link link-hover link-secondary font-mono text-xs uppercase tracking-wider">
                    Tout voir →
                </NuxtLink>
            </div>

            <!--
                auto-fill rather than auto-fit: empty tracks are kept, so two
                albums alone keep the intended card size instead of each
                stretching over half the screen.
            -->
            <div class="grid gap-3.5 desktop:grid-cols-[repeat(auto-fill,minmax(260px,1fr))] desktop:gap-5">
                <AppAlbumCard
                    v-for="(album, position) in featuredAlbums"
                    :key="album['@id']"
                    :album="album"
                    :priority="position === 0"
                />
            </div>
        </section>

        <HomeAbout :photo="portraitPhoto" :category-count="categoryList.length" />

        <HomeCallToAction />
    </div>
</template>
