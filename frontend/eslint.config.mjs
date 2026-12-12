// @ts-check
// Lint and formatting rules of the front end (issue #48): the recommended
// configuration of Nuxt, generated in .nuxt by the @nuxt/eslint module (nuxt
// prepare, run by pnpm install), with its stylistic rules (nuxt.config.ts).
// Check with `pnpm lint`, fix what can be fixed with `pnpm lint:fix`.
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
    // Where the code already follows another convention than the preset.
    rules: {
        // Short attribute lists and short texts stay on one line; long ones
        // already get one attribute per line.
        'vue/max-attributes-per-line': 'off',
        'vue/singleline-html-element-content-newline': 'off',
        // Object keys are quoted only when they have to be ('@id', 'albums.slug').
        '@stylistic/quote-props': ['error', 'as-needed'],
        // Double quotes only around a French sentence with an apostrophe,
        // rather than escaping it.
        '@stylistic/quotes': ['error', 'single', { avoidEscape: true }],
    },
})
