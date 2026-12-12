<script setup lang="ts">
/**
 * Public header, on the daisyUI "navbar".
 *
 * The desktop and mobile variants coexist in the DOM and are swapped in CSS
 * at 900 px rather than by width detection in JavaScript: server rendering
 * is thus identical to client rendering, with no flicker.
 */
const { links, isActive } = usePublicNavigation()

const menuOpen = ref(false)
const route = useRoute()

// Navigating closes the panel, including with the back and forward buttons.
watch(() => route.fullPath, () => {
    menuOpen.value = false
})
</script>

<template>
    <header class="site-header sticky top-0 z-20 border-b border-base-300 bg-base-100/85 backdrop-blur-md">
        <!-- Desktop variant -->
        <div class="navbar mx-auto hidden max-w-360 px-10 py-3 desktop:flex">
            <div class="flex-1">
                <AppLogo size="desktop" />
            </div>

            <nav class="nav flex items-center gap-2" aria-label="Navigation principale">
                <ul class="menu menu-horizontal gap-1 p-0">
                    <li v-for="link in links" :key="link.path">
                        <NuxtLink
                            :to="link.path"
                            class="nav__link font-mono text-[11px] uppercase tracking-[2px]"
                            :class="{ 'menu-active': isActive(link.path) }"
                            :aria-current="isActive(link.path) ? 'page' : undefined"
                        >
                            {{ link.label }}
                        </NuxtLink>
                    </li>
                </ul>

                <span class="mx-1 h-6 w-px bg-base-content/20" aria-hidden="true" />

                <!--
                    The language switcher appears on every mockup but no issue
                    covers internationalization: it is rendered inert and
                    announced as unavailable (issue #50).
                -->
                <button type="button" class="btn btn-outline btn-secondary btn-sm font-mono" disabled title="Version anglaise à venir">
                    EN
                </button>

                <NuxtLink to="/admin" class="nav__admin btn btn-primary btn-sm font-mono uppercase tracking-wider">
                    Admin
                </NuxtLink>
            </nav>
        </div>

        <!-- Mobile variant -->
        <div class="navbar min-h-0 px-4 py-2 desktop:hidden">
            <div class="flex-1">
                <AppLogo size="mobile" />
            </div>

            <div class="flex items-center gap-2">
                <button type="button" class="btn btn-outline btn-secondary btn-xs font-mono" disabled title="Version anglaise à venir">
                    EN
                </button>

                <button
                    type="button"
                    class="burger btn btn-square btn-ghost"
                    :aria-expanded="menuOpen"
                    aria-controls="mobile-menu"
                    aria-label="Ouvrir le menu"
                    @click="menuOpen = true"
                >
                    <svg class="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path stroke-linecap="round" d="M4 7h16M4 12h16M4 17h16" />
                    </svg>
                </button>
            </div>
        </div>

        <AppMobileMenu v-model:open="menuOpen" />
    </header>
</template>
