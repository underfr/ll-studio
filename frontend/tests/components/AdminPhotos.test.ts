import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminPhotoForm from '~/components/AdminPhotoForm.vue'
import EditPhotoPage from '~/pages/admin/photos/[id].vue'
import PhotoListPage from '~/pages/admin/photos/index.vue'
import NewPhotoPage from '~/pages/admin/photos/new.vue'
import type { Photo } from '~/types/api'
import { category, collection, photo } from '../support/data'

/**
 * Back office photo screens, business rules RG-BPH-01 to RG-BPH-07.
 *
 * The session and the category list are test doubles; the decoding of an
 * image is replaced too, since the test browser cannot decode one. The real
 * upload against the API is covered by CT-E2E-20.
 */
const { session, imageSize } = vi.hoisted(() => ({
    session: {
        request: vi.fn(),
        restore: vi.fn(),
        isAdmin: { value: true },
    },
    imageSize: vi.fn(),
}))

const CATEGORIES = [category('Divers', 'divers'), { ...category('Spectacle'), '@id': '/api/categories/spectacle-id' }]

mockNuxtImport('useSession', () => () => session)
mockNuxtImport('useCategories', () => () => ({ data: ref(collection(CATEGORIES)), pending: ref(false), error: ref(null) }))
mockNuxtImport('readImageSize', () => imageSize)

const mounted: Array<{ unmount: () => void }> = []

beforeEach(() => {
    session.request.mockReset()
    session.restore.mockReset().mockResolvedValue(true)
    imageSize.mockReset().mockResolvedValue({ width: 1800, height: 1200 })
    clearNuxtState()
    // The URL of Node only takes its own Blob, not the File of the test browser.
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview')
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined)
})

afterEach(() => {
    mounted.splice(0).forEach(wrapper => wrapper.unmount())
    vi.mocked(URL.createObjectURL).mockRestore()
    vi.mocked(URL.revokeObjectURL).mockRestore()
})

