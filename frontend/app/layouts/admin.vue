<script setup lang="ts">
/**
 * Back office layout, built on the daisyUI "drawer" (issue #67).
 *
 * From 1024 px, the navigation panel stays open on the side. Below, it opens
 * from the top bar button.
 *
 * daisyUI does the rest in CSS: hidden panel (and therefore out of the
 * keyboard order) while closed, overlay, page scroll locked while open. What
 * it does not do is added here: a real button instead of its <label>, which
 * the keyboard cannot reach, focus moved into the panel on open and kept
 * there, Escape to close with the focus given back to the button, and the
 * rest of the page made inert while the panel covers the screen.
 */
const { links, isActive } = useAdminNavigation()
const { account, logout } = useSession()
const unread = useUnreadMessages()
const route = useRoute()

const menuOpen = ref(false)
const loggingOut = ref(false)
const menuButton = ref<HTMLButtonElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)
const panel = ref<HTMLElement | null>(null)

useHead({
    titleTemplate: title => (title ? `${title} · Administration LL Studio` : 'Administration LL Studio'),
    // robots.txt already excludes /admin, but it is only a request: a page
    // found through an external link could still be indexed without this
    // tag.
    meta: [{ name: 'robots', content: 'noindex, nofollow' }],
})

/**
 * Closes the panel.
 *
 * @param giveFocusBack true to move the focus back to the menu button,
 *                      false when a navigation is about to move it anyway
 */
async function closeMenu(giveFocusBack = true): Promise<void> {
    if (!menuOpen.value) {
        return
    }

    menuOpen.value = false

    if (giveFocusBack) {
        // The button lives in the content, inert until the next render.
        await nextTick()
        menuButton.value?.focus()
    }
}

watch(menuOpen, async (open) => {
    if (open) {
        await nextTick()
        focusWhenVisible(closeButton.value)
    }
})

// Navigating closes the panel, including with the browser back and forward
// buttons. A click on the section already displayed does not change the
// route: the panel links therefore close it themselves too.
watch(() => route.fullPath, () => closeMenu(false))

/** Escape closes the open panel; Tab stays inside it. */
function onKeydown(event: KeyboardEvent): void {
    if (!menuOpen.value) {
        return
    }

    if (event.key === 'Escape') {
        event.preventDefault()
        closeMenu()

        return
    }

    trapFocus(event, panel.value)
}

/*
 * If the window gets wider while the panel is open, the panel becomes a
 * fixed column: it is closed, otherwise the content would stay inert behind
 * a panel that no longer covers it.
 */
let wideScreen: MediaQueryList | null = null
const onWidthChange = (query: MediaQueryListEvent) => {
    if (query.matches) {
        closeMenu(false)
    }
}

onMounted(() => {
    unread.refresh()
    document.addEventListener('keydown', onKeydown)
    wideScreen = window.matchMedia('(min-width: 1024px)')
    wideScreen.addEventListener('change', onWidthChange)
})

onBeforeUnmount(() => {
    document.removeEventListener('keydown', onKeydown)
    wideScreen?.removeEventListener('change', onWidthChange)
})

/** Closes the session, then goes back to the login page. */
async function signOut(): Promise<void> {
    loggingOut.value = true
    await logout()
    await navigateTo('/admin/login')
}
</script>

<template>
    <div class="admin drawer min-h-screen lg:drawer-open">
        <!--
            Checkbox driving the daisyUI drawer. It is kept out of the keyboard
            order and of assistive technologies: the top bar button stands in
            for it.
        -->
        <input
            id="admin-menu-toggle"
            v-model="menuOpen"
            type="checkbox"
            class="drawer-toggle"
            tabindex="-1"
            aria-hidden="true"
        >

        <div class="drawer-content flex min-w-0 flex-col" :inert="menuOpen || undefined">
            <a class="skip-link" href="#main-content">Aller au contenu</a>

            <header class="navbar border-b border-base-300 bg-base-200 px-4 lg:hidden">
                <div class="flex-1">
                    <AppLogo to="/admin" size="mobile" label="LL Studio, tableau de bord de l'administration" />
                </div>

                <button
                    ref="menuButton"
                    type="button"
                    class="btn btn-square btn-ghost"
                    aria-controls="admin-panel"
                    :aria-expanded="menuOpen"
                    aria-label="Ouvrir le menu"
                    @click="menuOpen = true"
                >
                    <svg class="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path stroke-linecap="round" d="M4 7h16M4 12h16M4 17h16" />
                    </svg>
                </button>
            </header>

            <main id="main-content" class="content flex-1 px-4 py-8 focus:outline-none lg:px-10 lg:py-12" tabindex="-1">
                <slot />
            </main>
        </div>

        <div class="drawer-side z-40">
            <label for="admin-menu-toggle" class="drawer-overlay" aria-hidden="true" />

            <aside
                id="admin-panel"
                ref="panel"
                class="sidebar flex min-h-full w-72 flex-col gap-8 border-r border-base-300 bg-base-200 p-5"
                aria-label="Menu de l'administration"
            >
                <div class="flex items-start justify-between gap-4">
                    <div class="flex flex-col gap-2">
                        <AppLogo to="/admin" label="LL Studio, tableau de bord de l'administration" @click="closeMenu(false)" />
                        <p class="font-mono text-xs uppercase tracking-[0.3em] text-base-content/70">
                            Administration
                        </p>
                    </div>

                    <button
                        ref="closeButton"
                        type="button"
                        class="btn btn-square btn-ghost btn-sm lg:hidden"
                        aria-label="Fermer le menu"
                        @click="closeMenu()"
                    >
                        <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                            <path stroke-linecap="round" d="M6 6l12 12M18 6L6 18" />
                        </svg>
                    </button>
                </div>

                <nav class="nav" aria-label="Navigation de l'administration">
                    <ul class="menu w-full gap-1 p-0">
                        <li v-for="link in links" :key="link.path">
                            <NuxtLink
                                :to="link.path"
                                class="nav__link"
                                :class="{ 'menu-active': isActive(link.path) }"
                                :aria-current="isActive(link.path) ? 'page' : undefined"
                                @click="closeMenu(false)"
                            >
                                {{ link.label }}
                                <!-- Read with the link: "Messages, 2 non lus". -->
                                <span
                                    v-if="link.path === '/admin/messages' && unread.count.value"
                                    class="nav__badge badge badge-sm badge-primary ml-auto"
                                >
                                    {{ unread.count.value }}<span class="sr-only"> non lus</span>
                                </span>
                            </NuxtLink>
                        </li>
                    </ul>
                </nav>

                <div class="sidebar__footer mt-auto flex flex-col items-start gap-2 border-t border-base-300 pt-5">
                    <p v-if="account" class="sidebar__account text-sm font-medium">
                        {{ account.fullName }}
                    </p>

                    <button
                        type="button"
                        class="sidebar__logout btn btn-ghost btn-sm -ml-3"
                        :disabled="loggingOut"
                        @click="signOut"
                    >
                        Se déconnecter
                    </button>

                    <NuxtLink to="/" class="sidebar__site link link-hover link-secondary text-sm">
                        Voir le site
                    </NuxtLink>
                </div>
            </aside>
        </div>
    </div>
</template>
