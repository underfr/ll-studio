<script setup lang="ts">
import type { Photo } from '~/types/api'

/**
 * About section. The figures are daisyUI "stats". The "Univers" counter
 * comes from the API categories rather than being hard-coded: it stays
 * right when the photographer adds one.
 */
const props = defineProps<{
    /** Portrait shown next to the text; the block stays empty without it. */
    photo?: Photo
    /** Number of categories, shown as the "Univers" figure. */
    categoryCount: number
}>()

const stats = computed(() => [
    { label: 'Séances', value: '120+' },
    { label: 'Univers', value: String(props.categoryCount) },
    { label: 'Ans', value: '8' },
])
</script>

<template>
    <section class="about grid border-t border-base-300 desktop:grid-cols-2">
        <div class="order-2 flex min-h-[420px] flex-col justify-center gap-9 px-5.5 py-14 desktop:order-1 desktop:px-10 desktop:py-20">
            <div class="flex flex-col gap-4.5">
                <p class="eyebrow">À propos</p>

                <h2 class="max-w-[16ch] font-display text-[clamp(34px,3.6vw,52px)] leading-[1.05] tracking-[-1px]">
                    Chaque cadrage est une décision, jamais un hasard.
                </h2>

                <p class="max-w-[440px] text-[clamp(15px,1.1vw,16px)] leading-relaxed text-base-content/70">
                    Basé entre la ville et la nuit, je travaille l'obscurité comme une
                    matière, des aurores boréales aux fosses de concert, de la Voie lactée
                    aux carrosseries chromées. Mon obsession : la texture de la lumière.
                </p>
            </div>

            <dl class="about__stats stats stats-horizontal w-fit bg-base-100 shadow-sm">
                <div v-for="stat in stats" :key="stat.label" class="stat px-5 py-3">
                    <dt class="stat-title font-mono text-[11px] uppercase tracking-[2px]">{{ stat.label }}</dt>
                    <dd class="stat-value font-display font-medium text-secondary">{{ stat.value }}</dd>
                </div>
            </dl>
        </div>

        <div class="about__visual order-1 min-h-[260px] desktop:order-2 desktop:min-h-[420px] desktop:border-l desktop:border-base-300">
            <img
                v-if="photo"
                class="size-full object-cover"
                :src="mediaUrl(photo.contentUrl)"
                :alt="photo.alt"
                loading="lazy"
                decoding="async"
            >
        </div>
    </section>
</template>
