/**
 * Back office: access, session, logout and mobile panel, business rules
 * RG-ADM, RG-AUTH-11, RG-AUTH-12 and RG-IDX-03.
 */

/** Fills in and submits the login form with the demo account. */
function logInAsAdmin(): void {
    cy.env(['adminEmail', 'adminPassword']).then(({ adminEmail, adminPassword }) => {
        cy.findByLabelText('Adresse e-mail').clear().type(adminEmail)
        cy.findByLabelText('Mot de passe').clear().type(adminPassword, { log: false })
        cy.findByRole('button', { name: 'Se connecter' }).click()
    })
}

describe('Back office', () => {
    it('CT-E2E-16 · without a session, the requested page waits for the login, then opens and survives a reload', () => {
        cy.visitHydrated('/admin/photos')

        cy.location('pathname').should('eq', '/admin/login')
        cy.location('search').should((search) => {
            expect(new URLSearchParams(search).get('redirect')).to.eq('/admin/photos')
        })

        cy.env(['adminEmail']).then(({ adminEmail }) => {
            cy.findByLabelText('Adresse e-mail').type(adminEmail)
        })
        cy.findByLabelText('Mot de passe').type('not-the-right-password')
        cy.findByRole('button', { name: 'Se connecter' }).click()
        cy.findByRole('alert').should('have.text', 'Adresse e-mail ou mot de passe incorrect.')
        cy.findByLabelText('Mot de passe').should('have.value', '')

        logInAsAdmin()

        cy.location('pathname').should('eq', '/admin/photos')
        cy.findByRole('heading', { level: 1 }).should('have.text', 'Photographies')
        cy.get('.sidebar__account').should('have.text', 'Studio Administration')

        // No token can be read by a script of the page.
        cy.window().then((win) => {
            expect(win.localStorage.length, 'localStorage').to.eq(0)
            expect(win.sessionStorage.length, 'sessionStorage').to.eq(0)
            expect(win.document.cookie, 'document.cookie').not.to.contain('refresh_token')
        })

        cy.reload()
        cy.location('pathname').should('eq', '/admin/photos')
        cy.findByRole('heading', { level: 1 }).should('have.text', 'Photographies')
    })

    it('CT-E2E-17 · logging out closes the session for good', () => {
        cy.visitHydrated('/admin/login')
        logInAsAdmin()
        cy.location('pathname').should('eq', '/admin')
        // The layout leaves spaces around the heading text.
        cy.findByRole('heading', { level: 1 }).invoke('text').invoke('trim').should('eq', 'Bonjour Studio.')

        cy.findByRole('button', { name: 'Se déconnecter' }).click()
        cy.location('pathname').should('eq', '/admin/login')

        // A reload reopens nothing: the token was revoked by the API.
        cy.visitHydrated('/admin')
        cy.location('pathname').should('eq', '/admin/login')
    })

    it('CT-E2E-19 · on mobile, the navigation panel is driven by the keyboard and closes when navigating', () => {
        cy.viewport(375, 812)
        cy.visitHydrated('/admin/login')
        logInAsAdmin()
        cy.location('pathname').should('eq', '/admin')

        // Closed, the panel offers no reachable link.
        cy.get('.drawer-side').should('not.be.visible')

        cy.findByRole('button', { name: 'Ouvrir le menu' }).should('have.attr', 'aria-expanded', 'false').focus()
        cy.realPress('Enter')
        cy.focused().should('have.attr', 'aria-label', 'Fermer le menu')
        cy.findByRole('button', { name: 'Ouvrir le menu' }).should('have.attr', 'aria-expanded', 'true')
        cy.get('.drawer-content').should('have.attr', 'inert')

        cy.realPress('Escape')
        cy.focused().should('have.attr', 'aria-label', 'Ouvrir le menu')
        cy.get('.drawer-content').should('not.have.attr', 'inert')

        cy.realPress('Enter')
        cy.findByRole('navigation', { name: 'Navigation de l\'administration' }).within(() => {
            // The link also carries the unread badge, "Messages 2 non lus" with the fixtures (#94).
            cy.findByRole('link', { name: /^Messages/ }).click()
        })
        cy.location('pathname').should('eq', '/admin/messages')
        cy.findByRole('button', { name: 'Ouvrir le menu' }).should('have.attr', 'aria-expanded', 'false')
        cy.get('.drawer-side').should('not.be.visible')
    })

    it('CT-E2E-18 · back office pages cannot be indexed', () => {
        cy.request('/admin/login').its('headers.x-robots-tag').should('eq', 'noindex, nofollow')

        cy.visitHydrated('/admin/login')
        cy.get('meta[name="robots"]').should('have.attr', 'content', 'noindex, nofollow')
    })
})
