/** Gallery and lightbox, business rules RG-GAL and RG-LBX. */
const tiles = () => cy.findAllByRole('button', { name: /^Agrandir : / })
const filters = () => cy.findByRole('navigation', { name: 'Filtrer par catégorie' })

describe('Gallery', () => {
    it('CT-E2E-05 · shows every published photo, with their number', () => {
        cy.api('/api/photos?itemsPerPage=1').then(({ totalItems }) => {
            cy.visitHydrated('/gallery')
            tiles().should('have.length', Math.min(totalItems, 24))
            cy.findByText(`${totalItems} photographies`).should('exist')
            if (totalItems <= 24) {
                cy.findByRole('button', { name: 'Charger plus' }).should('not.exist')
            }
        })
    })

    it('CT-E2E-06 · the category filter lives in the address, the back button restores it', () => {
        cy.api('/api/photos?itemsPerPage=1').its('totalItems').then((total) => {
            cy.api('/api/photos?itemsPerPage=1&category.slug=spectacle').its('totalItems').then((spectacle) => {
                cy.visitHydrated('/gallery')

                filters().within(() => cy.findByRole('link', { name: 'Spectacle' }).click())
                cy.location('search').should('eq', '?category=spectacle')
                tiles().should('have.length', spectacle)

                filters().within(() => cy.findByRole('link', { name: 'Tout' }).click())
                tiles().should('have.length', total)

                cy.go('back')
                cy.location('search').should('eq', '?category=spectacle')
                tiles().should('have.length', spectacle)
            })
        })
    })

    it('CT-E2E-07 · the grid mode and the filter preserve each other, reload included', () => {
        cy.visitHydrated('/gallery')

        cy.findByRole('link', { name: 'Grille' }).click()
        filters().within(() => cy.findByRole('link', { name: 'Voiture' }).click())

        const check = () => {
            // should, not then: the client-side navigation may still be running.
            cy.location('search').should((search) => {
                const params = new URLSearchParams(search)
                expect(params.get('view')).to.eq('grid')
                expect(params.get('category')).to.eq('voiture')
            })
            cy.findByRole('link', { name: 'Grille' }).should('have.attr', 'aria-current', 'true')
            filters().within(() => cy.findByRole('link', { name: 'Voiture' }).should('have.attr', 'aria-current', 'true'))
        }

        check()
        cy.reload()
        cy.get('#__nuxt').should($root => expect(($root[0] as unknown as { __vue_app__?: unknown }).__vue_app__).to.exist)
        check()
    })

    it('CT-E2E-08 · the lightbox loops with the keyboard, closes and gives the focus back to the tile', () => {
        cy.api('/api/photos?itemsPerPage=1').its('totalItems').then((total) => {
            cy.visitHydrated('/gallery')

            tiles().eq(2).click()
            cy.findByRole('dialog').should('exist')
            cy.findByText(`3 / ${total}`).should('exist')
            // Scrolling is locked while open, by the daisyUI stylesheet since
            // #68.
            cy.get('html').should('have.css', 'overflow', 'hidden')

            cy.realPress('ArrowRight')
            cy.findByText(`4 / ${total}`).should('exist')
            cy.realPress('ArrowLeft')
            cy.findByText(`3 / ${total}`).should('exist')

            cy.realPress('Escape')
            cy.findByRole('dialog').should('not.exist')
            tiles().eq(2).then(($tile) => {
                cy.focused().should('have.attr', 'aria-label', $tile.attr('aria-label'))
            })
            cy.get('html').should('not.have.css', 'overflow', 'hidden')

            tiles().eq(2).click()
            cy.findByRole('dialog').click('topLeft')
            cy.findByRole('dialog').should('not.exist')
        })
    })
})
