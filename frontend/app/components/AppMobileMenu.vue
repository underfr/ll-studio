<script setup lang="ts">
/**
 * Mobile menu of the public site, on the daisyUI "drawer".
 *
 * The panel is teleported into <body>: the header that opens it applies a
 * backdrop blur, which would trap the fixed panel inside its box. Outside
 * #__nuxt, it can also make the whole site inert without being inert itself.
 *
 * daisyUI provides the panel, the overlay, the transition and the scroll
 * lock. The rest is added here (RG-NAV-03): focus on the close button as
 * soon as the panel is visible, kept inside the panel, Escape to close,
 * focus given back to the button that opened it, page inert while open.
 */

/** Open state, bound with v-model:open by the header burger button. */
const open = defineModel<boolean>('open', { required: true })

const { links, isActive } = usePublicNavigation()

const panel = ref<HTMLElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)

/** Element that had the focus before opening, to give it back afterwards. */
let focusOrigin: HTMLElement | null = null

function close(): void {
    open.value = false
}

/** Escape closes the open menu; Tab stays inside it. */
function onKeydown(event: KeyboardEvent): void {
    if (!open.value) {
        return
    }

    if (event.key === 'Escape') {
        event.preventDefault()
        close()

        return
    }

    trapFocus(event, panel.value)
}

/** The whole site lives in #__nuxt; the teleported panel is not part of it. */
function setPageInert(inert: boolean): void {
    document.getElementById('__nuxt')?.toggleAttribute('inert', inert)
}

// Above 900 px, the desktop header takes over: the menu closes.
let wideScreen: MediaQueryList | null = null
const onWidthChange = (query: MediaQueryListEvent) => {
    if (query.matches) {
        close()
    }
}

onMounted(() => {
    document.addEventListener('keydown', onKeydown)
    wideScreen = window.matchMedia('(min-width: 900px)')
    wideScreen.addEventListener('change', onWidthChange)
})

onBeforeUnmount(() => {
    document.removeEventListener('keydown', onKeydown)
    wideScreen?.removeEventListener('change', onWidthChange)
    // Safety net: the page must never stay inert.
    setPageInert(false)
})

watch(open, async (isOpen) => {
    setPageInert(isOpen)

    if (isOpen) {
        focusOrigin = document.activeElement as HTMLElement | null
        await nextTick()
        focusWhenVisible(closeButton.value)
    }
    else {
        // The page only becomes active again on the next render.
        await nextTick()
        focusOrigin?.focus()
        focusOrigin = null
    }
})
</script>

<template>
    <!-- Nothing to render on the server: the menu, closed on load, only
         works with JavaScript. -->
    <ClientOnly>
        <Teleport to="body">
            <div class="mobile-menu drawer drawer-end">
                <!--
                    Checkbox driving the daisyUI drawer, kept out of the
                    keyboard order: the burger button stands in for it.
                -->
                <input
                    id="mobile-menu-toggle"
                    v-model="open"
                    type="checkbox"
                    class="drawer-toggle"
                    tabindex="-1"
                    aria-hidden="true"
                >

                <div class="drawer-side z-50">
                    <!-- Clickable overlay: tapping beside the panel to close it is the expected gesture. -->
                    <label
                        for="mobile-menu-toggle"
                        class="mobile-menu__overlay drawer-overlay"
                        aria-hidden="true"
                        @click.prevent="close"
                    />

                    <div
                        id="mobile-menu"
                        ref="panel"
                        class="mobile-menu__panel flex min-h-full w-72 max-w-[85vw] flex-col items-end gap-6 bg-base-200 p-6"
                        role="dialog"
                        aria-modal="true"
                        aria-label="Menu de navigation"
                    >
                        <button
                            ref="closeButton"
                            type="button"
                            class="mobile-menu__close btn btn-square btn-ghost"
                            aria-label="Fermer le menu"
                            @click="close"
                        >
                            <svg class="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                                <path stroke-linecap="round" d="M6 6l12 12M18 6L6 18" />
                            </svg>
                        </button>

                        <nav class="w-full" aria-label="Navigation principale">
                            <ul class="menu menu-lg w-full gap-1 p-0">
                                <li v-for="link in links" :key="link.path">
                                    <NuxtLink
                                        :to="link.path"
                                        class="mobile-menu__link font-display text-3xl"
                                        :class="{ 'menu-active': isActive(link.path) }"
                                        :aria-current="isActive(link.path) ? 'page' : undefined"
                                        @click="close"
                                    >
                                        {{ link.label }}
                                    </NuxtLink>
                                </li>
                            </ul>
                        </nav>

                        <NuxtLink
                            to="/admin"
                            class="mobile-menu__admin btn btn-primary btn-block mt-auto font-mono uppercase tracking-wider"
                            @click="close"
                        >
                            Admin
                        </NuxtLink>
                    </div>
                </div>
            </div>
        </Teleport>
    </ClientOnly>
</template>
