<script setup lang="ts">
/** Back-office dashboard: a greeting and one card per section. */
definePageMeta({ layout: 'admin' })

useHead({ title: 'Tableau de bord' })

const { account } = useSession()
const { count: unread } = useUnreadMessages()

/** Sections shown as cards, in the order of the navigation. */
const SECTIONS = [
    { title: 'Photos', path: '/admin/photos', description: 'Ajouter, décrire, masquer ou retirer des photographies.' },
    { title: 'Albums', path: '/admin/albums', description: 'Composer les séries, choisir leur couverture et leur ordre.' },
    { title: 'Catégories', path: '/admin/categories', description: 'Organiser les univers qui servent de filtres sur le site.' },
    { title: 'Messages', path: '/admin/messages', description: 'Lire les demandes envoyées depuis la page Contact.' },
]
</script>

<template>
    <section>
        <AdminPageHeader section="Tableau de bord" :title="`Bonjour ${account?.firstName ?? ''}.`">
            Choisissez une rubrique pour gérer le contenu du portfolio.
        </AdminPageHeader>

        <ul class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <li v-for="section in SECTIONS" :key="section.path">
                <NuxtLink
                    :to="section.path"
                    class="card h-full bg-base-100 shadow-sm transition-shadow hover:shadow-md"
                >
                    <div class="card-body">
                        <h2 class="card-title font-display text-2xl">{{ section.title }}</h2>
                        <p class="text-sm text-base-content/70">{{ section.description }}</p>
                        <p v-if="section.path === '/admin/messages' && unread !== null" class="dashboard__unread mt-2 font-mono text-xs uppercase tracking-[2px] text-secondary">
                            {{ unread === 0 ? 'Aucun message non lu' : `${unread} ${unread > 1 ? 'messages non lus' : 'message non lu'}` }}
                        </p>
                    </div>
                </NuxtLink>
            </li>
        </ul>
    </section>
</template>
