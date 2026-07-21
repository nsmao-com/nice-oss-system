# syntax=docker/dockerfile:1.7

FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 \
    PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH
RUN corepack enable && corepack prepare pnpm@10.32.1 --activate

FROM base AS deps
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Dummy values satisfy env checks during generate/build; runtime uses real compose env.
ENV DATABASE_URL="mysql://nice_oss:nice_oss@127.0.0.1:3306/nice_oss" \
    DB_HOST="127.0.0.1" \
    DB_PORT="3306" \
    DB_USER="nice_oss" \
    DB_PASSWORD="nice_oss" \
    DB_NAME="nice_oss" \
    SESSION_SECRET="build-time-session-secret-at-least-32-chars" \
    SHARE_ENCRYPTION_KEY="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef" \
    APP_URL="http://localhost:3000" \
    OSS_STORAGE_ROOT="/data/oss" \
    NODE_ENV="production"
# Prisma client is generated into ./generated/prisma and is required at build time.
RUN pnpm prisma:generate && pnpm build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates tini \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs nextjs \
  && mkdir -p /data/oss \
  && chown -R nextjs:nodejs /data

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/generated ./generated
COPY --from=builder --chown=nextjs:nodejs /app/sql ./sql
COPY --from=builder --chown=nextjs:nodejs /app/scripts/init-db.cjs ./scripts/init-db.cjs
COPY --from=builder --chown=nextjs:nodejs /app/scripts/production-start.cjs ./scripts/production-start.cjs
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/package.json ./package.json

USER nextjs
EXPOSE 3000
VOLUME ["/data/oss"]
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "scripts/production-start.cjs"]
