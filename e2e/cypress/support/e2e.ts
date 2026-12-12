import '@testing-library/cypress/add-commands'
import 'cypress-real-events'

/** JSON-LD collection returned by the API. */
export interface Collection<T = Record<string, unknown>> {
    member: T[]
    totalItems: number
}

declare global {
    // eslint-disable-next-line @typescript-eslint/no-namespace
    namespace Cypress {
        interface Chainable {
            /**
             * Visits a page and waits until Nuxt has hydrated it. Use it
             * instead of cy.visit() before any interaction: a click on the
             * server-rendered HTML, before Vue takes over, can be lost.
             */
            visitHydrated(path: string, options?: Partial<VisitOptions>): Chainable<void>
            /**
             * Queries the API directly, optionally with a token. The specs
             * read the reference data through it instead of hard-coding
             * counts, so they keep passing when the fixtures change.
             */
            api<T = Collection>(path: string, token?: string): Chainable<T>
            /**
             * Access token of the demo administrator account, obtained from
             * the real login route, to read what only an administrator sees
             * (hidden photos).
             */
            adminToken(): Chainable<string>
        }
    }
}

Cypress.Commands.add('visitHydrated', (path: string, options: Partial<Cypress.VisitOptions> = {}) => {
    cy.visit(path, options)

    // Nuxt renders the page on the server, then Vue hydrates it. A click before
    // hydration is over can be lost. Vue is mounted before an async page
    // (Suspense) has finished hydrating: wait for Nuxt itself to report the
    // end of hydration.
    cy.get('#__nuxt').should(($root) => {
        const app = ($root[0] as unknown as { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }).__vue_app__
        expect(app, 'hydrated application').to.exist
        expect(app?.$nuxt?.isHydrating, 'hydration over').to.eq(false)
    })
})

Cypress.Commands.add('api', (path: string, token?: string) => {
    return cy.request({
        url: `${Cypress.expose('apiUrl')}${path}`,
        headers: {
            Accept: 'application/ld+json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
    }).its('body')
})

Cypress.Commands.add('adminToken', () => {
    return cy.env(['adminEmail', 'adminPassword']).then(({ adminEmail, adminPassword }) => {
        return cy.request('POST', `${Cypress.expose('apiUrl')}/api/login`, {
            email: adminEmail,
            password: adminPassword,
        }).its('body.token')
    })
})
