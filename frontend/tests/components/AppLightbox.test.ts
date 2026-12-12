import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppLightbox from '~/components/AppLightbox.vue'
import type { Photo } from '~/types/api'
import { photo, photos } from '../support/data'

/**
 * Full-screen lightbox, business rules RG-LBX.
 *
 * Since #68, it is a native <dialog> opened by showModal(). Scroll locking
 * comes from the daisyUI stylesheet, which this environment does not apply:
 * it is checked end to end (CT-E2E-08).
 */
const mounted: Array<{ unmount: () => void }> = []
const added: HTMLElement[] = []

async function mount(list: Photo[], index: number | null = null) {
    const wrapper = await mountSuspended(AppLightbox, {
        props: {
            'photos': list,
            index,
            'onUpdate:index': (value: number | null) => wrapper.setProps({ index: value }),
        },
        attachTo: document.body,
    })
    mounted.push(wrapper)

    return wrapper
}

async function openAt(wrapper: Awaited<ReturnType<typeof mount>>, index: number) {
    await wrapper.setProps({ index })
    await flushPromises()
}

const dialog = () => document.body.querySelector<HTMLDialogElement>('dialog.lightbox')
const button = (label: string) => document.body.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
const counter = () => document.body.querySelector('.lightbox__counter')?.textContent?.trim()

function press(key: string, withShift = false) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey: withShift, bubbles: true }))
}

// Unmount cleanly: emptying document.body would tear out the DOM of
// components that Vue still believes are mounted.
afterEach(() => {
    mounted.splice(0).forEach(wrapper => wrapper.unmount())
    added.splice(0).forEach(element => element.remove())
    vi.unstubAllGlobals()
})

describe('AppLightbox', () => {
    it('CT-CF-01 · shows the chosen photo, its caption, the counter and an accessible dialog', async () => {
        await mount(photos(5), 1)

        const lightbox = dialog()!
        // Implicit "dialog" role of the element, opened as modal.
        expect(lightbox.tagName).toBe('DIALOG')
        expect(lightbox.open).toBe(true)
        expect(lightbox.getAttribute('aria-modal')).toBe('true')
        expect(lightbox.getAttribute('aria-label')).toBe('Photographie : Photographie 2')

        const image = lightbox.querySelector('img')!
        expect(image.getAttribute('src')).toContain('/uploads/photos/photo-2.jpg')
        expect(image.getAttribute('alt')).toBe('Texte alternatif 2')
        expect(lightbox.textContent).toContain('Spectacle')
        expect(lightbox.textContent).toContain('Description 2')
        expect(counter()).toBe('2 / 5')
    })

    it('CT-CF-02 · navigation wraps around, with the buttons as with the keyboard', async () => {
        const wrapper = await mount(photos(5), 4)

        button('Photographie suivante')!.click()
        await flushPromises()
        expect(wrapper.props('index')).toBe(0)

        button('Photographie précédente')!.click()
        await flushPromises()
        expect(wrapper.props('index')).toBe(4)

        press('ArrowRight')
        await flushPromises()
        expect(wrapper.props('index')).toBe(0)

        press('ArrowLeft')
        await flushPromises()
        expect(wrapper.props('index')).toBe(4)
    })

    it('CT-CF-03 · a single photo, no navigation button', async () => {
        await mount([photo(1)], 0)

        expect(button('Photographie suivante')).toBeNull()
        expect(button('Photographie précédente')).toBeNull()
    })

    it('CT-CF-04 · Escape and a click on the backdrop close it, not a click on the photo, the caption or an arrow', async () => {
        const wrapper = await mount(photos(3), 0)

        const targets: Array<[string, () => HTMLElement]> = [
            ['the photo', () => document.body.querySelector<HTMLElement>('.lightbox__photo')!],
            ['the caption', () => document.body.querySelector<HTMLElement>('.lightbox__caption')!],
            ['an arrow', () => button('Photographie suivante')!],
        ]

        for (const [target, element] of targets) {
            element().click()
            await flushPromises()
            expect(wrapper.props('index'), target).not.toBeNull()
        }

        // The backdrop is the dialog itself, all around the stage.
        dialog()!.click()
        await flushPromises()
        expect(wrapper.props('index')).toBeNull()

        await openAt(wrapper, 0)
        press('Escape')
        await flushPromises()
        expect(wrapper.props('index')).toBeNull()
    })

    it('CT-CF-05 · focus goes to the close button, stays trapped, then returns to where it started', async () => {
        const trigger = document.createElement('button')
        document.body.appendChild(trigger)
        added.push(trigger)
        trigger.focus()

        const wrapper = await mount(photos(3))
        await openAt(wrapper, 0)

        const closeButton = button('Fermer la visionneuse')!
        const nextButton = button('Photographie suivante')!
        expect(document.activeElement).toBe(closeButton)
        expect(dialog()!.open).toBe(true)

        // Tab on the last button goes back to the first one, Shift+Tab on the
        // first one goes to the last one.
        nextButton.focus()
        press('Tab')
        expect(document.activeElement).toBe(closeButton)
        press('Tab', true)
        expect(document.activeElement).toBe(nextButton)

        press('Escape')
        await flushPromises()
        expect(document.activeElement).toBe(trigger)
        expect(dialog()).toBeNull()
    })

    it('CT-CF-06 · preloads both neighbours of the displayed photo', async () => {
        const sources: string[] = []
        vi.stubGlobal('Image', class {
            set src(value: string) {
                sources.push(value)
            }
        })

        const wrapper = await mount(photos(3))
        await openAt(wrapper, 0)

        expect(sources.some(source => source.endsWith('/photo-3.jpg'))).toBe(true)
        expect(sources.some(source => source.endsWith('/photo-2.jpg'))).toBe(true)
    })

    it('CT-CF-07 · without a category or a description, neither is displayed', async () => {
        await mount([photo(1, { category: undefined, description: undefined })], 0)

        expect(document.body.querySelector('.lightbox__category')).toBeNull()
        expect(document.body.querySelector('.lightbox__description')).toBeNull()
    })
})
