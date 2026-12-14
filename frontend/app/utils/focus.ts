/**
 * Focus management for panels and modal windows: public mobile menu, back
 * office panel, lightbox, back office dialogs.
 */

/**
 * Moves the focus to an element as soon as it becomes visible.
 *
 * daisyUI only makes its panels visible after a short transition delay: a
 * focus given earlier would target an element that is still hidden and
 * would have no effect.
 *
 * @param element element to focus; nothing happens when it is missing
 * @param attempts number of animation frames to wait at most
 */
export function focusWhenVisible(element: HTMLElement | null | undefined, attempts = 30): void {
    if (!element || attempts === 0) {
        return
    }

    // Without checkVisibility (older browsers), focus is attempted at once.
    if (typeof element.checkVisibility !== 'function' || element.checkVisibility({ visibilityProperty: true })) {
        element.focus()

        return
    }

    requestAnimationFrame(() => focusWhenVisible(element, attempts - 1))
}

/**
 * Keeps Tab and Shift+Tab inside a container: after the last focusable
 * element comes the first one, and the other way round. Making the rest of
 * the page inert is not enough: the focus would then leave for the browser
 * interface instead of looping.
 *
 * @param event keydown event; anything other than Tab is ignored
 * @param container element whose links, enabled buttons and enabled form
 *                  fields hold the focus
 */
export function trapFocus(event: KeyboardEvent, container: HTMLElement | null): void {
    if (event.key !== 'Tab' || !container) {
        return
    }

    const focusables = container.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])',
    )

    if (focusables.length === 0) {
        return
    }

    const first = focusables[0]!
    const last = focusables[focusables.length - 1]!

    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
    }
    else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
    }
}
