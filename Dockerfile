# syntax=docker/dockerfile:1

FROM node:24-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 NPM_CONFIG_UPDATE_NOTIFIER=false

# ---------------------------------------------------------------------------
# Development image: source and node_modules come from the bind mount in
# docker-compose.yml, so the image only carries the entrypoint.
# ---------------------------------------------------------------------------
FROM base AS dev
ENV NODE_ENV=development
COPY docker/dev-entrypoint.sh /usr/local/bin/dev-entrypoint
RUN chmod +x /usr/local/bin/dev-entrypoint
ENTRYPOINT ["dev-entrypoint"]
CMD ["npm", "run", "dev"]

# ---------------------------------------------------------------------------
# Production images, used by docker-compose.prod.yml. No .env is copied in:
# configuration is read from the environment when the containers start.
# ---------------------------------------------------------------------------
FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# One-shot job that applies pending migrations and exits.
FROM deps AS migrate
COPY drizzle.config.ts ./
COPY drizzle ./drizzle
CMD ["npm", "run", "db:migrate"]

FROM deps AS build
COPY . .
RUN npm run build

FROM base AS runner
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]
