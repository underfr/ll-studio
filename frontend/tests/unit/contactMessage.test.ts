import { describe, expect, it } from 'vitest'
import { validateContactMessage } from '~/utils/contactMessage'

/**
 * Client checks of the contact form, business rule RG-CTC-01: the
 * constraints of the ContactMessage entity (RG-MSG-02).
 */
const valid = {
    name: 'Camille Martin',
    email: 'camille@exemple.fr',
    subject: 'Mariage en septembre',
    message: 'Bonjour, êtes-vous disponible le 12 septembre ?',
}

const noError = { name: '', email: '', subject: '', message: '' }

describe('validateContactMessage', () => {
    it('CT-UF-21 · a complete message has no error', () => {
        expect(validateContactMessage(valid)).toEqual(noError)
    })

    it('CT-UF-21 · each empty field gets its own message', () => {
        expect(validateContactMessage({ name: '', email: '', subject: '', message: '' })).toEqual({
            name: 'Merci d\'indiquer votre nom.',
            email: 'Merci d\'indiquer votre adresse e-mail.',
            subject: 'Merci d\'indiquer un sujet.',
            message: 'Le message ne peut pas être vide.',
        })
    })

    it('CT-UF-21 · the domain of the address needs a dot, as for the API', () => {
        expect(validateContactMessage({ ...valid, email: 'prenom@exemple' }).email)
            .toBe('Cette adresse e-mail n\'est pas valide. Exemple : prenom@exemple.fr')
        expect(validateContactMessage({ ...valid, email: 'prenom.nom@exemple.fr' }).email).toBe('')
    })

    it('CT-UF-21 · the message holds 10 to 5000 characters, an emoji counting as one', () => {
        expect(validateContactMessage({ ...valid, message: '😀'.repeat(10) }).message).toBe('')
        expect(validateContactMessage({ ...valid, message: '😀'.repeat(9) }).message)
            .toBe('Le message doit compter au moins 10 caractères (actuellement 9).')
        expect(validateContactMessage({ ...valid, message: '😀'.repeat(5000) }).message).toBe('')
        expect(validateContactMessage({ ...valid, message: 'a'.repeat(5001) }).message)
            .toBe('5000 caractères au maximum (actuellement 5001).')
    })

    it('CT-UF-21 · name, address and subject are capped at 100, 180 and 150 characters', () => {
        expect(validateContactMessage({ ...valid, name: 'a'.repeat(100) }).name).toBe('')
        expect(validateContactMessage({ ...valid, name: 'a'.repeat(101) }).name).toBe('100 caractères au maximum (actuellement 101).')
        expect(validateContactMessage({ ...valid, email: `${'a'.repeat(170)}@exemple.fr` }).email).toBe('180 caractères au maximum (actuellement 181).')
        expect(validateContactMessage({ ...valid, subject: 'a'.repeat(151) }).subject).toBe('150 caractères au maximum (actuellement 151).')
    })
})
