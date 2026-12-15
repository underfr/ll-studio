import type { Collection } from '../support/e2e'

/**
 * Contact page and back office inbox against the real API, business rules
 * RG-CTC-01, RG-CTC-03, RG-BMS-01 to RG-BMS-04, RG-BMS-07 and RG-ADM-13.
 *
 * The counts are read from the API rather than hard-coded. The journeys add,
 * mark and delete messages: the reference data set is reloaded at the end.
 */
interface ContactMessage {
    id: number
    name: string
    read: boolean
}

/** Unread messages according to the API, newest first. */
function unreadMessages(): Cypress.Chainable<Collection<ContactMessage>> {
    return cy.adminToken().then(token => cy.api<Collection<ContactMessage>>('/api/contact_messages?read=false', token))
}

/** The "Messages" link of the navigation, whose name carries the unread count. */
function messagesLink(unread: number): Cypress.Chainable<JQuery<HTMLElement>> {
    return cy.findByRole('navigation', { name: 'Navigation de l\'administration' })
        .findByRole('link', { name: unread > 0 ? `Messages ${unread} non lus` : 'Messages' })
}

describe('Contact messages', () => {
    after(() => {
        cy.task('resetData')
    })

    it('CT-E2E-22 · a message sent from the contact page reaches the inbox as unread and raises the counter', () => {
        unreadMessages().its('totalItems').then((before) => {
            cy.visitHydrated('/contact')

            cy.findByRole('button', { name: 'Envoyer le message' }).click()
            cy.focused().should('have.attr', 'name', 'name')
            cy.get('.field__error').should('have.length', 4)

            cy.intercept('POST', '**/api/contact_messages').as('send')
            cy.findByLabelText('Nom').type('Parcours de bout en bout')
            cy.findByLabelText('Adresse e-mail').type('parcours@exemple.fr')
            cy.findByLabelText('Sujet').type('Demande de devis')
            cy.findByLabelText(/^Message/).type('Bonjour, je souhaite un devis pour un concert.')
            cy.findByRole('button', { name: 'Envoyer le message' }).click()

            cy.wait('@send').its('response.statusCode').should('eq', 201)
            cy.focused().should('contain.text', 'Message envoyé')

            cy.logInAsAdmin('/admin/messages')
            messagesLink(before + 1).should('exist')
            cy.get('.inbox__item').first().should('contain.text', 'Parcours de bout en bout').and('contain.text', 'Non lu,')
        })
    })

    it('CT-E2E-23 · opening an unread message marks it as read, it can be put back to unread, then deleted', () => {
        unreadMessages().then(({ totalItems: unread, member: [newest] }) => {
            cy.logInAsAdmin('/admin/messages')
            messagesLink(unread).should('exist')

            // Opening marks it as read: the counter goes down without a reload.
            cy.get(`#message-${newest!.id}`).click()
            cy.focused().should('contain.text', newest!.name)
            messagesLink(unread - 1).should('exist')

            cy.findByRole('button', { name: 'Marquer comme non lu' }).click()
            cy.findByRole('main').findByRole('status').should('have.text', 'Message marqué comme non lu.')
            messagesLink(unread).should('exist')

            // The filter keeps the open message and survives the deletion.
            cy.findByRole('link', { name: 'Non lus' }).click()
            cy.location('search').should('contain', 'read=false')
            cy.get(`#message-${newest!.id}`).click()

            cy.findByRole('button', { name: 'Supprimer' }).click()
            cy.findByRole('dialog', { name: 'Supprimer ce message ?' }).should('be.visible')
            cy.focused().should('have.text', 'Annuler')
            cy.realPress('Escape')
            cy.findByRole('dialog').should('not.exist')
            cy.focused().invoke('text').invoke('trim').should('eq', 'Supprimer')

            cy.findByRole('button', { name: 'Supprimer' }).click()
            cy.findByRole('button', { name: 'Supprimer définitivement' }).click()
            cy.findByRole('dialog').should('not.exist')
            cy.findByRole('main').findByRole('status').should('have.text', 'Message supprimé.')
            cy.location('search').should('eq', '?read=false')
            cy.get(`#message-${newest!.id}`).should('not.exist')
            messagesLink(unread - 1).should('exist')
        })
    })

    it('CT-E2E-23 · below 1024 px, the list and the open message are never shown together', () => {
        cy.viewport(375, 812)
        unreadMessages().then(({ member: [newest] }) => {
            cy.logInAsAdmin('/admin/messages')
            cy.get('.inbox__list').should('be.visible')
            cy.get('.inbox__detail').should('not.be.visible')

            cy.get(`#message-${newest!.id}`).click()
            cy.get('.inbox__detail').should('be.visible')
            cy.get('.inbox__list').should('not.be.visible')

            cy.findByRole('link', { name: 'Retour à la liste' }).click()
            cy.get('.inbox__list').should('be.visible')
            cy.get('.inbox__detail').should('not.be.visible')
        })
    })
})
