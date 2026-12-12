import type { Album, Category, Photo } from '~/types/api'

/**
 * Test data in the JSON-LD shape returned by the API.
 *
 * The builders produce valid, coherent resources with predictable values
 * (photo n is titled "Photographie n" and served as photo-n.jpg), so that a
 * test only overrides the fields it is about and can assert on the rest
 * without repeating fixtures. The content mimics the real site, in French.
 */
export function category(name = 'Spectacle', slug = name.toLowerCase()): Category {
    return { '@id': `/api/categories/${slug}`, '@type': 'Category', 'id': 1, name, slug }
}

export function photo(n: number, overrides: Partial<Photo> = {}): Photo {
    return {
        '@id': `/api/photos/${n}`,
        '@type': 'Photo',
        'id': n,
        'title': `Photographie ${n}`,
        'alt': `Texte alternatif ${n}`,
        'filePath': `photo-${n}.jpg`,
        'contentUrl': `/uploads/photos/photo-${n}.jpg`,
        'description': `Description ${n}`,
        'category': category(),
        ...overrides,
    }
}

export function photos(count: number): Photo[] {
    return Array.from({ length: count }, (_, rank) => photo(rank + 1))
}

export function album(overrides: Partial<Album> = {}): Album {
    return {
        '@id': '/api/albums/5',
        '@type': 'Album',
        'id': 5,
        'title': 'Puy du Fou 2024',
        'slug': 'puy-du-fou-2024',
        'description': 'Deux journées de spectacles.',
        'visible': true,
        'createdAt': '2024-08-18T21:00:00+00:00',
        'category': category(),
        'coverPhoto': photo(7),
        'photoCount': 6,
        ...overrides,
    }
}

/** JSON-LD collection around a list, the shape every collection endpoint returns. */
export function collection<T>(members: T[], total = members.length) {
    return { '@id': '/api/test', '@type': 'Collection', 'member': members, 'totalItems': total }
}
