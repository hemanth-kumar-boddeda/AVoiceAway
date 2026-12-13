# syntax=docker/dockerfile:1
# Node 24 LTS matches local development (engines >=22.12).
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
# Static files (illustrations, icons, logo): the standalone output does not include public/.
COPY --from=build --chown=node:node /app/public ./public
# Migrations run inside this image: SQL files, the runner script, and complete copies of
# its two runtime packages (the standalone trace only keeps files the app itself imports).
# Approved emergency recordings (see assets/voice/cache/manifest.json); empty until a person approves them.
COPY --from=build --chown=node:node /app/assets/voice ./assets/voice
COPY --from=build --chown=node:node /app/drizzle ./drizzle
COPY --from=build --chown=node:node /app/scripts/migrate.mjs ./scripts/migrate.mjs
COPY --from=deps --chown=node:node /app/node_modules/drizzle-orm ./node_modules/drizzle-orm
COPY --from=deps --chown=node:node /app/node_modules/postgres ./node_modules/postgres
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1
CMD ["sh", "-c", "node scripts/migrate.mjs && exec node server.js"]
