# syntax=docker/dockerfile:1
# The website image (ROADMAP B1): Next.js's standalone server. Build from the repository root:
#   docker build -f apps/web/Dockerfile -t talented-web .
# Renovate keeps the digest current.
ARG NODE_IMAGE=node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e

FROM ${NODE_IMAGE} AS build
ENV CI=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
# The isolated layout, so only the website's own packages are installed (the mobile app needs hoisting, this doesn't).
RUN pnpm fetch --config.node-linker=isolated && rm -rf node_modules
COPY . .
RUN pnpm install --offline --frozen-lockfile --filter @talented/web... --config.node-linker=isolated \
 && pnpm --filter @talented/web build

FROM ${NODE_IMAGE}
ENV NODE_ENV=production PORT=8080 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 8080
CMD ["node", "apps/web/server.js"]
