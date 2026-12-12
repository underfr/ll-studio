<script setup lang="ts">
/**
 * Footer shared by the whole public site, on the daisyUI "footer".
 *
 * It is not part of the Figma mockup, which ends on a full-width call to
 * action. It follows its style: tinted background, top rule, labels in
 * spaced Space Mono capitals, gold accent.
 */
const { links, isActive } = usePublicNavigation()

/**
 * Instagram account of the studio. The profile does not exist yet: as long
 * as this constant is null, the block is shown without being clickable,
 * rather than pointing to a dead link. Setting the URL is enough to enable
 * it.
 */
const instagramUrl: string | null = null
const instagramHandle = '@ll.studio'

const year = new Date().getFullYear()
</script>

<template>
    <footer class="site-footer border-t border-base-300 bg-base-200">
        <div class="mx-auto max-w-360 px-5.5 pt-12 pb-9 desktop:px-10">
            <div class="footer items-end gap-7 tablet:footer-horizontal">
                <div class="flex flex-col gap-2.5">
                    <AppLogo size="desktop" />
                    <p class="eyebrow">Photographe · Multimédia</p>
                </div>

                <nav class="flex flex-wrap gap-4 tablet:justify-self-end tablet:gap-6" aria-label="Navigation de pied de page">
                    <NuxtLink
                        v-for="link in links"
                        :key="link.path"
                        :to="link.path"
                        class="site-footer__link link link-hover font-mono text-[11px] uppercase tracking-[2px] text-base-content/70 aria-[current=page]:text-base-content"
                        :aria-current="isActive(link.path) ? 'page' : undefined"
                    >
                        {{ link.label }}
                    </NuxtLink>
                </nav>
            </div>

            <!-- A lighter rule than the top one: it separates without cutting. -->
            <div class="footer mt-8 items-center gap-4 border-t border-base-content/10 pt-5 tablet:footer-horizontal">
                <p class="font-mono text-[11px] tracking-[1px] text-base-content/60">
                    © {{ year }} LL Studio. Tous droits réservés.
                </p>

                <a
                    v-if="instagramUrl"
                    class="site-footer__social link link-hover link-secondary flex items-center gap-2 font-mono text-[11px] tablet:justify-self-end"
                    :href="instagramUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <AppInstagramIcon />
                    <span>{{ instagramHandle }}</span>
                </a>
                <!-- As long as the account does not exist, the block stays readable but inert. -->
                <span
                    v-else
                    class="site-footer__social site-footer__social--inactive flex items-center gap-2 font-mono text-[11px] text-base-content/60 tablet:justify-self-end"
                >
                    <AppInstagramIcon />
                    <span>{{ instagramHandle }}</span>
                </span>
            </div>
        </div>
    </footer>
</template>
