<script setup lang="ts">
/**
 * Form field: label, input and error message.
 *
 * Built on the daisyUI "fieldset" and "input" components. The "field"
 * classes stay as hooks for the tests.
 *
 * The default daisyUI border, ink at 20%, only reaches 1.5:1 on cream: it is
 * hard to see where to click. It goes up to 50%, that is 3.5:1 (at least 3:1
 * for an interface component, issue #33). In error, the input-error class
 * takes over with the error color.
 *
 * Undeclared attributes (name, inputmode, autofocus...) are passed to the
 * input itself rather than to the wrapper: that is what password managers
 * and assistive technologies target.
 *
 * With `rows`, the field becomes a multi-line textarea (contact message,
 * descriptions), with the same label, border and error handling.
 *
 * Exposes `focus()`, so that a form can move the focus to its first invalid
 * field.
 */
defineOptions({ inheritAttrs: false })

/** Value of the input, bound with v-model. */
const value = defineModel<string>({ required: true })

withDefaults(defineProps<{
    /** Visible label, also the accessible name of the input. */
    label: string
    /** HTML input type; drives the mobile keyboard and password managers. */
    type?: 'text' | 'email' | 'password' | 'search' | 'tel' | 'url'
    /** Help text shown under the label and read with the input. */
    hint?: string
    /** Error message. Its presence alone puts the field in error. */
    error?: string
    /** Visible lines of a textarea; without it, the field is a one-line input. */
    rows?: number
}>(), {
    type: 'text',
    hint: '',
    error: '',
    rows: undefined,
})

const input = ref<HTMLInputElement | HTMLTextAreaElement | null>(null)

// useId guarantees identifiers that are stable between server and client
// rendering.
const id = useId()
const hintId = `${id}-hint`
const errorId = `${id}-error`

defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
    <div class="field fieldset" :class="{ 'field--error': error }">
        <label :for="id" class="field__label fieldset-legend">{{ label }}</label>

        <p v-if="hint" :id="hintId" class="field__hint text-sm text-base-content/70">
            {{ hint }}
        </p>

        <textarea
            v-if="rows"
            :id="id"
            ref="input"
            v-model="value"
            v-bind="$attrs"
            :rows="rows"
            class="field__input textarea w-full"
            :class="error ? 'textarea-error' : 'border-base-content/50'"
            :aria-invalid="error ? 'true' : undefined"
            :aria-describedby="[hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined"
        />

        <input
            v-else
            :id="id"
            ref="input"
            v-model="value"
            v-bind="$attrs"
            :type="type"
            class="field__input input w-full"
            :class="error ? 'input-error' : 'border-base-content/50'"
            :aria-invalid="error ? 'true' : undefined"
            :aria-describedby="[hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined"
        >

        <p v-if="error" :id="errorId" class="field__error text-sm text-error">
            {{ error }}
        </p>
    </div>
</template>
