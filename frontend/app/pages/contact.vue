<script setup lang="ts">
/**
 * Contact page (issue #41): the form sends a ContactMessage to the API,
 * which stores it as unread for the back-office inbox (issue #42).
 *
 * The fields are checked in the browser with the rules of the entity, then
 * again by the API: its violations land under the matching field. A network
 * failure, a rate limit and a server error each get their own message, and
 * the input is never lost.
 *
 * Spam protection without a CAPTCHA: a trap field that people never see,
 * and the rate limit of the API on this endpoint.
 */
import type AppField from '~/components/AppField.vue'
import type { ContactMessageInput } from '~/composables/useApiResources'
import type { ApiError } from '~/types/api'

useHead({ title: 'Contact' })
useSeoMeta({ description: 'Mariage, concert, shooting auto, reportage ou commande artistique : écrivez à LL Studio.' })

type Field = keyof ContactMessageInput

/** Order of the fields on screen, which is also the order of the focus. */
const FIELDS: readonly Field[] = ['name', 'email', 'subject', 'message']

const sendContactMessage = useSendContactMessage()

const form = reactive<ContactMessageInput>({ name: '', email: '', subject: '', message: '' })
const errors = reactive<Record<Field, string>>({ name: '', email: '', subject: '', message: '' })
const formError = ref('')
const submitting = ref(false)
const sent = ref(false)

/*
 * Trap field. It is out of sight, out of the keyboard order and hidden from
 * assistive technologies: only a robot filling in every field it finds
 * gives it a value. Such a submission is then dropped without a word, so
 * that the robot has no reason to try again differently.
 */
const trap = ref('')

const fieldRefs: Record<Field, Readonly<Ref<InstanceType<typeof AppField> | null>>> = {
    name: useTemplateRef('nameField'),
    email: useTemplateRef('emailField'),
    subject: useTemplateRef('subjectField'),
    message: useTemplateRef('messageField'),
}
const confirmation = useTemplateRef<HTMLElement>('confirmation')

/** Moves the focus to the first field in error, which announces its message. */
function focusFirstError(): void {
    const first = FIELDS.find(field => errors[field])

    if (first) {
        fieldRefs[first].value?.focus()
    }
}

/**
 * Puts the violations of a 422 under their field.
 *
 * @returns false when a violation matches no field, so that the caller shows
 *          the message above the form instead
 */
function showViolations(error: unknown): boolean {
    const violations = (error as { data?: ApiError } | null)?.data?.violations ?? []

    if (violations.some(violation => !FIELDS.includes(violation.propertyPath as Field))) {
        return false
    }

    for (const violation of violations) {
        errors[violation.propertyPath as Field] ||= violation.message
    }

    return violations.length > 0
}

/**
 * Message shown above the form when the API did not store the message.
 *
 * @param error error thrown by the request
 * @returns a French sentence that says what happened and what to do
 */
function failureMessage(error: unknown): string {
    const status = errorStatus(error)

    if (status === undefined) {
        return 'Le message n\'a pas pu partir : la connexion au serveur a échoué. Vérifiez votre accès à internet, puis renvoyez-le : votre saisie est conservée.'
    }

    if (status === 422 || status === 429) {
        return apiErrorMessage(error)
    }

    return 'Le service est momentanément indisponible. Réessayez dans quelques minutes : votre saisie est conservée.'
}

/**
 * Checks the fields, sends the message, then shows the confirmation.
 *
 * The button stays enabled while sending: a disabled button loses the
 * focus, which would fall back to the top of the page. A second click is
 * ignored instead.
 */
async function submit(): Promise<void> {
    if (submitting.value) {
        return
    }

    formError.value = ''

    const message: ContactMessageInput = {
        name: form.name.trim(),
        email: form.email.trim(),
        subject: form.subject.trim(),
        message: form.message.trim(),
    }

    Object.assign(errors, validateContactMessage(message))

    if (FIELDS.some(field => errors[field])) {
        focusFirstError()

        return
    }

    submitting.value = true

    try {
        if (!trap.value) {
            await sendContactMessage(message)
        }

        sent.value = true
        Object.assign(form, { name: '', email: '', subject: '', message: '' })
        await nextTick()
        confirmation.value?.focus()
    }
    catch (error) {
        if (errorStatus(error) === 422 && showViolations(error)) {
            focusFirstError()
        }
        else {
            formError.value = failureMessage(error)
        }
    }
    finally {
        submitting.value = false
    }
}

/** Brings the empty form back for another message. */
async function writeAnother(): Promise<void> {
    sent.value = false
    await nextTick()
    fieldRefs.name.value?.focus()
}
</script>

