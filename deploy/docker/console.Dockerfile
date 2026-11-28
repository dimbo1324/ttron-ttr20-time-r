# syntax=docker/dockerfile:1.7

# The web console: a static Vite build served by unprivileged nginx, which
# also forwards /upstream/* to ft12-api so the browser talks to one origin.
#
# Base images are pinned by digest so an unchanged Dockerfile cannot produce a
# different image next month; the tag is kept in a comment above each.

# ---------------------------------------------------------------- build
# node:26-bookworm-slim
FROM node@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9 AS build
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
FROM nginxinc/nginx-unprivileged@sha256:09b0d3eda2aa592d2487f284519419015cab010d7df16cd0fe224b585fc60eb6

# Rendered by the image's entrypoint with envsubst at container start, so the
# API address is a runtime setting rather than something baked into the image.
ENV FT12_API_URL=http://ft12-api:8080
ENV NGINX_ENVSUBST_FILTER=^FT12_

COPY deploy/docker/console.security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY deploy/docker/console.nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /src/dist /usr/share/nginx/html

EXPOSE 3000
