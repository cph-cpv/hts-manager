# syntax=docker/dockerfile:1
FROM node:24-alpine AS base
RUN corepack enable && corepack prepare pnpm@11.5.2 --activate

# Install all dependencies, including build tools for better-sqlite3 native addon
FROM base AS deps
WORKDIR /app
RUN apk add --no-cache python3 make g++
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# Build the app
# Source maps go to Sentry only when the token secret and both arguments are set.
FROM deps AS builder
ARG SENTRY_ORG
ARG SENTRY_PROJECT
COPY . .
RUN --mount=type=secret,id=sentry_auth_token,env=SENTRY_AUTH_TOKEN pnpm build

# Production image — Nitro bundles externalized native modules into .output/
FROM node:24-alpine AS runner
RUN apk add --no-cache rsync
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/.output ./.output
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
