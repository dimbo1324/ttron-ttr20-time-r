# Troubleshooting

**English** · [Русский](../troubleshooting.md)

## Go Toolchain

The module declares Go `1.27.4`; with `GOTOOLCHAIN=auto` (the default) an older
local Go downloads that toolchain by itself.

Symptoms:

- `go: errors parsing go.mod`
- `go: unknown directive`
- CI works but local build fails

Actions:

- Install the Go version declared in `go.mod`.
- Run `go version`.
- Run `go env GOMOD` from the repository root.

## Docker Daemon Unavailable

Symptoms:

- `Cannot connect to the Docker daemon`
- `docker compose config` works but build/up fails

Actions:

- Start Docker Desktop or the Docker service.
- Run `docker info`.
- If Docker is unavailable, still run Go, architecture, and doc-link checks.

## Docker Registry EOF Or Pull Errors

Transient registry/network errors can happen while pulling `golang`,
distroless, or Prometheus images.

Actions:

- Retry `docker compose build`.
- Run `docker pull` for the failing image.
- Check network/proxy/firewall settings.

## Ports Already In Use

Default ports:

- `9000`: emulator TCP
- `9100`: emulator gRPC
- `9200`: gateway gRPC
- `8080`: HTTP API
- `3000`: web console
- `9090`: Prometheus

Windows check:

```powershell
Get-NetTCPConnection -LocalPort 9000,9100,9200,8080,3000,9090 -ErrorAction SilentlyContinue
```

Stop stale Compose services:

```powershell
docker compose down -v
```

## API Readiness Fails

`/api/v1/ready` returns `503` when the API cannot reach emulator or gateway
gRPC upstreams.

Actions:

- Check `docker compose ps`.
- Check `docker compose logs ft12-emulator ft12-gateway ft12-api`.
- Verify API flags:
  - `-emulator-grpc ft12-emulator:9100` in Compose
  - `-gateway-grpc ft12-gateway:9200` in Compose

## HTTP Client Cannot Reach API

The API listens on `http://localhost:8080` locally and in Docker Compose.

Actions:

- Check `http://localhost:8080/health`.
- Check `http://localhost:8080/api/v1/ready`.
- Check `docker compose logs ft12-api`.

## The Console Shows "API unreachable"

The live source reaches ft12-api through `/upstream` on the console's own
origin. Check, in order:

- the API answers directly: `curl http://127.0.0.1:8080/api/v1/health`;
- in development, Vite was started with the right `FT12_API_URL` (default
  `http://127.0.0.1:8080`);
- in Docker, `curl http://127.0.0.1:3000/upstream/api/v1/health` answers and
  `docker compose logs ft12-console` shows no upstream errors.

The bench source needs no backend at all; switch to it to rule the console
out.

## Port 3000 Is Taken

`pnpm --dir web dev` and the `ft12-console` container both use port 3000.
Stop one before starting the other; `docker compose up` otherwise fails with
"ports are not available".

## Prometheus Target Unavailable

Run:

```powershell
docker compose --profile observability up -d --build
```

Open `http://localhost:9090`, then inspect targets. The expected scrape target
is `ft12-api:8080/metrics`.

## Windows Without `make`

`make` and `sh` are often unavailable on Windows. Nothing here needs them: the
repository's checks are one Go program, so the command is identical on every
platform.

```sh
go run ./tools/checks release
go run ./tools/checks architecture
go run ./tools/checks doc-links
```

Git may warn that LF will be replaced by CRLF. That warning is expected in some
Windows configurations and does not imply a content change by itself.

## Windows CI Go Formatting Fails

Symptoms:

- `Backend (windows-latest)` prints a long list of `.go` files.
- The list includes active Go files and possibly legacy reference files.

Actions:

- Run `go fmt ./...`.
- Run `go run ./tools/checks format`.
- Check that `.gitattributes` is present.
- Do not include `legacy/` in active formatting/build/test fixes unless legacy
  reference code is intentionally being changed.

The CI format script normalizes CRLF/LF while comparing `gofmt` output, so a
failure means real formatting drift in active Go code.

## Logs Or Runtime Files Accumulate

Service logs default to `runtime/logs`. This folder is ignored by Git.

Preview cleanup:

```sh
go run ./tools/checks clean-runtime --dry-run
```

Then remove them:

```sh
go run ./tools/checks clean-runtime
```
