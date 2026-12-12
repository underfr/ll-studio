# syntax=docker/dockerfile:1

###############################################################################
# base: Node 24 and pnpm (through corepack)
###############################################################################
FROM node:24-alpine AS base

RUN corepack enable && corepack prepare pnpm@10 --activate

ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH

WORKDIR /app

###############################################################################
# dev: Nuxt development server with hot module replacement
###############################################################################
FROM base AS dev

ENV NODE_ENV=development \
    HOST=0.0.0.0 \
    PORT=3000

EXPOSE 3000

# node_modules lives in a named volume: (re)install on start
CMD ["sh", "-c", "pnpm install --prefer-offline --store-dir=/pnpm/store && pnpm dev --host 0.0.0.0 --port 3000"]

###############################################################################
# build: generates the Nitro output (.output)
###############################################################################
FROM base AS build

# Dependency layer, only replayed when the lock file changes. The scripts
# wait for the sources: the postinstall script (nuxt prepare) needs them,
# and nuxt build runs the same preparation anyway.
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts

COPY frontend/ ./
RUN pnpm build

###############################################################################
# prod: standalone Nitro server, without the build dependencies, run by the
# unprivileged "node" user of the image
###############################################################################
FROM node:24-alpine AS prod

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000

WORKDIR /app

COPY --from=build /app/.output ./.output

USER node
EXPOSE 3000

CMD ["node", ".output/server/index.mjs"]
