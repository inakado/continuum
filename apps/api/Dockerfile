# syntax=docker/dockerfile:1.7

ARG NODE_RUNTIME_IMAGE=node:24.18.0-bookworm-slim

FROM ${NODE_RUNTIME_IMAGE} AS base

WORKDIR /app
ENV BACKEND_BUILD_IN_DOCKER=1
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

RUN corepack enable && corepack prepare pnpm@10.11.1 --activate

RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt/lists,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*

FROM base AS deps

ENV DATABASE_URL=postgresql://continuum:continuum@postgres:5432/continuum

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY apps/api/prisma ./apps/api/prisma
COPY apps/api/prisma.config.ts ./apps/api/prisma.config.ts

RUN --mount=type=cache,target=/pnpm/store,sharing=locked \
    pnpm config set store-dir /pnpm/store && pnpm install --filter @continuum/api... --frozen-lockfile

FROM deps AS builder

COPY scripts ./scripts
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

RUN pnpm --filter @continuum/shared build
RUN pnpm --filter @continuum/api exec prisma generate
RUN pnpm --filter @continuum/api build

FROM base AS runner

ENV NODE_ENV=production

# Limit Bookworm security updates to affected runtime libraries and bundled tools.
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt/lists,sharing=locked \
    apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends --only-upgrade \
      libc-bin libc6 liblzma5 libpcre2-8-0 libssl3 libzstd1 openssl perl-base tzdata zlib1g \
      apt libapt-pkg6.0 libpam-modules libpam-modules-bin libpam-runtime libpam0g login passwd \
      bsdutils libblkid1 libmount1 libsmartcols1 libuuid1 mount util-linux util-linux-extra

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
    (cd apps/api && node -e "require('@continuum/shared')") && \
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
