# Docker

**English** · [Русский](../docker.md)

The whole stack — the device emulator, the polling gateway, the HTTP API and
the web console — builds and runs from this repository with one command. It is
meant for development and smoke testing, not for exposure to the internet.

## Quick start

```sh
docker compose up --build
```

Open:

- Console: `http://localhost:3000` — see [Web console](console.md)
- API health: `http://localhost:8080/health`
- API readiness: `http://localhost:8080/api/v1/ready`

Stop and remove runtime volumes:

```sh
docker compose down -v
```

## Services

| Service | Image source | Internal ports | Host ports |
| --- | --- | --- | --- |
| `ft12-emulator` | `deploy/docker/go-service.Dockerfile` | `9000`, `9100` | `9000`, `9100` |
| `ft12-gateway` | `deploy/docker/go-service.Dockerfile` | `9200` | `9200` |
| `ft12-api` | `deploy/docker/go-service.Dockerfile` | `8080` | `8080` |
| `ft12-console` | `deploy/docker/console.Dockerfile` | `3000` | `3000` |
| `prometheus` | `prom/prometheus` | `9090` | `9090` |

Prometheus is optional and runs only with the `observability` profile.

```text
ft12-emulator:9000  <- ft12-gateway
ft12-emulator:9100  <- ft12-api
ft12-gateway:9200   <- ft12-api
ft12-api:8080       <- ft12-console (nginx proxy), HTTP clients
ft12-console:3000   <- browsers
```

## The console image

The console is built with Node 24 and pnpm 12 into static files, which are
served by unprivileged nginx (`nginxinc/nginx-unprivileged`, alpine). The same
nginx forwards `/upstream/*` to the API, so the browser only ever talks to one
origin and no CORS is needed.

The API address is a runtime setting, not a build-time one: the nginx
configuration is a template (`deploy/docker/console.nginx.conf.template`)
rendered by the image's entrypoint from `FT12_API_URL` (default
`http://ft12-api:8080`). One image runs against any API.

nginx also sets the security headers (`deploy/docker/console.security-headers.conf`):
a same-origin Content-Security-Policy, `X-Frame-Options: DENY`,
`nosniff` and `no-referrer`. Hashed assets are cached for a year; `index.html`
is never cached.

## Development overlay

```sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

The overlay swaps the console for the Vite dev server against a bind-mounted
`web/src`, so an edit is on screen in a second rather than after an image
rebuild. Everything else keeps its production wiring. It is a named file rather
than `docker-compose.override.yml`, which Compose would pick up silently.

## Logs

Every Go service is started with `-log ""`, which sends its log to stdout where
`docker logs` can see it. The default, `runtime/logs/<service>.log`, is not
writable inside the container: the process runs as `nonroot`.

## Health checks

| Service | Check |
| --- | --- |
| Emulator | `/app/ft12-healthcheck -tcp 127.0.0.1:9100` |
| Gateway | `/app/ft12-healthcheck -tcp 127.0.0.1:9200` |
| API | `/app/ft12-healthcheck -url http://127.0.0.1:8080/api/v1/ready` |
| Console | `wget --spider http://127.0.0.1:3000/healthz` |

The Go images are distroless and have neither a shell nor curl, so they carry
`cmd/ft12-healthcheck`. The console image is alpine and has busybox `wget`.

## Build contexts and hardening

Each Dockerfile has its own ignore file next to it
(`<name>.Dockerfile.dockerignore`), which BuildKit prefers over the
repository-wide `.dockerignore`. Each is an allow-list: a Go image receives only
`go.mod`, `go.sum`, `cmd/`, `internal/` and `proto/`; the console image only
`web/` and its two nginx files.

- Base images are pinned by digest; the tag is kept in a comment above each.
- Multi-stage builds throughout; no runtime image carries a toolchain.
- Go services are static binaries (`CGO_ENABLED=0`) on
  `distroless/static-debian12:nonroot`.
- nginx runs unprivileged on port 3000.
- No secrets, `.env`, logs or binaries are in any build context.

## Commands

```sh
docker compose config
docker compose build
docker compose up -d --wait
docker compose ps
docker compose logs -f
docker compose down -v
```

Smoke:

```sh
curl http://127.0.0.1:8080/health
curl http://127.0.0.1:8080/api/v1/ready
curl http://127.0.0.1:8080/api/v1/overview
curl http://127.0.0.1:8080/metrics
curl http://127.0.0.1:3000/healthz
curl http://127.0.0.1:3000/upstream/api/v1/health
```

## Limitations

There is no authentication, TLS, persistence, secret management, Kubernetes or
cloud deployment. Do not expose this Compose stack to untrusted networks.
