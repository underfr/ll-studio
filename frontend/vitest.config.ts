import { defineVitestConfig } from '@nuxt/test-utils/config'

/*
 * Front-end unit and component tests (test plan, section 4.2).
 *
 * The "nuxt" environment provides auto-imports, the router and the runtime
 * config, as in the application. No network call: the API composables are
 * replaced by test doubles in each test.
 */
export default defineVitestConfig({
    test: {
        environment: 'nuxt',
        environmentOptions: {
            nuxt: { domEnvironment: 'happy-dom' },
        },
        include: ['tests/**/*.test.ts'],
    },
})
