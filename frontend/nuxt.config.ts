// https://nuxt.com/docs/api/configuration/nuxt-config
import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
    // Writes the ESLint configuration of the project into .nuxt, from its
    // auto-imports and folders (see eslint.config.mjs).
    modules: ['@nuxt/eslint'],
    devtools: { enabled: true },

    app: {
        head: {
            htmlAttrs: { lang: 'fr' },
            titleTemplate: '%s · LL Studio',
            meta: [
                { charset: 'utf-8' },
                { name: 'viewport', content: 'width=device-width, initial-scale=1' },
            ],
            link: [
                // Mockup fonts: Cormorant Garamond for headings, Space Mono
                // for the interface, Archivo for body text. Self-hosting will
                // be handled with the performance audit (issue #35).
                { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
                { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
                {
                    rel: 'stylesheet',
                    href: 'https://fonts.googleapis.com/css2'
                        + '?family=Archivo:wght@400;500'
                        + '&family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500'
                        + '&family=Space+Mono:wght@400;700'
                        + '&display=swap',
                },
            ],
        },
    },

    css: ['~/assets/css/tokens.css'],

    runtimeConfig: {
        /*
         * API origin as seen from the Nuxt server. Under Docker, it reaches
         * the nginx container through the internal network, without going
         * back through the port published on the host. Set by
         * NUXT_API_BASE_SERVER.
         */
        apiBaseServer: '',

        public: {
            /*
             * API origin as seen from the visitor's browser. This is the one
             * that must appear in the served HTML.
             * Set by NUXT_PUBLIC_API_BASE.
             */
            apiBase: 'http://localhost:8000',
        },
    },

    routeRules: {
        /*
         * The back office is rendered in the browser only (issue #25). It
         * needs no indexing, and the Nuxt server never has to handle a
         * token: the access token lives in the tab's memory, the refresh
         * token in an HttpOnly cookie that only the API reads.
         *
         * The X-Robots-Tag header doubles the robots meta tag of the layout,
         * which crawlers would not see without running JavaScript.
         */
        '/admin': { ssr: false, headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
        '/admin/**': { ssr: false, headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    },

    compatibilityDate: '2025-07-15',

    vite: {
        // Tailwind CSS 4 and daisyUI (issue #67). The @nuxtjs/tailwindcss
        // module still targets Tailwind 3: the official Vite plugin is used.
        plugins: [tailwindcss()],
    },

    eslint: {
        config: {
            // Formatting rules, set to the style of the code (see eslint.config.mjs).
            stylistic: { indent: 4, quotes: 'single', semi: false },
        },
    },
})
