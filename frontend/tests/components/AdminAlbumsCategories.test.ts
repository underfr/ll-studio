import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import AdminDialog from '~/components/AdminDialog.vue'
import AlbumFormPage from '~/pages/admin/albums/[id].vue'
import AlbumListPage from '~/pages/admin/albums/index.vue'
import CategoriesPage from '~/pages/admin/categories/index.vue'
import type { Album, Category } from '~/types/api'
import { album, collection, photo } from '../support/data'

/**
 * Back office albums and categories, business rules RG-BAL-01 to RG-BAL-07,
 * and the dialogs of the management screens (RG-ADM-13).
 *
 * The session is a test double; the real requests against the API are
 * covered by CT-E2E-21.
 */
const { session } = vi.hoisted(() => ({
    session: {
        request: vi.fn(),
        restore: vi.fn(),
        isAdmin: { value: true },
    },
}))

mockNuxtImport('useSession', () => () => session)

const mounted: Array<{ unmount: () => void }> = []

beforeEach(() => {
    session.request.mockReset()
    session.restore.mockReset().mockResolvedValue(true)
    clearNuxtState()
})

afterEach(() => {
    mounted.splice(0).forEach(wrapper => wrapper.unmount())
})

async function mount<T>(component: T, route: string) {
    const wrapper = await mountSuspended(component as never, { route, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    return wrapper
}

type Wrapper = Awaited<ReturnType<typeof mount>>

function httpError(statusCode: number, data: unknown = {}) {
    return Object.assign(new Error(`HTTP ${statusCode}`), { statusCode, data })
}

function category(id: number, name: string, slug: string, photoCount = 0): Category {
    return { '@id': `/api/categories/${id}`, '@type': 'Category', id, name, slug, photoCount }
}

const text = (element: { text: () => string }) => element.text().replace(/\s+/g, ' ')
const button = (wrapper: Wrapper, name: string) => wrapper.findAll('button').find(item => text(item) === name)!
const dialogButton = (wrapper: Wrapper, name: string) => wrapper.findAll('dialog button').find(item => text(item) === name)!
const errors = (wrapper: Wrapper) => wrapper.findAll('.field__error, p.text-error').map(error => error.text())
const value = (wrapper: Wrapper, selector: string) => (wrapper.get(selector).element as HTMLInputElement).value
const methodCalls = (method: string) => session.request.mock.calls.filter(([, options]) => options?.method === method)

describe('Back office dialog', () => {
    /** A page with a button that opens the dialog, as the screens do. */
    const Host = defineComponent({
        setup() {
            const open = ref(false)

            return () => [
                h('button', { class: 'opener', onClick: () => { open.value = true } }, 'Ouvrir'),
                h(AdminDialog, { open: open.value, 'onUpdate:open': (value: boolean) => { open.value = value }, title: 'Supprimer la catégorie' }, () => [
                    h('button', { class: 'first' }, 'Annuler'),
                    h('button', { class: 'last' }, 'Supprimer'),
                ]),
            ]
        },
    })

    async function openDialog() {
        const wrapper = await mount(Host, '/admin/categories')
        const opener = wrapper.get('.opener')
        ;(opener.element as HTMLButtonElement).focus()
        await opener.trigger('click')
        await flushPromises()

        return wrapper
    }

    it('CT-CF-73 · opens as a modal named by its title', async () => {
        const wrapper = await openDialog()
        const dialog = wrapper.get('dialog')

        expect((dialog.element as HTMLDialogElement).open).toBe(true)
        expect(wrapper.get(`#${dialog.attributes('aria-labelledby')}`).text()).toBe('Supprimer la catégorie')
    })

    it('CT-CF-73 · Tab and Shift+Tab stay inside the dialog', async () => {
        const wrapper = await openDialog()
        const first = wrapper.get('dialog .first').element as HTMLButtonElement
        const last = wrapper.get('dialog .last').element as HTMLButtonElement

        last.focus()
        await wrapper.get('dialog').trigger('keydown', { key: 'Tab' })
        expect(document.activeElement).toBe(first)

        await wrapper.get('dialog').trigger('keydown', { key: 'Tab', shiftKey: true })
        expect(document.activeElement).toBe(last)
    })

    it('CT-CF-73 · Escape closes it and the focus goes back to the button that opened it', async () => {
        const wrapper = await openDialog()

        wrapper.get('dialog').element.dispatchEvent(new Event('cancel', { cancelable: true }))
        await flushPromises()

        expect(wrapper.find('dialog').exists()).toBe(false)
        expect(document.activeElement).toBe(wrapper.get('.opener').element)
    })
})

describe('Categories', () => {
    const NATURE = category(1, 'Nature', 'nature', 0)
    const SPECTACLE = category(2, 'Spectacle', 'spectacle', 6)

    async function page() {
        session.request.mockResolvedValueOnce(collection([NATURE, SPECTACLE]))

        return mount(CategoriesPage, '/admin/categories')
    }

    async function submitForm(wrapper: Wrapper) {
        await wrapper.get('dialog form').trigger('submit')
        await flushPromises()
    }

    it('CT-CF-70 · on creation, the slug follows the name until it is typed in', async () => {
        const wrapper = await page()
        await button(wrapper, 'Nouvelle catégorie').trigger('click')
        await flushPromises()

        await wrapper.get('[name="name"]').setValue('Aurores Boréales')
        expect(value(wrapper, '[name="slug"]')).toBe('aurores-boreales')

        await wrapper.get('[name="slug"]').setValue('aurores')
        await wrapper.get('[name="name"]').setValue('Aurores polaires')
        expect(value(wrapper, '[name="slug"]')).toBe('aurores')
    })

    it('CT-CF-70 · an empty name and a malformed slug are refused before any request, focus on the name', async () => {
        const wrapper = await page()
        await button(wrapper, 'Nouvelle catégorie').trigger('click')
        await flushPromises()

        await wrapper.get('[name="slug"]').setValue('A--b')
        await submitForm(wrapper)

        expect(errors(wrapper)).toEqual([
            'Indiquez le nom de la catégorie.',
            'Le slug ne peut contenir que des minuscules, des chiffres et des tirets.',
        ])
        expect(document.activeElement).toBe(wrapper.get('[name="name"]').element)
        expect(session.request).toHaveBeenCalledOnce()
    })

    it('CT-CF-70 · duplicates refused by the API are shown under their fields', async () => {
        const wrapper = await page()
        await button(wrapper, 'Nouvelle catégorie').trigger('click')
        await flushPromises()
        session.request.mockRejectedValueOnce(httpError(422, {
            violations: [
                { propertyPath: 'name', message: 'Cette catégorie existe déjà.' },
                { propertyPath: 'slug', message: 'Ce slug est déjà utilisé.' },
            ],
        }))

        await wrapper.get('[name="name"]').setValue('Nature')
        await submitForm(wrapper)

        expect(errors(wrapper)).toEqual(['Cette catégorie existe déjà.', 'Ce slug est déjà utilisé.'])
        expect(document.activeElement).toBe(wrapper.get('[name="name"]').element)
        expect(wrapper.find('dialog').exists()).toBe(true)
    })

    it('CT-CF-70 · a created category takes its place in the table, sorted by name, and is announced', async () => {
        const wrapper = await page()
        await button(wrapper, 'Nouvelle catégorie').trigger('click')
        await flushPromises()
        session.request.mockResolvedValueOnce(category(3, 'Paysage', 'paysage'))

        await wrapper.get('[name="name"]').setValue('  Paysage ')
        await submitForm(wrapper)

        expect(session.request).toHaveBeenLastCalledWith('/api/categories', {
            method: 'POST',
            body: { name: 'Paysage', slug: 'paysage' },
            headers: { 'Content-Type': 'application/ld+json' },
        })
        expect(wrapper.find('dialog').exists()).toBe(false)
        expect(wrapper.findAll('tbody th').map(cell => cell.text())).toEqual(['Nature', 'Paysage', 'Spectacle'])
        expect(wrapper.get('[role="status"]').text()).toBe('Catégorie « Paysage » créée.')
    })

    it('CT-CF-71 · on edition, the slug stays as it is and the change is sent as a merge patch', async () => {
        const wrapper = await page()
        await button(wrapper, 'Modifier la catégorie Nature').trigger('click')
        await flushPromises()
        session.request.mockResolvedValueOnce({ ...NATURE, name: 'Nature sauvage' })

        expect(value(wrapper, '[name="name"]')).toBe('Nature')
        await wrapper.get('[name="name"]').setValue('Nature sauvage')
        expect(value(wrapper, '[name="slug"]')).toBe('nature')
        await submitForm(wrapper)

        expect(session.request).toHaveBeenLastCalledWith('/api/categories/1', {
            method: 'PATCH',
            body: { name: 'Nature sauvage', slug: 'nature' },
            headers: { 'Content-Type': 'application/merge-patch+json' },
        })
        expect(wrapper.get('[role="status"]').text()).toBe('Catégorie « Nature sauvage » modifiée.')
    })

    it('CT-CF-72 · a category in use: the refusal of the API is shown in the dialog, which stays open', async () => {
        const wrapper = await page()
        const refusal = 'Cette catégorie est encore utilisée par 6 photos et 1 album : déplacez-les avant de la supprimer.'
        session.request.mockRejectedValueOnce(httpError(409, { detail: refusal }))

        await button(wrapper, 'Supprimer la catégorie Spectacle').trigger('click')
        await flushPromises()
        await dialogButton(wrapper, 'Supprimer').trigger('click')
        await flushPromises()

        expect(session.request).toHaveBeenLastCalledWith('/api/categories/2', { method: 'DELETE' })
        expect(wrapper.get('dialog [role="alert"]').text()).toBe(refusal)
        expect(wrapper.findAll('tbody th').map(cell => cell.text())).toEqual(['Nature', 'Spectacle'])
    })

    it('CT-CF-72 · an unused category disappears and the announcement takes the focus', async () => {
        const wrapper = await page()
        session.request.mockResolvedValueOnce(null)

        await button(wrapper, 'Supprimer la catégorie Nature').trigger('click')
        await flushPromises()
        await dialogButton(wrapper, 'Supprimer').trigger('click')
        await flushPromises()

        expect(wrapper.find('dialog').exists()).toBe(false)
        expect(wrapper.findAll('tbody th').map(cell => cell.text())).toEqual(['Spectacle'])
        const status = wrapper.get('[role="status"]')
        expect(status.text()).toBe('Catégorie « Nature » supprimée.')
        expect(document.activeElement).toBe(status.element)
    })
})

describe('Album form', () => {
    const CATEGORIES = [category(1, 'Spectacle', 'spectacle'), category(2, 'Voiture', 'voiture')]
    const LIBRARY = [photo(1), photo(2), photo(3, { visible: false })]

    /** Answers the three requests of the form: categories, library, album. */
    function api(current: Album | null) {
        session.request.mockImplementation(async (path: string, options?: { method?: string, body?: Record<string, unknown> }) => {
            if (options?.method) {
                return { ...(current ?? album()), ...options.body, title: options.body!.title }
            }
            if (path === '/api/categories') {
                return collection(CATEGORIES)
            }
            if (path.startsWith('/api/photos')) {
                return collection(LIBRARY)
            }

            return current
        })
    }

    async function submitForm(wrapper: Wrapper) {
        await wrapper.get('form').trigger('submit')
        await flushPromises()
    }

    const checkbox = (wrapper: Wrapper, n: number) => wrapper.get(`input[type="checkbox"][value="/api/photos/${n}"]`)
    const coverOptions = (wrapper: Wrapper) => wrapper.get('[name="coverPhoto"]').findAll('option').map(option => option.text())

    it('CT-CF-74 · title, slug and category are required, checked before any request, focus on the title', async () => {
        api(null)
        const wrapper = await mount(AlbumFormPage, '/admin/albums/new')
        const loads = session.request.mock.calls.length

        await submitForm(wrapper)

        expect(errors(wrapper)).toEqual([
            'Indiquez le titre de l\'album.',
            'Indiquez le slug.',
            'Un album doit appartenir à une catégorie.',
        ])
        expect(document.activeElement).toBe(wrapper.get('[name="title"]').element)
        expect(session.request).toHaveBeenCalledTimes(loads)
    })

    it('CT-CF-74 · a 422 of the API lands under its field', async () => {
        api(null)
        const wrapper = await mount(AlbumFormPage, '/admin/albums/new')
        await wrapper.get('[name="title"]').setValue('Nogaro 2024')
        await wrapper.get('[name="category"]').setValue('/api/categories/2')
        session.request.mockRejectedValueOnce(httpError(422, {
            violations: [{ propertyPath: 'slug', message: 'Ce slug est déjà utilisé par un autre album.' }],
        }))

        await submitForm(wrapper)

        expect(errors(wrapper)).toEqual(['Ce slug est déjà utilisé par un autre album.'])
        expect(document.activeElement).toBe(wrapper.get('[name="slug"]').element)
    })

    it('CT-CF-75 · the picker offers the whole library, hidden photos marked, and a creation sends the selection', async () => {
        api(null)
        const wrapper = await mount(AlbumFormPage, '/admin/albums/new')

        expect(session.request).toHaveBeenCalledWith('/api/photos?itemsPerPage=60')
        const labels = wrapper.findAll('fieldset li').map(item => text(item))
        expect(labels).toEqual(['Photographie 1', 'Photographie 2', 'Photographie 3 masquée'])

        await wrapper.get('[name="title"]').setValue('Été 2025')
        await wrapper.get('[name="category"]').setValue('/api/categories/1')
        await checkbox(wrapper, 2).setValue(true)
        await checkbox(wrapper, 3).setValue(true)
        await wrapper.get('[name="coverPhoto"]').setValue('/api/photos/3')
        await submitForm(wrapper)

        expect(methodCalls('POST')).toEqual([['/api/albums', {
            method: 'POST',
            headers: { 'Content-Type': 'application/ld+json' },
            body: {
                title: 'Été 2025',
                slug: 'ete-2025',
                description: null,
                category: '/api/categories/1',
                visible: true,
                photos: ['/api/photos/2', '/api/photos/3'],
                coverPhoto: '/api/photos/3',
            },
        }]])
        expect(useState('admin-albums-notice').value).toBe('Album « Été 2025 » créé.')
    })

    it('CT-CF-75 · on edition, the full selection is sent: one photo removed, one added, the others kept', async () => {
        api(album({ photos: [photo(1), photo(2)], coverPhoto: photo(2), category: CATEGORIES[0] }))
        const wrapper = await mount(AlbumFormPage, '/admin/albums/5')

        expect(value(wrapper, '[name="slug"]')).toBe('puy-du-fou-2024')
        await wrapper.get('[name="title"]').setValue('Puy du Fou, été 2024')
        expect(value(wrapper, '[name="slug"]')).toBe('puy-du-fou-2024')

        await checkbox(wrapper, 1).setValue(false)
        await checkbox(wrapper, 3).setValue(true)
        await submitForm(wrapper)

        const [path, options] = methodCalls('PATCH')[0]!
        expect(path).toBe('/api/albums/5')
        expect(options.headers).toEqual({ 'Content-Type': 'application/merge-patch+json' })
        expect(options.body.photos).toEqual(['/api/photos/2', '/api/photos/3'])
        expect(options.body.coverPhoto).toBe('/api/photos/2')
    })

    it('CT-CF-75 · the cover menu only lists the selected photos, and loses the cover taken out of the album', async () => {
        api(album({ photos: [photo(1), photo(2)], coverPhoto: photo(2), category: CATEGORIES[0] }))
        const wrapper = await mount(AlbumFormPage, '/admin/albums/5')

        expect(coverOptions(wrapper)).toEqual(['Aucune : la première photo de l\'album', 'Photographie 1', 'Photographie 2'])
        expect(value(wrapper, '[name="coverPhoto"]')).toBe('/api/photos/2')

        await checkbox(wrapper, 2).setValue(false)

        expect(coverOptions(wrapper)).toEqual(['Aucune : la première photo de l\'album', 'Photographie 1'])
        expect(value(wrapper, '[name="coverPhoto"]')).toBe('')

        await submitForm(wrapper)
        expect(methodCalls('PATCH')[0]![1].body).toMatchObject({ photos: ['/api/photos/1'], coverPhoto: null })
    })
})

describe('Album list', () => {
    it('CT-CF-76 · hidden albums are listed with their badge', async () => {
        session.request.mockResolvedValueOnce(collection([album(), album({ '@id': '/api/albums/6', id: 6, title: 'Brouillon', visible: false })]))
        const wrapper = await mount(AlbumListPage, '/admin/albums')

        expect(session.request).toHaveBeenCalledWith('/api/albums?itemsPerPage=60')
        expect(wrapper.findAll('tbody tr').map(row => [row.get('th span').text(), row.get('.badge').text()]))
            .toEqual([['Puy du Fou 2024', 'Visible'], ['Brouillon', 'Masqué']])
    })

    it('CT-CF-76 · the announcement of a save made on the form takes the focus', async () => {
        useState('admin-albums-notice').value = 'Album « Puy du Fou 2024 » enregistré.'
        session.request.mockResolvedValueOnce(collection([album()]))
        const wrapper = await mount(AlbumListPage, '/admin/albums')

        const status = wrapper.get('[role="status"]')
        expect(status.text()).toBe('Album « Puy du Fou 2024 » enregistré.')
        expect(document.activeElement).toBe(status.element)
    })

    it('CT-CF-76 · deleting an album says that its photos are kept', async () => {
        session.request.mockResolvedValueOnce(collection([album()]))
        const wrapper = await mount(AlbumListPage, '/admin/albums')
        session.request.mockResolvedValueOnce(null)

        await button(wrapper, 'Supprimer l\'album Puy du Fou 2024').trigger('click')
        await flushPromises()
        expect(wrapper.get('dialog').text()).toContain('Ses photos ne sont pas supprimées')
        await dialogButton(wrapper, 'Supprimer l\'album').trigger('click')
        await flushPromises()

        expect(session.request).toHaveBeenLastCalledWith('/api/albums/5', { method: 'DELETE' })
        const status = wrapper.get('[role="status"]')
        expect(status.text()).toBe('Album « Puy du Fou 2024 » supprimé. Ses photos restent dans la photothèque.')
        expect(document.activeElement).toBe(status.element)
    })
})
