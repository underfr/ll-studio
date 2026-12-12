/**
 * $fetch instance preconfigured for the portfolio API, provided as $api.
 *
 * Centralizing the configuration here rather than repeating it on every call
 * prevents a request from forgetting the base URL or the Accept header.
 *
 * The instance stays anonymous: the public site never sends a token. Back
 * office requests go through useSession().request, which adds the access
 * token and renews it when it expires (issue #25).
 */
export default defineNuxtPlugin(() => {
    const config = useRuntimeConfig()

    /*
     * Two origins for the same API:
     *
     * - during server-side rendering, Nuxt runs inside the Docker network and
     *   reaches the nginx container directly, without going through the port
     *   published on the host;
     * - in the browser, only the public URL is reachable.
     */
    const baseUrl = import.meta.server && config.apiBaseServer
        ? config.apiBaseServer
        : config.public.apiBase

    const api = $fetch.create({
        baseURL: baseUrl,
        headers: { Accept: 'application/ld+json' },
    })

    return { provide: { api } }
})
