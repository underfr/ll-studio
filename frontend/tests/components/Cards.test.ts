import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import AppAlbumCard from '~/components/AppAlbumCard.vue'
import AppPhotoCard from '~/components/AppPhotoCard.vue'
import { album, photo } from '../support/data'

/** Rendered text, spaces and line breaks collapsed into a single space. */
const text = (html: { text: () => string }) => html.text().replace(/\s+/g, ' ').trim()

describe('AppPhotoCard', () => {
    it('CT-CF-10 · is a button that announces the photo, shows it with its alternative and asks to open it', async () => {
        const tile = await mountSuspended(AppPhotoCard, { props: { photo: photo(3) } })

        const button = tile.get('button')
        expect(button.attributes('aria-label')).toBe('Agrandir : Photographie 3')
        expect(tile.get('img').attributes('alt')).toBe('Texte alternatif 3')
        expect(tile.get('.tile__category').text()).toBe('Spectacle')
        expect(tile.get('.tile__title').text()).toBe('Photographie 3')

        await button.trigger('click')
        expect(tile.emitted('open')).toHaveLength(1)
    })

    it('CT-CF-10 · does without a caption when asked to', async () => {
        const tile = await mountSuspended(AppPhotoCard, { props: { photo: photo(3), withCaption: false } })

        expect(tile.find('.tile__caption').exists()).toBe(false)
    })

    it('CT-CF-11 · loads a priority image immediately, the others lazily', async () => {
        const priority = await mountSuspended(AppPhotoCard, { props: { photo: photo(1), priority: true } })
        const deferred = await mountSuspended(AppPhotoCard, { props: { photo: photo(2) } })

        expect(priority.get('img').attributes('loading')).toBe('eager')
        expect(deferred.get('img').attributes('loading')).toBe('lazy')
    })
})

describe('AppAlbumCard', () => {
    it('CT-CF-12 · leads to the album page and agrees the number of photos', async () => {
        const several = await mountSuspended(AppAlbumCard, { props: { album: album({ photoCount: 3 }) } })
        const one = await mountSuspended(AppAlbumCard, { props: { album: album({ photoCount: 1 }) } })

        expect(several.get('a').attributes('href')).toBe('/albums/puy-du-fou-2024')
        expect(text(several)).toContain('Spectacle · 3 photos')
        expect(text(one)).toContain('Spectacle · 1 photo')
        expect(text(one)).not.toContain('1 photos')
    })

    it('CT-CF-12 · only shows an image if the album has a cover', async () => {
        const withCover = await mountSuspended(AppAlbumCard, { props: { album: album() } })
        const withoutCover = await mountSuspended(AppAlbumCard, { props: { album: album({ coverPhoto: undefined }) } })

        expect(withCover.find('img').exists()).toBe(true)
        expect(withoutCover.find('img').exists()).toBe(false)
    })
})
