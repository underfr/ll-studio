<script setup lang="ts">
/**
 * Album page: cover, description and the album's photographs in masonry,
 * with the lightbox. An unknown slug answers 404.
 */
const route = useRoute()
const slug = computed(() => String(route.params.slug))

/*
 * Two independent requests rather than a chain: the album metadata on one
 * side, its photographs on the other through the albums.slug filter opened
 * in issue #7. They run in parallel, and photo pagination stays usable.
 */
const { album } = await useAlbum(() => slug.value)
const { data: photos } = await usePhotos(() => ({
    'albums.slug': slug.value,
    itemsPerPage: 48,
}))

// An unknown slug must answer 404, not an empty page.
if (!album.value) {
    const detail = "Cette série n'existe pas."

    // `detail` is the sentence shown to the visitor by app/error.vue;
    // `statusMessage` stays the technical wording, for logs and HTTP.
    throw createError({
        statusCode: 404,
        statusMessage: detail,
        data: { detail },
        fatal: true,
    })
}

const photoList = computed(() => photos.value?.member ?? [])

/*
 * The cover falls back on the album's first photograph when none was
 * chosen, as planned in the data model (issue #3).
 */
const cover = computed(() => album.value?.coverPhoto ?? photoList.value[0])

const photoCount = computed(() => album.value?.photoCount ?? photoList.value.length)

/** Index of the photograph open in the lightbox (issue #22). */
const openPhoto = ref<number | null>(null)

useHead(() => ({
    title: album.value?.title ?? 'Série',
    meta: [
        {
            name: 'description',
            content: album.value?.description ?? `Série photographique ${album.value?.title ?? ''}.`,
        },
    ],
}))
</script>

<template>
    <article v-if="album">
        <header class="album-cover hero relative min-h-[380px] items-end justify-items-start overflow-hidden bg-neutral desktop:min-h-[470px]">
            <img
                v-if="cover"
                class="album-cover__photo absolute inset-0 size-full object-cover"
                :src="mediaUrl(cover.contentUrl)"
                :alt="cover.alt"
                fetchpriority="high"
                decoding="async"
            >
            <!-- Dense overlay from the "back to albums" link down: the gold
                 eyebrow keeps 4.5:1 whatever the cover (issue #33). -->
            <div class="absolute inset-0 bg-linear-to-b from-neutral/50 via-neutral/80 via-45% to-neutral/90" />

            <div class="hero-content relative w-full max-w-none flex-col items-start gap-4 px-5.5 pb-9 desktop:px-10 desktop:pb-11">
                <NuxtLink
                    to="/albums"
                    class="link link-hover font-mono text-[11px] uppercase tracking-[2px] text-neutral-content/80 hover:text-neutral-content"
                >
                    ← Retour aux albums
                </NuxtLink>

                <div class="flex flex-col gap-2">
                    <p class="font-mono text-[11px] uppercase tracking-[4px] text-accent">
                        {{ album.category.name }} · {{ photoCount }}
                        {{ photoCount > 1 ? 'photos' : 'photo' }}
                    </p>

                    <h1 class="font-display text-[clamp(44px,7.2vw,104px)] font-semibold leading-[0.95] tracking-[-2px] text-neutral-content">
                        {{ album.title }}
                    </h1>

                    <p v-if="album.description" class="max-w-[560px] text-[clamp(15px,1.1vw,16px)] leading-relaxed text-neutral-content/85">
                        {{ album.description }}
                    </p>
                </div>
            </div>
        </header>

        <div class="px-5.5 pt-10 pb-20 desktop:px-10 desktop:pt-13 desktop:pb-25">
            <!-- Same masonry as the gallery, without captions: the cover has
                 already announced the album's category and title. -->
            <div v-if="photoList.length" class="columns-1 gap-3.5 *:mb-3.5 *:break-inside-avoid tablet:columns-2 desktop:columns-3">
                <AppPhotoCard
                    v-for="(photo, position) in photoList"
                    :key="photo['@id']"
                    :photo="photo"
                    variant="masonry"
                    :with-caption="false"
                    :priority="position < 3"
                    @open="openPhoto = position"
                />
            </div>

            <p v-else class="album__empty alert">
                Cette série ne contient encore aucune photographie publiée.
            </p>

            <AppLightbox v-model:index="openPhoto" :photos="photoList" />
        </div>
    </article>
</template>
