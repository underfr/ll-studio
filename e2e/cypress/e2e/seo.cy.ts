/** Search engine indexing, business rules RG-IDX. */
describe('SEO', () => {
    it('CT-E2E-15 · robots.txt excludes the admin, every page carries the site suffix and the French language', () => {
        cy.request('/robots.txt').its('body').should('contain', 'Disallow: /admin')

        for (const page of ['/', '/gallery', '/albums']) {
            cy.visitHydrated(page)
            cy.title().should('match', / · LL Studio$/)
            cy.get('html').should('have.attr', 'lang', 'fr')
        }
    })
})
