/**
 * Checks an image in the browser before it is uploaded (issue #29).
 *
 * The limits mirror the Assert\Image constraint of
 * backend/src/Entity/Photo.php: keep both sides in step. The point is to
 * tell the administrator at once that a file will be refused, without
 * sending up to 8 MB for nothing. The API stays the only real barrier: its
 * 422 errors are shown under the field all the same.
 */

/** MIME types accepted by the API. */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** "8M" in a Symfony constraint means 8,000,000 bytes (decimal units). */
export const PHOTO_MAX_BYTES = 8_000_000

/** Smallest dimensions accepted, in pixels. */
export const PHOTO_MIN_SIZE = { width: 800, height: 600 }

/** Largest dimensions accepted, in pixels. */
export const PHOTO_MAX_SIZE = { width: 8000, height: 8000 }

/** Pixel dimensions of an image. */
export interface ImageSize {
    width: number
    height: number
}

/**
 * Formats a weight the French way: 1234567 gives "1,2 Mo", 45678 gives
 * "46 Ko".
 *
 * @param bytes weight in bytes
 */
export function formatWeight(bytes: number): string {
    if (bytes < 1_000_000) {
        return `${Math.ceil(bytes / 1000)} Ko`
    }

    return `${(bytes / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`
}

/**
 * Decodes an image to read its dimensions.
 *
 * @param url object URL of the file, from URL.createObjectURL
 * @returns the dimensions, or null when the browser cannot decode the file
 */
export async function readImageSize(url: string): Promise<ImageSize | null> {
    const image = new Image()
    image.src = url

    try {
        await image.decode()

        return { width: image.naturalWidth, height: image.naturalHeight }
    }
    catch {
        return null
    }
}

/**
 * Checks a file against the constraints of the API, with the same wording.
 *
 * @param file file chosen by the administrator
 * @param size its dimensions, null when it could not be decoded
 * @returns the French error message, or an empty string when the file is
 *          acceptable
 */
export function photoFileError(file: File, size: ImageSize | null): string {
    if (!PHOTO_TYPES.includes(file.type)) {
        return 'Format non accepté. Formats autorisés : JPEG, PNG et WebP.'
    }

    if (file.size > PHOTO_MAX_BYTES) {
        return `L'image ne doit pas dépasser ${formatWeight(PHOTO_MAX_BYTES)} (fichier choisi : ${formatWeight(file.size)}).`
    }

    if (!size) {
        return 'Le fichier n\'est pas une image exploitable ou est endommagé.'
    }

    if (size.width < PHOTO_MIN_SIZE.width) {
        return `L'image fait ${size.width} px de large, le minimum est ${PHOTO_MIN_SIZE.width} px.`
    }

    if (size.height < PHOTO_MIN_SIZE.height) {
        return `L'image fait ${size.height} px de haut, le minimum est ${PHOTO_MIN_SIZE.height} px.`
    }

    if (size.width > PHOTO_MAX_SIZE.width) {
        return `L'image fait ${size.width} px de large, le maximum est ${PHOTO_MAX_SIZE.width} px.`
    }

    if (size.height > PHOTO_MAX_SIZE.height) {
        return `L'image fait ${size.height} px de haut, le maximum est ${PHOTO_MAX_SIZE.height} px.`
    }

    return ''
}
