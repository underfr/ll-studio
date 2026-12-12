import { execSync } from 'node:child_process'
import { defineConfig } from 'cypress'

/*
 * End-to-end tests (test plan, section 4.3).
 *
 * They run on the host machine and not in a container: the front-end image is
 * Alpine based, where Cypress does not run, and a containerised browser would
 * not reach the API on localhost:8000. The Docker stack must be started.
 */
export default defineConfig({
    e2e: {
        baseUrl: 'http://localhost:3000',
        specPattern: 'cypress/e2e/**/*.cy.ts',
        supportFile: 'cypress/support/e2e.ts',
        viewportWidth: 1280,
        viewportHeight: 800,
        // The development server compiles a page on its first visit.
        defaultCommandTimeout: 10_000,
        pageLoadTimeout: 60_000,
        video: false,
        // Public configuration, read by Cypress.expose().
        expose: {
            apiUrl: 'http://localhost:8000',
        },
        // Sensitive values, read by cy.env(): demo account created by the
        // fixtures. Can be overridden by CYPRESS_ADMIN_EMAIL and
        // CYPRESS_ADMIN_PASSWORD.
        env: {
            adminEmail: 'admin@ll-studio.test',
            adminPassword: 'Demo-LLStudio-2026!',
        },
        setupNodeEvents(on) {
            /*
             * Reference data set reloaded once before the campaign (decision
             * D2 of the plan): this wipes the development database, which
             * must therefore only hold the fixtures. The journeys change no
             * data, a single reload is enough.
             *
             * The login rate limiter counters are reset too (RG-AUTH-06):
             * several campaigns in a row would otherwise exceed the attempt
             * threshold per address, and the journeys that log in would fail
             * with a 429 depending on what ran before.
             */
            on('before:run', () => {
                const console = 'docker compose -f ../docker/docker-compose.yml exec -T php php bin/console'

                execSync(`${console} doctrine:fixtures:load --no-interaction`, { stdio: 'inherit' })
                execSync(`${console} cache:pool:clear cache.rate_limiter`, { stdio: 'inherit' })
            })
        },
    },
})
