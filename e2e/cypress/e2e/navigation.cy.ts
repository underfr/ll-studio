/** Public navigation, business rules RG-NAV. */
describe('Navigation', () => {
    it('CT-E2E-02 · each section of the header leads to its page and becomes active there', () => {
        const sections: Array<[string, string]> = [
            ['Galerie', '/gallery'],
            ['Albums', '/albums'],
            ['Contact', '/contact'],
            ['Accueil', '/'],
        ]

        cy.visitHydrated('/')

        for (const [section, path] of sections) {
            cy.findByRole('navigation', { name: 'Navigation principale' }).within(() => {
                cy.findByRole('link', { name: section }).click()
            })
            cy.location('pathname').should('eq', path)
            cy.findByRole('navigation', { name: 'Navigation principale' }).within(() => {
                cy.findByRole('link', { name: section }).should('have.attr', 'aria-current', 'page')
            })
        }
    })

    it('CT-E2E-03 · on mobile, the menu leads to a section and closes with the keyboard, giving the focus back', () => {
        cy.viewport(375, 812)
        cy.visitHydrated('/')

        cy.findByRole('button', { name: 'Ouvrir le menu' }).click()
        cy.findByRole('dialog', { name: 'Menu de navigation' }).within(() => {
            cy.findByRole('link', { name: 'Albums' }).click()
        })
        cy.location('pathname').should('eq', '/albums')
        cy.findByRole('dialog', { name: 'Menu de navigation' }).should('not.exist')

        cy.findByRole('button', { name: 'Ouvrir le menu' }).click()
        cy.findByRole('dialog', { name: 'Menu de navigation' }).should('exist')
        // The page does not scroll while the menu is open: since #68, the
        // daisyUI stylesheet does it, hence a check here.
        cy.get('html').should('have.css', 'overflow', 'hidden')
        cy.realPress('Escape')
        cy.findByRole('dialog', { name: 'Menu de navigation' }).should('not.exist')
        cy.focused().should('have.attr', 'aria-label', 'Ouvrir le menu')
        cy.get('html').should('not.have.css', 'overflow', 'hidden')
    })

    it('CT-E2E-04 · the first keyboard stop is the skip link, which leads to the content', () => {
        cy.visitHydrated('/')
        cy.document().then(document => (document.activeElement as HTMLElement | null)?.blur())

        cy.realPress('Tab')
        cy.focused().should('have.text', 'Aller au contenu').and('be.visible')

        cy.realPress('Enter')
        cy.focused().should('have.attr', 'id', 'main-content')
    })
})
