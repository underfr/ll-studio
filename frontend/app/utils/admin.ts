import type { ApiError, JsonLdCollection } from '~/types/api'

/**
 * Helpers of the back office management screens (issue #28).
 */

/** Same pattern as the API (Category::$slug, Album::$slug). */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * Suggests a slug from a name: "Aurores Boréales" gives "aurores-boreales".
 * The API does not generate slugs (RG-Q-06): the form fills the field, the
 * administrator can still change it.
 */
export function slugify(name: string): string {
    return name
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
}

/**
 * Checks a slug the way the API does, with the same French message.
 *
 * @returns the error message, or an empty string when the slug is valid
 */
export function slugError(slug: string): string {
    if (!slug) {
        return 'Indiquez le slug.'
    }

    return SLUG_PATTERN.test(slug) ? '' : 'Le slug ne peut contenir que des minuscules, des chiffres et des tirets.'
}

/**
 * Validation errors of a 422, keyed by field name.
 *
 * @param error error thrown by $fetch
 * @returns the messages of each field, empty when the API sent none
 */
export function violationMessages(error: unknown): Record<string, string> {
    const fields: Record<string, string> = {}

    for (const { propertyPath, message } of (error as { data?: ApiError } | null)?.data?.violations ?? []) {
        fields[propertyPath] = fields[propertyPath] ? `${fields[propertyPath]} ${message}` : message
    }

    return fields
}

/**
 * Every item of a paginated collection, following the "next" links.
 *
 * shortcut: loads all pages at once, fine for a portfolio of a few hundred
 * items; move to real pagination in the screens beyond that.
 *
 * @param request authenticated request function of useSession()
 * @param path first page, for example "/api/photos?itemsPerPage=60"
 */
export async function allMembers<T>(
    request: <R>(path: string) => Promise<R>,
    path: string,
): Promise<T[]> {
    const members: T[] = []
    let next: string | undefined = path

    while (next) {
        const page: JsonLdCollection<T> = await request<JsonLdCollection<T>>(next)
        members.push(...page.member)
        next = page.view?.next
    }

    return members
}