async function mount<T>(component: T, route: string, props: Record<string, unknown> = {}) {
    const wrapper = await mountSuspended(component as never, { route, props, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    return wrapper
}

type Wrapper = Awaited<ReturnType<typeof mount>>

function httpError(statusCode: number, data: unknown = {}) {
    return Object.assign(new Error(`HTTP ${statusCode}`), { statusCode, data })
}

/** File of the given type and weight, without allocating its bytes. */
function imageFile(type = 'image/jpeg', size = 1_234_567, name = 'concert.jpg'): File {
    const file = new File(['x'], name, { type })
    Object.defineProperty(file, 'size', { value: size })

    return file
}

async function chooseFile(wrapper: Wrapper, file: File) {
    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
    await flushPromises()
}

async function fillFields(wrapper: Wrapper, values: { title?: string, alt?: string, category?: string, description?: string }) {
    for (const [name, value] of Object.entries(values)) {
        await wrapper.get(`[name="${name}"]`).setValue(value)
    }
}

async function submit(wrapper: Wrapper) {
    await wrapper.get('form.photo-form').trigger('submit')
    await flushPromises()
}

const errors = (wrapper: Wrapper) => wrapper.findAll('.field__error').map(error => error.text())
const value = (wrapper: Wrapper, name: string) => (wrapper.get(`[name="${name}"]`).element as HTMLInputElement).value

describe('Photo form', () => {
    it('CT-CF-60 · an empty upload flags the file, title, alternative text and category, and focuses the file', async () => {
        const wrapper = await mount(AdminPhotoForm, '/admin/photos/new')

        await submit(wrapper)

        expect(errors(wrapper)).toEqual([
            'Choisissez le fichier de la photo.',
            'Indiquez le titre de la photo.',
            'Le texte alternatif est obligatoire pour l\'accessibilité.',
            'Choisissez une catégorie.',
        ])
        expect(document.activeElement).toBe(wrapper.get('input[type="file"]').element)
        expect(session.request).not.toHaveBeenCalled()
    })

    it('CT-CF-60 · a refused file is flagged as soon as it is chosen, and nothing is sent', async () => {
        const wrapper = await mount(AdminPhotoForm, '/admin/photos/new')

        await chooseFile(wrapper, imageFile('image/gif', 50_000, 'anim.gif'))

        const fileInput = wrapper.get('input[type="file"]')
        expect(errors(wrapper)).toEqual(['Format non accepté. Formats autorisés : JPEG, PNG et WebP.'])
        expect(fileInput.attributes('aria-invalid')).toBe('true')
        expect(fileInput.attributes('aria-describedby')).toContain(wrapper.get('.field__error').attributes('id'))

        await fillFields(wrapper, { title: 'Animation', alt: 'Une animation.', category: '/api/categories/divers' })
        await submit(wrapper)

        expect(session.request).not.toHaveBeenCalled()
        expect(document.activeElement).toBe(fileInput.element)
    })

    it('CT-CF-60 · an image under 800 px wide is refused with its width', async () => {
        imageSize.mockResolvedValue({ width: 640, height: 480 })
        const wrapper = await mount(AdminPhotoForm, '/admin/photos/new')

        await chooseFile(wrapper, imageFile())

        expect(errors(wrapper)).toEqual(['L\'image fait 640 px de large, le minimum est 800 px.'])
    })

    it('CT-CF-61 · a 422 of the API lands under its field, focused, and the alert says nothing was saved', async () => {
        session.request.mockRejectedValue(httpError(422, {
            violations: [{ propertyPath: 'title', message: 'Cette chaîne est trop longue. Elle doit contenir au maximum 120 caractères.' }],
        }))
        const wrapper = await mount(AdminPhotoForm, '/admin/photos/new')
        await chooseFile(wrapper, imageFile())
        await fillFields(wrapper, { title: 'Titre', alt: 'Texte', category: '/api/categories/divers' })

        await submit(wrapper)

        expect(errors(wrapper)).toEqual(['Cette chaîne est trop longue. Elle doit contenir au maximum 120 caractères.'])
        expect(document.activeElement).toBe(wrapper.get('[name="title"]').element)
        expect(wrapper.get('[role="alert"]').text()).toBe('La photo n\'a pas été enregistrée : corrigez les champs signalés.')
    })

    it('CT-CF-61 · a violation on another property, then any other error, goes to the alert above the form', async () => {
        const wrapper = await mount(AdminPhotoForm, '/admin/photos/new')
        await chooseFile(wrapper, imageFile())
        await fillFields(wrapper, { title: 'Titre', alt: 'Texte', category: '/api/categories/divers' })

        session.request.mockRejectedValueOnce(httpError(422, { violations: [{ propertyPath: 'owner', message: 'Auteur invalide.' }] }))
        await submit(wrapper)
        expect(wrapper.get('[role="alert"]').text()).toBe('Auteur invalide.')
        expect(errors(wrapper)).toEqual([])

        session.request.mockRejectedValueOnce(httpError(500, { detail: 'Erreur interne.' }))
        await submit(wrapper)
        expect(wrapper.get('[role="alert"]').text()).toBe('Erreur interne.')
    })
})

describe('Photo upload page', () => {
    it('CT-CF-62 · a valid file shows its preview with its name, dimensions and weight', async () => {
        const wrapper = await mount(NewPhotoPage, '/admin/photos/new')

        await chooseFile(wrapper, imageFile())

        expect(errors(wrapper)).toEqual([])
        expect(wrapper.get('img[alt="Aperçu de l\'image choisie"]').exists()).toBe(true)
        expect(wrapper.get('figcaption').text()).toBe('concert.jpg, 1800 × 1200 px, 1,2 Mo')
    })

    it('CT-CF-62 · the upload sends the file and the fields in multipart, then confirms and empties the form', async () => {
        session.request.mockImplementation(async () => photo(40, { title: '2024' }))
        const wrapper = await mount(NewPhotoPage, '/admin/photos/new')
        const file = imageFile()

        expect((wrapper.get('[name="visible"]').element as HTMLInputElement).checked).toBe(true)
        await chooseFile(wrapper, file)
        await fillFields(wrapper, { title: '2024', alt: 'Scène éclairée en bleu.', category: '/api/categories/spectacle-id' })
        await wrapper.get('[name="visible"]').setValue(false)
        await submit(wrapper)

        expect(session.request).toHaveBeenCalledOnce()
        const [path, options] = session.request.mock.calls[0]!
        expect(path).toBe('/api/photos')
        expect(options.method).toBe('POST')
        const body = options.body as FormData
        // FormData stores a copy of the file.
        expect(body.get('imageFile')).toMatchObject({ name: file.name, type: file.type })
        expect(body.get('title')).toContain('2024')
        expect(body.get('category')).toContain('/api/categories/spectacle-id')
        expect(body.get('visible')).toContain('false')
        expect(body.has('description')).toBe(false)

        const confirmation = wrapper.get('.alert-success')
        expect(confirmation.text()).toBe('La photo « 2024 » a été ajoutée. Vous pouvez en ajouter une autre.')
        expect(document.activeElement).toBe(confirmation.element)
        expect(value(wrapper, 'title')).toBe('')
        expect(value(wrapper, 'alt')).toBe('')
        expect(wrapper.find('figcaption').exists()).toBe(false)
    })
})

describe('Photo edition page', () => {
    const existing: Photo = photo(12, { visible: false, category: CATEGORIES[1] })

    it('CT-CF-63 · the photo opens filled in, with its image and without a file field', async () => {
        session.request.mockResolvedValue(existing)
        const wrapper = await mount(EditPhotoPage, '/admin/photos/12')

        expect(session.request).toHaveBeenCalledWith('/api/photos/12')
        expect(wrapper.get('h1').text()).toBe('Modifier « Photographie 12 »')
        expect(value(wrapper, 'title')).toBe('Photographie 12')
        expect(value(wrapper, 'alt')).toBe('Texte alternatif 12')
        expect(value(wrapper, 'description')).toBe('Description 12')
        expect(value(wrapper, 'category')).toBe('/api/categories/spectacle-id')
        expect((wrapper.get('[name="visible"]').element as HTMLInputElement).checked).toBe(false)
        expect(wrapper.find('input[type="file"]').exists()).toBe(false)
        expect(wrapper.get('figcaption').text()).toContain('photo-12.jpg')
    })

    it('CT-CF-63 · saving sends a merge patch, an emptied description as null, then confirms', async () => {
        session.request.mockResolvedValueOnce(existing)
        const wrapper = await mount(EditPhotoPage, '/admin/photos/12')
        session.request.mockResolvedValueOnce({ ...existing, title: 'Nouveau titre', description: null, category: CATEGORIES[0] })

        await fillFields(wrapper, { title: '  Nouveau titre ', description: '   ', category: '/api/categories/divers' })
        await submit(wrapper)

        expect(session.request).toHaveBeenLastCalledWith('/api/photos/12', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/merge-patch+json' },
            body: {
                title: 'Nouveau titre',
                alt: 'Texte alternatif 12',
                description: null,
                category: '/api/categories/divers',
                visible: false,
            },
        })
        const confirmation = wrapper.get('.alert-success')
        expect(confirmation.text()).toBe('Les modifications ont été enregistrées.')
        expect(document.activeElement).toBe(confirmation.element)
        expect(wrapper.get('h1').text()).toBe('Modifier « Nouveau titre »')
    })

    it('CT-CF-63 · an emptied alternative text is refused before any request', async () => {
        session.request.mockResolvedValueOnce(existing)
        const wrapper = await mount(EditPhotoPage, '/admin/photos/12')

        await fillFields(wrapper, { alt: ' ' })
        await submit(wrapper)

        expect(errors(wrapper)).toEqual(['Le texte alternatif est obligatoire pour l\'accessibilité.'])
        expect(session.request).toHaveBeenCalledOnce()
    })

    it('CT-CF-63 · an unknown photo shows the not-found message', async () => {
        session.request.mockRejectedValue(httpError(404))
        const wrapper = await mount(EditPhotoPage, '/admin/photos/999')

        expect(wrapper.get('[role="alert"]').text()).toBe('Cette photo n\'existe pas ou a été supprimée.')
        expect(wrapper.find('form').exists()).toBe(false)
    })
})

describe('Photo list', () => {
    /** Collection of the API: 30 photos in all, of which this page. */
    function page(members: Photo[], total = members.length) {
        return collection(members, total)
    }

    const rows = (wrapper: Wrapper) => wrapper.findAll('tbody tr').map(row => ({
        title: row.get('th').text(),
        badge: row.get('.badge').text(),
        alt: row.get('img').attributes('alt'),
    }))

    const button = (wrapper: Wrapper, name: string) => wrapper.findAll('button').find(item => item.text().replace(/\s+/g, ' ') === name)!

    it('CT-CF-64 · the filters and the page of the URL are sent to the API, hidden photos are listed with their badge', async () => {
        session.request.mockResolvedValue(page([photo(1, { visible: true }), photo(2, { visible: false })], 30))
        const wrapper = await mount(PhotoListPage, '/admin/photos?title=nuit&category=spectacle&visible=false&page=2')

        expect(session.request).toHaveBeenCalledWith('/api/photos', {
            query: { page: 2, itemsPerPage: 24, title: 'nuit', 'category.slug': 'spectacle', visible: 'false' },
        })
        expect(rows(wrapper)).toEqual([
            { title: 'Photographie 1', badge: 'Publiée', alt: 'Texte alternatif 1' },
            { title: 'Photographie 2', badge: 'Masquée', alt: 'Texte alternatif 2' },
        ])
        expect(wrapper.get('[aria-live="polite"]').text()).toBe('30 photos pour ces filtres, page 2 sur 2')

        const previous = wrapper.get('nav[aria-label="Pages de la liste"]').findAll('a').find(link => link.text() === 'Page précédente')!
        expect(previous.attributes('href')).toBe('/admin/photos?title=nuit&category=spectacle&visible=false')
        expect(wrapper.findAll('a').find(link => link.text() === 'Tout afficher')!.attributes('href')).toBe('/admin/photos')
    })

    it('CT-CF-64 · the filters are applied on submit and go back to the first page', async () => {
        session.request.mockResolvedValue(page([photo(1)], 30))
        const wrapper = await mount(PhotoListPage, '/admin/photos?visible=false&page=2')

        await wrapper.get('[name="title"]').setValue('  aurore ')
        await wrapper.get('#filter-category').setValue('divers')
        expect(session.request).toHaveBeenCalledOnce()

        await wrapper.get('form[role="search"]').trigger('submit')
        await vi.waitFor(() => expect(useRouter().currentRoute.value.query).toEqual({ title: 'aurore', category: 'divers', visible: 'false' }))
    })

    it('CT-CF-65 · hiding a photo sends a merge patch of "visible" alone and switches the row in place', async () => {
        session.request.mockResolvedValueOnce(page([photo(1, { visible: true })]))
        const wrapper = await mount(PhotoListPage, '/admin/photos')
        session.request.mockResolvedValueOnce(photo(1, { visible: false }))

        const toggle = button(wrapper, 'Masquer « Photographie 1 »')
        ;(toggle.element as HTMLButtonElement).focus()
        await toggle.trigger('click')
        await flushPromises()

        expect(session.request).toHaveBeenLastCalledWith('/api/photos/1', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/merge-patch+json' },
            body: { visible: false },
        })
        expect(rows(wrapper)[0]!.badge).toBe('Masquée')
        expect(toggle.text().replace(/\s+/g, ' ')).toBe('Publier « Photographie 1 »')
        expect(document.activeElement).toBe(toggle.element)
        expect(wrapper.get('[role="status"]').text()).toBe('« Photographie 1 » est masquée du site.')
    })

    it('CT-CF-65 · publishing a hidden photo announces it', async () => {
        session.request.mockResolvedValueOnce(page([photo(1, { visible: false })]))
        const wrapper = await mount(PhotoListPage, '/admin/photos')
        session.request.mockResolvedValueOnce(photo(1, { visible: true }))

        await button(wrapper, 'Publier « Photographie 1 »').trigger('click')
        await flushPromises()

        expect(session.request.mock.calls.at(-1)![1].body).toEqual({ visible: true })
        expect(wrapper.get('[role="status"]').text()).toBe('« Photographie 1 » est publiée sur le site.')
    })

    it('CT-CF-66 · cancelling the confirmation deletes nothing', async () => {
        session.request.mockResolvedValue(page([photo(1)]))
        const wrapper = await mount(PhotoListPage, '/admin/photos')

        await button(wrapper, 'Supprimer « Photographie 1 »').trigger('click')
        await flushPromises()
        const dialog = wrapper.get('dialog').element as HTMLDialogElement
        expect(dialog.open).toBe(true)
        expect(dialog.textContent).toContain('« Photographie 1 » sera retirée du site et de ses albums, et son fichier effacé.')

        await wrapper.findAll('dialog button').find(item => item.text() === 'Annuler')!.trigger('click')
        await flushPromises()

        expect(dialog.open).toBe(false)
        expect(session.request.mock.calls.filter(([, options]) => options?.method === 'DELETE')).toEqual([])
    })

    it('CT-CF-66 · confirming deletes the photo, reloads the list and focuses the message', async () => {
        session.request.mockResolvedValueOnce(page([photo(1), photo(2)]))
        const wrapper = await mount(PhotoListPage, '/admin/photos')
        session.request.mockResolvedValueOnce(null).mockResolvedValueOnce(page([photo(2)]))

        await button(wrapper, 'Supprimer « Photographie 1 »').trigger('click')
        await flushPromises()
        await wrapper.findAll('dialog button').find(item => item.text() === 'Supprimer définitivement')!.trigger('click')
        await flushPromises()

        expect(session.request).toHaveBeenCalledWith('/api/photos/1', { method: 'DELETE' })
        expect((wrapper.get('dialog').element as HTMLDialogElement).open).toBe(false)
        expect(rows(wrapper).map(row => row.title)).toEqual(['Photographie 2'])
        const message = wrapper.get('[role="status"] p')
        expect(message.text()).toBe('« Photographie 1 » a été supprimée.')
        expect(document.activeElement).toBe(message.element)
    })

    it('CT-CF-66 · deleting the last photo of a page shows the previous page', async () => {
        session.request.mockResolvedValueOnce(page([photo(25)], 25))
        const wrapper = await mount(PhotoListPage, '/admin/photos?page=2')
        session.request.mockResolvedValue(page([photo(1)], 24))

        await button(wrapper, 'Supprimer « Photographie 25 »').trigger('click')
        await flushPromises()
        await wrapper.findAll('dialog button').find(item => item.text() === 'Supprimer définitivement')!.trigger('click')

        await vi.waitFor(() => expect(useRouter().currentRoute.value.query).toEqual({}))
    })

    it('CT-CF-66 · a failure is shown inside the dialog, which stays open', async () => {
        session.request.mockResolvedValueOnce(page([photo(1)]))
        const wrapper = await mount(PhotoListPage, '/admin/photos')
        session.request.mockRejectedValueOnce(httpError(500, { detail: 'Le fichier n\'a pas pu être effacé.' }))

        await button(wrapper, 'Supprimer « Photographie 1 »').trigger('click')
        await flushPromises()
        await wrapper.findAll('dialog button').find(item => item.text() === 'Supprimer définitivement')!.trigger('click')
        await flushPromises()

        expect((wrapper.get('dialog').element as HTMLDialogElement).open).toBe(true)
        expect(wrapper.get('dialog [role="alert"]').text()).toBe('Le fichier n\'a pas pu être effacé.')
        expect(rows(wrapper)).toHaveLength(1)
    })
})
