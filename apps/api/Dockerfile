# syntax=docker/dockerfile:1.7

ARG NODE_RUNTIME_IMAGE=node:24.18.0-alpine3.24@sha256:a0b9bf06e4e6193cf7a0f58816cc935ff8c2a908f81e6f1a95432d679c54fbfd

FROM ${NODE_RUNTIME_IMAGE} AS base

WORKDIR /app
ENV BACKEND_BUILD_IN_DOCKER=1
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

# Pick up patches from the pinned Alpine branch before installing native modules.
RUN apk upgrade --no-cache && apk add --no-cache ca-certificates openssl tzdata
RUN corepack enable && corepack prepare pnpm@10.11.1 --activate

FROM base AS deps

ENV DATABASE_URL=postgresql://continuum:continuum@postgres:5432/continuum

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY apps/api/prisma ./apps/api/prisma
COPY apps/api/prisma.config.ts ./apps/api/prisma.config.ts

RUN --mount=type=cache,target=/pnpm/store,sharing=locked \
    pnpm config set store-dir /pnpm/store && pnpm install --filter @continuum/api... --frozen-lockfile

# Both dev and builder need the engine for this libc and CPU.
RUN pnpm --filter @continuum/api exec prisma generate

FROM deps AS builder

COPY scripts ./scripts
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

RUN pnpm --filter @continuum/shared build
RUN pnpm --filter @continuum/api build

FROM base AS runner

ENV NODE_ENV=production

# The runtime and migration command use local binaries only.
RUN rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/pnpm /usr/local/bin/pnpx /usr/local/bin/yarn /usr/local/bin/yarnpkg && \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /root/.cache/node/corepack /opt/yarn-*

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/apps/api/prisma.config.ts ./apps/api/prisma.config.ts
COPY --from=builder /app/apps/api/scripts ./apps/api/scripts
COPY apps/api/package.json ./apps/api/package.json

# A restrictive archive umask can make root-owned runtime inputs unreadable by node.
RUN chmod 0644 package.json apps/api/package.json packages/shared/package.json apps/api/prisma.config.ts && \
    chmod -R a+rX apps/api/prisma apps/api/scripts

USER node
RUN test -x apps/api/node_modules/.bin/prisma && \
    test -r package.json && test -r apps/api/package.json && test -r packages/shared/package.json && \
    test -r apps/api/dist/main.js && test -r apps/api/scripts/healthcheck.mjs && \
    test -r apps/api/scripts/bootstrap-teachers.mjs && \
    test -r apps/api/prisma.config.ts && test -r apps/api/prisma/schema.prisma && \
    test -r apps/api/prisma/migrations/migration_lock.toml && \
    (cd apps/api && node -e "require('@continuum/shared'); require('argon2')") && \
    for file in apps/api/prisma/migrations/*/migration.sql; do \
      test -s "$file" && test -r "$file" || exit 1; \
    done

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=5 \
  CMD ["node", "apps/api/scripts/healthcheck.mjs"]

CMD ["node", "apps/api/dist/main.js"]

FROM deps AS dev

COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

CMD ["pnpm", "--filter", "@continuum/api", "dev"]
