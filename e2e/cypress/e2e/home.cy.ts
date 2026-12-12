import type { Collection } from '../support/e2e'

/** Home page, business rules RG-ACC. */
describe('Home', () => {
    it('CT-E2E-01 · opens on the most recent photo, shows the albums and leads to the right pages', () => {
        cy.api<Collection<{ alt: string, contentUrl: string }>>('/api/photos?itemsPerPage=1').then(({ member: [latest] }) => {
            cy.visitHydrated('/')
            cy.findAllByRole('img', { name: latest!.alt }).first()
                .should('have.attr', 'src').and('match', new RegExp(`${latest!.contentUrl}$`))
        })

        cy.api('/api/albums').then(({ totalItems }) => {
            cy.findByRole('heading', { name: 'Albums en vedette' }).closest('section')
                .find('a[href^="/albums/"]').should('have.length', Math.min(totalItems, 4))
        })

        const destinations: Array<[string, string]> = [
            ['Tout voir →', '/albums'],
            ['Voir la galerie', '/gallery'],
            ['Me réserver', '/contact'],
            ['Prendre contact', '/contact'],
        ]

        for (const [label, path] of destinations) {
            cy.visitHydrated('/')
            cy.findByRole('link', { name: label }).click()
            cy.location('pathname').should('eq', path)
        }
    })
})