<template>
    <div class="contact grid desktop:min-h-200 desktop:grid-cols-2">
        <!-- The minimum height keeps the page from shrinking when the confirmation replaces the form. -->
        <section class="contact__intro px-5.5 py-14 desktop:flex desktop:flex-col desktop:justify-center desktop:px-10 desktop:py-24">
            <p class="eyebrow">Contact</p>
            <h1 class="mt-4 max-w-[12ch] font-display text-[clamp(48px,6vw,90px)] tracking-[-1.5px]">Parlons de votre projet.</h1>
            <p class="mt-6 max-w-md text-base-content/80">
                Mariage, concert, shooting auto, reportage d'événement ou commande artistique :
                écrivez-moi et je reviens vers vous sous 48 h.
            </p>
        </section>

        <section
            class="contact__panel border-t border-base-300 bg-base-200 px-5.5 py-12 desktop:flex desktop:flex-col desktop:justify-center desktop:border-t-0 desktop:border-l desktop:px-10 desktop:py-24"
            aria-labelledby="contact-form-title"
        >
            <div class="w-full max-w-160">
                <!-- The confirmation takes the place of the form, as in the mockup. -->
                <div v-if="sent" class="contact__sent flex flex-col items-center gap-3 py-10 text-center">
                    <svg class="size-12 text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                    <h2 id="contact-form-title" ref="confirmation" class="font-display text-4xl focus:outline-none" tabindex="-1">
                        Message envoyé
                    </h2>
                    <p class="text-base-content/80">Merci, je vous réponds très vite.</p>
                    <button type="button" class="btn btn-ghost btn-sm mt-4" @click="writeAnother">
                        Écrire un autre message
                    </button>
                </div>

                <template v-else>
                    <h2 id="contact-form-title" class="font-display text-3xl">Écrire un message</h2>
                    <p class="mt-2 text-sm text-base-content/70">Tous les champs sont obligatoires.</p>

                    <!-- POST so that, without JavaScript, nothing typed ends up in the URL. -->
                    <form class="contact__form mt-6 flex flex-col gap-4" method="post" novalidate @submit.prevent="submit">
                        <AppField
                            ref="nameField"
                            v-model="form.name"
                            label="Nom"
                            name="name"
                            autocomplete="name"
                            required
                            :maxlength="CONTACT_LIMITS.name"
                            :error="errors.name"
                        />

                        <AppField
                            ref="emailField"
                            v-model="form.email"
                            label="Adresse e-mail"
                            type="email"
                            name="email"
                            autocomplete="email"
                            inputmode="email"
                            required
                            :maxlength="CONTACT_LIMITS.email"
                            :error="errors.email"
                        />

                        <AppField
                            ref="subjectField"
                            v-model="form.subject"
                            label="Sujet"
                            name="subject"
                            required
                            :maxlength="CONTACT_LIMITS.subject"
                            :error="errors.subject"
                        />

                        <AppField
                            ref="messageField"
                            v-model="form.message"
                            :label="`Message (${CONTACT_LIMITS.messageMin} caractères minimum)`"
                            name="message"
                            :rows="7"
                            required
                            :maxlength="CONTACT_LIMITS.message"
                            :error="errors.message"
                        />

                        <div class="contact__trap absolute -left-[10000px] size-px overflow-hidden" aria-hidden="true">
                            <label for="contact-website">Site web, à laisser vide</label>
                            <input id="contact-website" v-model="trap" type="text" name="website" tabindex="-1" autocomplete="off">
                        </div>

                        <!--
                            Alert region always present in the DOM, so that screen
                            readers announce the message as soon as it appears
                            (same pattern as the login page). It sits right above
                            the button, where the eyes are after a click.
                        -->
                        <div class="empty:absolute" role="alert">
                            <div v-if="formError" class="contact__error alert alert-error alert-soft text-sm">
                                {{ formError }}
                            </div>
                        </div>

                        <button type="submit" class="btn btn-primary btn-block mt-2" :aria-busy="submitting">
                            <span v-if="submitting" class="loading loading-spinner loading-sm" aria-hidden="true" />
                            {{ submitting ? 'Envoi en cours...' : 'Envoyer le message' }}
                        </button>
                    </form>

                    <p class="contact__privacy mt-6 text-sm text-base-content/70">
                        Vos nom, adresse e-mail et message servent uniquement à répondre à votre demande.
                        Ils ne sont transmis à personne et sont supprimés une fois l'échange terminé.
                        Vous pouvez demander à les consulter ou à les effacer à tout moment, en écrivant
                        depuis ce formulaire.
                    </p>
                </template>
            </div>
        </section>
    </div>
</template>
