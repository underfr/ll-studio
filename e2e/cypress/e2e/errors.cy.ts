/** Errors and redirection, business rules RG-ERR and RG-SER. */
const asHtml = { Accept: 'text/html' }

describe('Errors', () => {
    it('CT-E2E-12 · an unknown album returns a 404 in the site design, and the button leads back home', () => {
        cy.request({ url: '/albums/missing', headers: asHtml, failOnStatusCode: false }).its('status').should('eq', 404)

        cy.visitHydrated('/albums/missing', { failOnStatusCode: false })
        cy.findByRole('heading', { level: 1, name: 'Cette page n\'existe pas.' }).should('exist')
        cy.findByText('Cette série n\'existe pas.').should('exist')
        cy.findByRole('navigation', { name: 'Navigation principale' }).should('exist')
        cy.findByRole('link', { name: 'Aller au contenu' }).should('exist')

        cy.findByRole('link', { name: 'Retour à l\'accueil' }).click()
        cy.location('pathname').should('eq', '/')
        cy.findByRole('heading', { level: 1, name: 'Cette page n\'existe pas.' }).should('not.exist')
    })

    it('CT-E2E-13 · an unknown address returns a 404 without displaying the requested address again', () => {
        cy.request({ url: '/unknown-address', headers: asHtml, failOnStatusCode: false }).its('status').should('eq', 404)

        cy.visitHydrated('/unknown-address', { failOnStatusCode: false })
        cy.findByText('Cette adresse ne correspond à aucune page du site.').should('exist')
        cy.contains('unknown-address').should('not.exist')
    })

    it('CT-E2E-14 · the former address of an album redirects with a 301 to the new one', () => {
        cy.request({ url: '/gallery/puy-du-fou-2024', headers: asHtml, followRedirect: false }).then((response) => {
            expect(response.status).to.eq(301)
            expect(response.redirectedToUrl).to.match(/\/albums\/puy-du-fou-2024$/)
        })
    })
})
