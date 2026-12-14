import type { ContactMessageInput } from '~/composables/useApiResources'

/**
 * Client-side copy of the constraints of the ContactMessage entity
 * (backend/src/Entity/ContactMessage.php), so that a visitor learns about a
 * mistake before sending rather than through a 422. The API stays the
 * reference and checks everything again.
 */

/** Column sizes, and the minimum length of the message. */
export const CONTACT_LIMITS = {
    name: 100,
    email: 180,
    subject: 150,
    messageMin: 10,
    message: 5000,
} as const

/** One message per field, empty when the field is valid. */
export type ContactErrors = Record<keyof ContactMessageInput, string>

/**
 * Pattern of the Symfony Email constraint in its default "html5" mode: unlike
 * the browser, it requires a dot in the domain.
 */
const EMAIL_PATTERN = /^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i

/**
 * Length as the Length constraint counts it: in characters, whereas
 * String.length counts an emoji twice.
 */
function characterCount(value: string): number {
    return Array.from(value).length
}

/** Message for a value over its column size, empty otherwise. */
function tooLong(value: string, max: number): string {
    const count = characterCount(value)

    return count > max ? `${max} caractères au maximum (actuellement ${count}).` : ''
}

/**
 * Checks the four fields of the contact form.
 *
 * @param input values already trimmed, as they will be sent
 * @returns one French message per field, empty when the field is valid
 */
export function validateContactMessage(input: ContactMessageInput): ContactErrors {
    const messageLength = characterCount(input.message)

    let email = tooLong(input.email, CONTACT_LIMITS.email)

    if (!input.email) {
        email = 'Merci d\'indiquer votre adresse e-mail.'
    }
    else if (!EMAIL_PATTERN.test(input.email)) {
        email = 'Cette adresse e-mail n\'est pas valide. Exemple : prenom@exemple.fr'
    }

    let message = tooLong(input.message, CONTACT_LIMITS.message)

    if (!input.message) {
        message = 'Le message ne peut pas être vide.'
    }
    else if (messageLength < CONTACT_LIMITS.messageMin) {
        message = `Le message doit compter au moins ${CONTACT_LIMITS.messageMin} caractères (actuellement ${messageLength}).`
    }

    return {
        name: input.name ? tooLong(input.name, CONTACT_LIMITS.name) : 'Merci d\'indiquer votre nom.',
        email,
        subject: input.subject ? tooLong(input.subject, CONTACT_LIMITS.subject) : 'Merci d\'indiquer un sujet.',
        message,
    }
}
