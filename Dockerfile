# syntax=docker/dockerfile:1

# --------------------------------------------------
# Base
# --------------------------------------------------
FROM node:22-bookworm-slim AS base

WORKDIR /app


# --------------------------------------------------
# Root dependencies
# --------------------------------------------------
FROM base AS root-deps

COPY package.json package-lock.json ./

RUN npm ci


# --------------------------------------------------
# Source + Prisma generation
# --------------------------------------------------
FROM root-deps AS source

COPY . .

# Prisma config requires DATABASE_URL.
# This is a build-only placeholder, not a real credential.
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" \
    npx prisma generate


# --------------------------------------------------
# API build
# --------------------------------------------------
FROM source AS api-build

RUN npm --prefix server ci

RUN npm run build:api


# --------------------------------------------------
# Web build
# --------------------------------------------------
FROM source AS web-build

ENV NEXT_TELEMETRY_DISABLED=1

RUN npm --prefix server ci

RUN npm run build


# --------------------------------------------------
# Production server dependencies
# --------------------------------------------------
FROM base AS server-prod-deps

WORKDIR /app/server

COPY server/package.json server/package-lock.json ./

RUN npm ci --omit=dev


# --------------------------------------------------
# Web runtime image
# --------------------------------------------------
FROM base AS web

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

WORKDIR /app

COPY --from=web-build --chown=node:node \
    /app/.next/standalone ./

COPY --from=web-build --chown=node:node \
    /app/.next/static ./.next/static

COPY --from=web-build --chown=node:node \
    /app/public ./public

RUN rm -f /app/.env

USER node

EXPOSE 3000

CMD ["node", "server.js"]


# --------------------------------------------------
# Shared backend runtime
# --------------------------------------------------
FROM base AS backend-runtime

ENV NODE_ENV=production

WORKDIR /app/server

COPY --from=server-prod-deps --chown=node:node \
    /app/server/package.json ./package.json

COPY --from=server-prod-deps --chown=node:node \
    /app/server/node_modules ./node_modules

COPY --from=api-build --chown=node:node \
    /app/server/dist ./dist

USER node


# --------------------------------------------------
# API runtime image
# --------------------------------------------------
FROM backend-runtime AS api

ENV PORT=7000

EXPOSE 7000

CMD ["node", "dist/server/src/index.js"]


# --------------------------------------------------
# Worker runtime image
# --------------------------------------------------
FROM backend-runtime AS worker

CMD ["node", "dist/server/src/modules/worker/index.js"]


# --------------------------------------------------
# Prisma migration image
# --------------------------------------------------
FROM base AS migrate

WORKDIR /app

# Prisma needs OpenSSL to detect the correct engine.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY docker/migrate/package.json docker/migrate/package-lock.json ./

RUN npm ci

COPY prisma ./prisma
COPY prisma.config.ts ./

ENV NODE_ENV=production

CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]
