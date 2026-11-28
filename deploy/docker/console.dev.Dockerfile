# syntax=docker/dockerfile:1.7

# The console for development: the Vite dev server with hot reload, expecting
# web/src to arrive over a bind mount (see docker-compose.dev.yml). Vite
# forwards /upstream/* to FT12_API_URL, exactly as nginx does in production.

# node:26-bookworm-slim
FROM node@sha256:f8e5d4bb28fa55c74f1345166a082a10b7c68f22304350c1ce0d18358ae94996
WORKDIR /src

RUN npm install -g pnpm@12.23.0

# Installed in the image: installing over a bind mount from a Windows or macOS
# host takes minutes and yields binaries for the wrong platform.
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY web/ ./

EXPOSE 3000
CMD ["pnpm", "dev", "--host", "0.0.0.0"]
