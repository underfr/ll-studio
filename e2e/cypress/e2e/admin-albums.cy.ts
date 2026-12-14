import type { Collection } from '../support/e2e'

/**
 * Back office albums and categories against the real API, business rules
 * RG-BAL-01 to RG-BAL-07, RG-CAT-04 and RG-ADM-13.
 *
 * The journey creates and deletes its own category and album; the reference
 * data set is reloaded at the end all the same.
 */
interface Photo {
    '@id': string
    'title': string
}

interface Album {
    '@id': string
    'id': number
    'photos'?: Photo[]
    'coverPhoto'?: Photo | null
}

describe('Back office, albums and categories', () => {
    after(() => {
        cy.task('resetData')
    })

    it('CT-E2E-21 · a category in use cannot be deleted: the dialog says why and stays open', () => {
        cy.logInAsAdmin('/admin/categories')

        cy.findByRole('button', { name: 'Supprimer la catégorie Spectacle' }).click()
        cy.findByRole('dialog', { name: 'Supprimer la catégorie' }).within(() => {
            cy.focused().should('have.text', 'Annuler')
            cy.findByRole('button', { name: 'Supprimer' }).click()
            cy.findByRole('alert').should('contain.text', 'La catégorie « Spectacle » est encore utilisée par')
        })

        cy.realPress('Escape')
        cy.findByRole('dialog').should('not.exist')
        cy.focused().should('contain.text', 'Supprimer')
        cy.findByRole('rowheader', { name: 'Spectacle' }).should('exist')
    })

    it('CT-E2E-21 · a category and an album are created, the album edited then deleted, its photos kept', () => {
        cy.logInAsAdmin('/admin/categories')

        // Category, with the suggested slug.
        cy.findByRole('button', { name: 'Nouvelle catégorie' }).click()
        cy.findByRole('dialog', { name: 'Nouvelle catégorie' }).within(() => {
            cy.focused().should('have.attr', 'name', 'name')
            cy.findByLabelText('Nom').type('Concerts de jazz')
            cy.findByLabelText(/^Slug/).should('have.value', 'concerts-de-jazz')
            cy.findByRole('button', { name: 'Créer la catégorie' }).click()
        })
        cy.findByRole('main').findByRole('status').should('contain.text', 'Catégorie « Concerts de jazz » créée.')
        cy.findByRole('rowheader', { name: 'Concerts de jazz' }).should('exist')

        // Album with two photos of the library, the second one as cover.
        cy.api<Collection<Photo>>('/api/photos?itemsPerPage=2').then(({ member: [first, second] }) => {
            cy.visitHydrated('/admin/albums/new')
            cy.findByLabelText('Titre').type('Jazz à Vienne 2025')
            cy.findByLabelText(/^Slug/).should('have.value', 'jazz-a-vienne-2025')
            cy.findByLabelText('Catégorie').select('Concerts de jazz')
            cy.findByRole('checkbox', { name: first!.title }).check()
            cy.findByRole('checkbox', { name: second!.title }).check()
            cy.findByLabelText('Photo de couverture').select(second!.title)
            cy.findByRole('button', { name: 'Créer l\'album' }).click()

            cy.location('pathname').should('eq', '/admin/albums')
            cy.focused().should('contain.text', 'Album « Jazz à Vienne 2025 » créé.')

            cy.adminToken().then((token) => {
                cy.api<Collection<Album>>('/api/albums?slug=jazz-a-vienne-2025', token).then(({ member: [created] }) => {
                    cy.api<Album>(`/api/albums/${created!.id}`, token).should((album) => {
                        expect(album.photos?.map(photo => photo['@id'])).to.have.members([first!['@id'], second!['@id']])
                        expect(album.coverPhoto?.['@id']).to.eq(second!['@id'])
                    })

                    // Edition: taking the cover photo out resets the cover.
                    cy.findByRole('link', { name: 'Modifier l\'album Jazz à Vienne 2025' }).click()
                    cy.findByLabelText('Photo de couverture').should('have.value', second!['@id'])
                    cy.findByRole('checkbox', { name: second!.title }).uncheck()
                    cy.findByLabelText('Photo de couverture').should('have.value', '')
                    cy.findByRole('button', { name: 'Enregistrer' }).click()
                    cy.focused().should('contain.text', 'Album « Jazz à Vienne 2025 » enregistré.')

                    cy.api<Album>(`/api/albums/${created!.id}`, token).should((album) => {
                        expect(album.photos?.map(photo => photo['@id'])).to.deep.equal([first!['@id']])
                        expect(album.coverPhoto ?? null).to.eq(null)
                    })

                    // Deletion: the photos stay in the library.
                    cy.findByRole('button', { name: 'Supprimer l\'album Jazz à Vienne 2025' }).click()
                    cy.findByRole('dialog', { name: 'Supprimer l\'album' }).within(() => {
                        cy.findByRole('button', { name: 'Supprimer l\'album' }).click()
                    })
                    cy.focused().should('contain.text', 'Ses photos restent dans la photothèque.')
                    cy.request({ url: `${Cypress.expose('apiUrl')}/api/albums/${created!.id}`, failOnStatusCode: false }).its('status').should('eq', 404)
                    cy.api(first!['@id'])
                    cy.api(second!['@id'])
                })
            })
        })

        // The category is empty again: it can now be deleted.
        cy.visitHydrated('/admin/categories')
        cy.findByRole('button', { name: 'Supprimer la catégorie Concerts de jazz' }).click()
        cy.findByRole('dialog', { name: 'Supprimer la catégorie' }).within(() => {
            cy.findByRole('button', { name: 'Supprimer' }).click()
        })
        cy.focused().should('contain.text', 'Catégorie « Concerts de jazz » supprimée.')
        cy.findByRole('rowheader', { name: 'Concerts de jazz' }).should('not.exist')
    })
})
