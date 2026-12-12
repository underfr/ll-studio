import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import AppField from '~/components/AppField.vue'

/**
 * Form field, business rule RG-ADM-11.
 */
const mounted: Array<{ unmount: () => void }> = []

afterEach(() => {
    mounted.splice(0).forEach(wrapper => wrapper.unmount())
})

async function field(props: Record<string, unknown> = {}) {
    const wrapper = await mountSuspended(AppField, {
        props: { modelValue: '', label: 'Adresse e-mail', type: 'email', ...props },
        attrs: { name: 'email', autocomplete: 'username' },
    })
    mounted.push(wrapper)

    return wrapper
}

describe('AppField', () => {
    it('CT-CF-50 · the label is tied to the input, which receives the forwarded attributes', async () => {
        const wrapper = await field()
        const input = wrapper.get('input')

        expect(wrapper.get('label').text()).toBe('Adresse e-mail')
        expect(wrapper.get('label').attributes('for')).toBe(input.attributes('id'))
        expect(input.attributes('type')).toBe('email')
        expect(input.attributes('name')).toBe('email')
        expect(input.attributes('autocomplete')).toBe('username')
        expect(wrapper.get('.field').attributes('name')).toBeUndefined()
        expect(input.attributes('aria-invalid')).toBeUndefined()
    })

    it('CT-CF-50 · typing updates the bound value', async () => {
        const wrapper = await field()

        await wrapper.get('input').setValue('admin@ll-studio.test')

        expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['admin@ll-studio.test'])
    })

    it('CT-CF-50 · in error, the input is marked invalid and tied to its message', async () => {
        const wrapper = await field({ error: 'Indiquez votre adresse e-mail.' })
        const input = wrapper.get('input')
        const message = wrapper.get('.field__error')

        expect(wrapper.get('.field').classes()).toContain('field--error')
        expect(input.attributes('aria-invalid')).toBe('true')
        expect(input.attributes('aria-describedby')).toBe(message.attributes('id'))
        expect(message.text()).toBe('Indiquez votre adresse e-mail.')
    })
})
