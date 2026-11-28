# syntax=docker/dockerfile:1.7

# The web console: a static Vite build served by unprivileged nginx, which
# also forwards /upstream/* to ft12-api so the browser talks to one origin.
#
# Base images are pinned by digest so an unchanged Dockerfile cannot produce a
# different image next month; the tag is kept in a comment above each.

# ---------------------------------------------------------------- build
# node:26-bookworm-slim
FROM node@sha256:f8e5d4bb28fa55c74f1345166a082a10b7c68f22304350c1ce0d18358ae94996 AS build
WORKDIR /src

# The pnpm the lockfile was written with (package.json "packageManager").
RUN npm install -g pnpm@12.23.0

# Dependencies are their own layer, keyed on the manifest and lockfile only.
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY web/ ./
RUN pnpm build

# ---------------------------------------------------------------- runtime
# nginxinc/nginx-unprivileged:1.29-alpine
FROM nginxinc/nginx-unprivileged@sha256:0c79d56aee561a1d81c63f00eee5fb5fe29279560cdc55e91425133104c7fbe6

# Rendered by the image's entrypoint with envsubst at container start, so the
# API address is a runtime setting rather than something baked into the image.
ENV FT12_API_URL=http://ft12-api:8080
ENV NGINX_ENVSUBST_FILTER=^FT12_

COPY deploy/docker/console.security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY deploy/docker/console.nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /src/dist /usr/share/nginx/html

EXPOSE 3000
