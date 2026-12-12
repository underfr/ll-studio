import type { Collection } from '../support/e2e'

/** Albums on the public site, business rules RG-SER. */
const cards = () => cy.get('main a[href^="/albums/"]')
const filters = () => cy.findByRole('navigation', { name: 'Filtrer par catégorie' })

describe('Albums', () => {
    it('CT-E2E-09 · lists the albums, can be filtered by category and announces when nothing matches', () => {
        cy.api('/api/albums').its('totalItems').then((total) => {
            cy.visitHydrated('/albums')
            cards().should('have.length', total)
        })

        filters().within(() => cy.findByRole('link', { name: 'Voiture' }).click())
        cy.location('search').should('eq', '?category=voiture')
        cards().should('have.length', 1)
        cy.findByText('1 série').should('exist')

        filters().within(() => cy.findByRole('link', { name: 'Animaux' }).click())
        cards().should('have.length', 0)
        cy.findByText('Aucune série publiée dans cette catégorie pour le moment.').should('exist')
        cy.findByText('0 série').should('exist')
    })

    it('CT-E2E-10 · the page of an album shows only its published photos and leads back to the albums', () => {
        cy.api<Collection<{ photoCount: number }>>('/api/albums?slug=puy-du-fou-2024').then(({ member: [album] }) => {
            cy.visitHydrated('/albums')
            cards().filter(':contains("Puy du Fou 2024")').click()

            cy.location('pathname').should('eq', '/albums/puy-du-fou-2024')
            cy.findByRole('heading', { level: 1, name: 'Puy du Fou 2024' }).should('exist')
            cy.title().should('eq', 'Puy du Fou 2024 · LL Studio')
            cy.contains(`${album!.photoCount} photos`).should('exist')
            cy.findAllByRole('button', { name: /^Agrandir : / }).should('have.length', album!.photoCount)
        })

        cy.findByRole('link', { name: '← Retour aux albums' }).click()
        cy.location('pathname').should('eq', '/albums')
    })
})
