import { describe, expect, it } from 'vitest'
import { formatWeight, photoFileError } from '~/utils/photoFile'

/**
 * Check of a photo file in the browser, business rule RG-BPH-01: the limits
 * of the API (RG-PHO-05 to RG-PHO-08), with messages that name the limit.
 */

/** File of the given type and weight, without allocating its bytes. */
function file(type = 'image/jpeg', size = 2_000_000): File {
    const chosen = new File(['x'], 'photo.jpg', { type })
    Object.defineProperty(chosen, 'size', { value: size })

    return chosen
}

const valid = { width: 1800, height: 1200 }

describe('photoFileError', () => {
    it('CT-UF-18 · JPEG, PNG and WebP are accepted, any other format is refused', () => {
        for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
            expect(photoFileError(file(type), valid), type).toBe('')
        }

        for (const type of ['image/gif', 'application/pdf', '']) {
            expect(photoFileError(file(type), valid), type).toBe('Format non accepté. Formats autorisés : JPEG, PNG et WebP.')
        }
    })

    it('CT-UF-18 · 8 MB means 8,000,000 bytes, the limit included', () => {
        expect(photoFileError(file('image/jpeg', 8_000_000), valid)).toBe('')
        expect(photoFileError(file('image/jpeg', 8_000_001), valid)).toMatch(/^L'image ne doit pas dépasser 8 Mo \(fichier choisi : /)
        expect(photoFileError(file('image/jpeg', 9_500_000), valid)).toBe('L\'image ne doit pas dépasser 8 Mo (fichier choisi : 9,5 Mo).')
    })

    it('CT-UF-18 · a file the browser cannot decode is refused', () => {
        expect(photoFileError(file(), null)).toBe('Le fichier n\'est pas une image exploitable ou est endommagé.')
    })

    it('CT-UF-18 · from 800 × 600 to 8000 × 8000 pixels, both limits included', () => {
        expect(photoFileError(file(), { width: 800, height: 600 })).toBe('')
        expect(photoFileError(file(), { width: 8000, height: 8000 })).toBe('')
        expect(photoFileError(file(), { width: 799, height: 600 })).toBe('L\'image fait 799 px de large, le minimum est 800 px.')
        expect(photoFileError(file(), { width: 800, height: 599 })).toBe('L\'image fait 599 px de haut, le minimum est 600 px.')
        expect(photoFileError(file(), { width: 8001, height: 8000 })).toBe('L\'image fait 8001 px de large, le maximum est 8000 px.')
        expect(photoFileError(file(), { width: 8000, height: 8001 })).toBe('L\'image fait 8001 px de haut, le maximum est 8000 px.')
    })
})

describe('formatWeight', () => {
    it('CT-UF-18 · kilobytes under 1 MB, megabytes with a decimal comma above', () => {
        expect(formatWeight(45_678)).toBe('46 Ko')
        expect(formatWeight(1_234_567)).toBe('1,2 Mo')
        expect(formatWeight(8_000_000)).toBe('8 Mo')
    })
})
