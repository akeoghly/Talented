# syntax=docker/dockerfile:1
# The API image (ROADMAP B1). Build from the repository root:
#   docker build -f apps/api/Dockerfile -t talented-api .
# One image runs three ways on Cloud Run:
#   service:        node --import tsx src/server.ts   (the default)
#   migration job:  node --import tsx src/migrate.ts
#   scheduled jobs: node --import tsx src/jobs.ts all
# Renovate keeps the digest current.
ARG NODE_IMAGE=node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e

FROM ${NODE_IMAGE} AS build
ENV CI=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /repo
# Downloads depend only on the lockfile, so this layer is reused until it changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm fetch --prod --config.node-linker=isolated && rm -rf node_modules
COPY . .
# Production dependencies of the API and @talented/core only, exactly as locked, nothing from the other apps.
# The isolated layout (not the hoisted one the mobile app needs) so the filter really leaves the rest out.
RUN pnpm install --offline --frozen-lockfile --prod --filter @talented/api... --config.node-linker=isolated \
 && mkdir -p /out/apps /out/packages \
 && cp -a package.json node_modules /out/ \
 && cp -a packages/core /out/packages/ \
 && cp -a apps/api /out/apps/ \
 && rm -rf /out/apps/api/node_modules/.cache

FROM ${NODE_IMAGE}
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY --from=build /out ./
WORKDIR /app/apps/api
# Runs as the unprivileged "node" user; the code is owned by root, so it can't be changed at run time.
USER node
EXPOSE 8080
CMD ["node", "--import", "tsx", "src/server.ts"]
