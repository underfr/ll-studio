import { describe, expect, it, vi } from 'vitest'
import { allMembers, slugError, slugify } from '~/utils/admin'

/**
 * Helpers of the album and category screens, business rules RG-BAL-01 and
 * RG-BAL-05.
 */
describe('slugify', () => {
    it('CT-UF-19 · removes accents, lowercases, one hyphen per run of other characters, none at the ends', () => {
        expect(slugify('Aurores Boréales')).toBe('aurores-boreales')
        expect(slugify('Puy du Fou   2024')).toBe('puy-du-fou-2024')
        expect(slugify('  --Été, en fête !  ')).toBe('ete-en-fete')
        expect(slugify('')).toBe('')
    })

    it('CT-UF-19 · every suggestion passes the check of the API', () => {
        for (const name of ['Aurores Boréales', 'Noël 2025 / Marché', 'Ça va ?']) {
            expect(slugError(slugify(name)), name).toBe('')
        }
    })
})

describe('slugError', () => {
    it('CT-UF-19 · empty slug, then malformed slugs, with the message of the API', () => {
        expect(slugError('')).toBe('Indiquez le slug.')

        for (const slug of ['-a', 'a-', 'a--b', 'A', 'é', 'a b']) {
            expect(slugError(slug), slug).toBe('Le slug ne peut contenir que des minuscules, des chiffres et des tirets.')
        }
    })

    it('CT-UF-19 · lowercase letters, digits and single hyphens are accepted', () => {
        for (const slug of ['puy-du-fou-2024', 'nogaro', '2024']) {
            expect(slugError(slug), slug).toBe('')
        }
    })
})

describe('allMembers', () => {
    it('CT-UF-20 · follows the "next" links until the last page', async () => {
        const request = vi.fn()
            .mockResolvedValueOnce({ member: [1, 2], totalItems: 3, view: { next: '/api/photos?itemsPerPage=60&page=2' } })
            .mockResolvedValueOnce({ member: [3], totalItems: 3, view: {} })

        await expect(allMembers(request, '/api/photos?itemsPerPage=60')).resolves.toEqual([1, 2, 3])
        expect(request.mock.calls.map(([path]) => path)).toEqual(['/api/photos?itemsPerPage=60', '/api/photos?itemsPerPage=60&page=2'])
    })
})
