import { describe, expect, it } from 'vitest'

/**
 * API helper functions, business rules RG-ERR-05 and RG-TUI-03.
 */
describe('apiErrorMessage', () => {
    it('CT-UF-01 · joins the validation messages together', () => {
        const error = {
            data: {
                violations: [
                    { propertyPath: 'title', message: 'Le titre est obligatoire.' },
                    { propertyPath: 'alt', message: 'Le texte alternatif est obligatoire.' },
                ],
            },
        }

        expect(apiErrorMessage(error)).toBe('Le titre est obligatoire. Le texte alternatif est obligatoire.')
    })

    it('CT-UF-02 · keeps the detail, then the description, then the title', () => {
        expect(apiErrorMessage({ data: { detail: 'Detail' } })).toBe('Detail')
        expect(apiErrorMessage({ data: { description: 'Description' } })).toBe('Description')
        expect(apiErrorMessage({ data: { title: 'Title' } })).toBe('Title')
        expect(apiErrorMessage({ data: { title: 'Title', description: 'Description', detail: 'Detail' } })).toBe('Detail')
    })

    it.each([
        ['null', null],
        ['undefined', undefined],
        ['a string', 'error'],
        ['an object without data', { status: 500 }],
        ['an empty list of violations', { data: { violations: [] } }],
    ])('CT-UF-03 · falls back to the default message with %s', (_label, error) => {
        expect(apiErrorMessage(error)).toBe('Le service est momentanément indisponible.')
    })
})

describe('mediaUrl', () => {
    // Read inside the tests and not when the file is collected: the Nuxt
    // application only exists once the test environment has started.
    const origin = () => useRuntimeConfig().public.apiBase

    it.each([
        ['null', null],
        ['undefined', undefined],
        ['an empty string', ''],
    ])('CT-UF-04 · returns an empty string for %s', (_label, path) => {
        expect(mediaUrl(path)).toBe('')
    })

    it('CT-UF-04 · prefixes the path with the public origin of the API', () => {
        expect(mediaUrl('/uploads/photos/a.jpg')).toBe(`${origin()}/uploads/photos/a.jpg`)
    })

    it('CT-UF-04 · completes a path without a leading slash', () => {
        expect(mediaUrl('uploads/photos/a.jpg')).toBe(`${origin()}/uploads/photos/a.jpg`)
    })
})
