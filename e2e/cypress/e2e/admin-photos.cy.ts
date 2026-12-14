/**
 * Back office photos against the real API, business rules RG-BPH-03 to
 * RG-BPH-07 and RG-VIS-01.
 *
 * The journey uploads and deletes its own photo; the reference data set is
 * reloaded at the end all the same, in case a step fails halfway.
 */
interface Photo {
    id: number
    title: string
    description: string | null
    visible: boolean
    contentUrl: string
}

const IMAGE = '../backend/tests/fixtures/images/valid.jpg'

/** Status code of an anonymous request, without failing on an error. */
function anonymousStatus(url: string): Cypress.Chainable<number> {
    return cy.request({ url, failOnStatusCode: false }).its('status')
}

describe('Back office, photos', () => {
    after(() => {
        cy.task('resetData')
    })

    it('CT-E2E-20 · a photo titled "2024" is uploaded, edited, hidden from the site, published again, then deleted', () => {
        cy.intercept('POST', '**/api/photos').as('upload')
        cy.logInAsAdmin('/admin/photos/new')

        cy.findByLabelText('Fichier de la photo').selectFile(IMAGE)
        cy.findByAltText('Aperçu de l\'image choisie').should('be.visible')
        cy.findByLabelText('Titre').type('2024')
        cy.findByLabelText('Texte alternatif').type('Photo de test du parcours de bout en bout.')
        cy.findByLabelText('Catégorie').select('Divers')
        cy.findByRole('button', { name: 'Ajouter la photo' }).click()

        // Stored as typed, published by default; the form is ready for the next one.
        cy.wait('@upload').then(({ response }) => {
            expect(response?.statusCode).to.eq(201)
            expect(response?.body.title).to.equal('2024')
            expect(response?.body.visible).to.eq(true)
            cy.wrap(response?.body as Photo).as('photo')
        })
        cy.focused().should('contain.text', 'La photo « 2024 » a été ajoutée.')
        cy.findByLabelText('Titre').should('have.value', '')

        cy.get<Photo>('@photo').then((photo) => {
            anonymousStatus(`${Cypress.expose('apiUrl')}/api/photos/${photo.id}`).should('eq', 200)

            // Edition: the title stays the string "2024", the description is added.
            cy.visitHydrated(`/admin/photos/${photo.id}`)
            cy.findByLabelText('Titre').should('have.value', '2024')
            cy.findByLabelText('Description').type('Ajoutée par le parcours CT-E2E-20.')
            cy.findByRole('button', { name: 'Enregistrer les modifications' }).click()
            cy.focused().should('contain.text', 'Les modifications ont été enregistrées.')
            cy.api<Photo>(`/api/photos/${photo.id}`).should((stored) => {
                expect(stored.title).to.equal('2024')
                expect(stored.description).to.eq('Ajoutée par le parcours CT-E2E-20.')
            })

            // Hidden: gone for visitors, the focus stays on the button, which now offers to publish.
            cy.visitHydrated('/admin/photos?title=2024')
            cy.findByRole('rowheader', { name: '2024' }).parent('tr').within(() => {
                cy.findByText('Publiée').should('exist')
                cy.findByRole('button', { name: 'Masquer « 2024 »' }).click()
                cy.findByText('Masquée').should('exist')
            })
            cy.focused().should('have.attr', 'type', 'button').and('contain.text', 'Publier')
            cy.findByRole('main').findByRole('status').should('contain.text', '« 2024 » est masquée du site.')
            anonymousStatus(`${Cypress.expose('apiUrl')}/api/photos/${photo.id}`).should('eq', 404)

            cy.findByRole('button', { name: 'Publier « 2024 »' }).click()
            cy.findByRole('main').findByRole('status').should('contain.text', '« 2024 » est publiée sur le site.')
            anonymousStatus(`${Cypress.expose('apiUrl')}/api/photos/${photo.id}`).should('eq', 200)

            // Deletion: Escape cancels, confirming erases the photo and its file.
            cy.findByRole('button', { name: 'Supprimer « 2024 »' }).click()
            cy.findByRole('dialog', { name: 'Supprimer cette photo ?' }).should('be.visible')
            cy.focused().should('have.text', 'Annuler')
            cy.realPress('Escape')
            cy.findByRole('dialog').should('not.exist')
            cy.focused().should('contain.text', 'Supprimer')

            cy.findByRole('button', { name: 'Supprimer « 2024 »' }).click()
            cy.findByRole('button', { name: 'Supprimer définitivement' }).click()
            cy.focused().should('contain.text', '« 2024 » a été supprimée.')
            cy.findByText('Aucune photo ne correspond à ces filtres.').should('exist')
            anonymousStatus(`${Cypress.expose('apiUrl')}/api/photos/${photo.id}`).should('eq', 404)
            anonymousStatus(`${Cypress.expose('apiUrl')}${photo.contentUrl}`).should('eq', 404)
        })
    })

    it('CT-E2E-20 · the filters of the list query the API and live in the URL', () => {
        cy.logInAsAdmin('/admin/photos')

        cy.findByLabelText('Catégorie').select('Spectacle')
        cy.findByLabelText('Visibilité').select('Masquées')
        cy.findByRole('button', { name: 'Filtrer' }).click()

        cy.location('search').should('eq', '?category=spectacle&visible=false')
        cy.findByText('1 photo pour ces filtres').should('exist')
        cy.findAllByRole('row').should('have.length', 2)
        cy.findByRole('table').findByText('Masquée').should('exist')

        cy.findByRole('link', { name: 'Tout afficher' }).click()
        cy.location('search').should('eq', '')
        cy.adminToken().then((token) => {
            cy.api('/api/photos', token).then(({ totalItems }) => {
                cy.findByText(`${totalItems} photos`).should('exist')
            })
        })
    })
})
