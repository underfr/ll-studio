<script setup lang="ts">
/**
 * Back-office login screen (issue #25).
 *
 * A centred daisyUI card (issue #67). The page uses no layout, so that
 * neither the public navigation nor the admin one is shown to someone who
 * is not logged in.
 */
import type AppField from '~/components/AppField.vue'

definePageMeta({ layout: false })

useHead({
    title: 'Connexion',
    titleTemplate: '%s · Administration LL Studio',
    meta: [{ name: 'robots', content: 'noindex, nofollow' }],
})

const route = useRoute()
const session = useSession()

const email = ref('')
const password = ref('')
const errors = reactive({ email: '', password: '' })
const formError = ref('')
const submitting = ref(false)

const emailField = ref<InstanceType<typeof AppField> | null>(null)
const passwordField = ref<InstanceType<typeof AppField> | null>(null)

/** Reasons why the visitor may have been sent back here, keyed by `?reason=`. */
const NOTICES: Record<string, string> = {
    expired: 'Votre session a expiré. Reconnectez-vous pour reprendre où vous en étiez.',
    denied: 'Ce compte n\'a pas accès à l\'administration.',
}

const notice = computed(() => NOTICES[String(route.query.reason)] ?? '')

/**
 * Message shown when the login fails.
 *
 * The 401 does not say which of the two fields is wrong: saying so would
 * mostly help guess which addresses have an account. The 429 reuses the
 * API message, which states how long to wait.
 *
 * @param error error thrown by the login request
 * @returns the French message to display above the form
 */
function failureMessage(error: unknown): string {
    switch (errorStatus(error)) {
        case 401:
            return 'Adresse e-mail ou mot de passe incorrect.'
        case 429:
            return (error as { data?: { message?: string } }).data?.message
                ?? 'Trop de tentatives de connexion. Réessayez dans quelques minutes.'
        default:
            return 'Le service est momentanément indisponible. Réessayez plus tard.'
    }
}

/**
 * Checks the two fields, logs in, then goes back to the requested page.
 * A valid account without the admin role is logged out at once.
 */
async function submit(): Promise<void> {
    formError.value = ''
    errors.email = email.value.trim() ? '' : 'Indiquez votre adresse e-mail.'
    errors.password = password.value ? '' : 'Indiquez votre mot de passe.'

    if (errors.email || errors.password) {
        // The focus goes to the first field to fix, which the screen reader
        // announces with its error message.
        (errors.email ? emailField : passwordField).value?.focus()

        return
    }

    submitting.value = true

    try {
        await session.login(email.value.trim(), password.value)

        if (!session.isAdmin.value) {
            await session.logout()
            formError.value = NOTICES.denied!

            return
        }

        await navigateTo(returnPath(route.query.redirect), { replace: true })
    }
    catch (error) {
        formError.value = failureMessage(error)
        // The address is kept, the password must be typed again.
        password.value = ''
        passwordField.value?.focus()
    }
    finally {
        submitting.value = false
    }
}
</script>

<template>
    <main class="login grid min-h-screen place-items-center bg-base-200 px-4 py-10">
        <div class="login-card card w-full max-w-sm bg-base-100 shadow-sm">
            <div class="card-body gap-6">
                <div class="flex flex-col gap-3">
                    <AppLogo />
                    <p class="mt-3 font-mono text-xs uppercase tracking-[0.3em] text-secondary">
                        Administration
                    </p>
                    <h1 class="font-display text-4xl">Connexion</h1>
                </div>

                <div v-if="notice && !formError" class="alert alert-info alert-soft text-sm" role="status">
                    {{ notice }}
                </div>

                <!--
                    Alert region always present in the DOM, so that screen
                    readers announce the message as soon as it appears. When
                    empty, it leaves the flow instead of being hidden:
                    display: none would remove it from the accessibility tree.
                -->
                <div class="empty:absolute" role="alert">
                    <div v-if="formError" class="alert alert-error alert-soft text-sm">
                        {{ formError }}
                    </div>
                </div>

                <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
                    <AppField
                        ref="emailField"
                        v-model="email"
                        label="Adresse e-mail"
                        type="email"
                        name="email"
                        autocomplete="username"
                        inputmode="email"
                        :error="errors.email"
                    />

                    <AppField
                        ref="passwordField"
                        v-model="password"
                        label="Mot de passe"
                        type="password"
                        name="password"
                        autocomplete="current-password"
                        :error="errors.password"
                    />

                    <button type="submit" class="btn btn-primary btn-block mt-2" :disabled="submitting">
                        <span v-if="submitting" class="loading loading-spinner loading-sm" aria-hidden="true" />
                        {{ submitting ? 'Connexion...' : 'Se connecter' }}
                    </button>
                </form>

                <NuxtLink to="/" class="link link-hover link-secondary self-start text-sm">
                    Retour au site
                </NuxtLink>
            </div>
        </div>
    </main>
</template>
