import type { Collection } from '../support/e2e'

/**
 * Visibility, business rule RG-VIS-01, seen from the site.
 *
 * The hidden photos are read with the administrator account, the only one
 * able to see them, then looked for on every public page.
 */
describe('Visibility', () => {
    it('CT-E2E-11 · no hidden photo appears on a public page', () => {
        cy.adminToken().then((token) => {
            cy.api<Collection<{ title: string, contentUrl: string }>>('/api/photos?visible=false', token).then(({ member: hidden }) => {
                expect(hidden, 'the reference data set contains hidden photos').to.have.length.greaterThan(0)

                cy.api<Collection<{ slug: string }>>('/api/albums').then(({ member: albums }) => {
                    const pages = ['/', '/gallery', '/gallery?view=grid', '/albums', ...albums.map(album => `/albums/${album.slug}`)]

                    for (const page of pages) {
                        cy.visitHydrated(page)

                        for (const photo of hidden) {
                            cy.contains(photo.title).should('not.exist')
                            cy.get(`[aria-label*="${photo.title}"]`).should('not.exist')
                            cy.get(`img[src$="${photo.contentUrl}"]`).should('not.exist')
                        }
                    }
                })
            })
        })
    })
})
