# CI

**English** · [Русский](../ci.md)

Three workflows. `ci.yml` runs on every push and every pull request against
`main`; `security.yml` runs on pushes to `main`, pull requests, weekly and on
demand; `release.yml` runs on a tag.

Workflow permissions are read-only except where a job needs more and says so —
the release workflow to publish, CodeQL to upload its results. Concurrency
cancels older runs for the same ref. Every action is on a major that runs on
the Node 24 runtime (`actions/*@v7`, `pnpm/action-setup@v6`,
`github/codeql-action@v4`, …), and Dependabot keeps them current.

## Every push — `ci.yml`

| Job | Runner | What it establishes |
| --- | --- | --- |
| `backend` | Ubuntu, Windows, macOS | `gofmt`, `go vet`, `go test ./...`, `go build ./...` |
| `race` | Ubuntu | `go test -race ./...` |
| `lint` | Ubuntu | golangci-lint (pinned) |
| `repository` | Ubuntu | dependency boundaries, no source hidden from git, Markdown links, cleanup dry-run |
| `frontend` | Ubuntu | `tsc`, Biome, Vitest with coverage thresholds, the production build |
| `coverage` | Ubuntu | Go coverage measured, a 70 % floor enforced, the report kept |
| `docker` | Ubuntu | both Compose files validated, all images built, the stack started and smoke-tested |

The backend matrix is three operating systems because the project is developed
on Windows and deployed on Linux, and the differences that bite — line
endings, path separators — bite at the boundary between them.

The `docker` job waits for every health check (`docker compose up --wait`),
then queries the API and the console, including the API **through the
console's nginx proxy** — the path a browser takes.

## Security — `security.yml`

| Job | What it looks for |
| --- | --- |
| `govulncheck` | Go advisories reachable from this code, against the toolchain `go.mod` names |
| `npm-audit` | high and critical advisories in the console's production dependencies |
| `codeql` | Go and TypeScript, `security-and-quality` queries |

The weekly run is the point: code that has not changed still becomes
vulnerable. A standard-library advisory is fixed by bumping the `go` directive
in `go.mod` (and the `golang` base image digest); a module advisory by
`go get -u`; an npm one by updating `web/package.json` and the lockfile.

Dependabot (`.github/dependabot.yml`) opens the updates weekly: Go modules, npm
(React majors grouped on their own), GitHub Actions and Docker base images.

## Every tag — `release.yml`

On `v*`:

1. **verify** — the full gate again, Go and console.
2. **binaries** — linux/amd64, linux/arm64, windows/amd64, darwin/arm64, with
   SHA-256 sums.
3. **images** — multi-architecture images to GHCR with an SBOM and a
   provenance attestation, scanned with Trivy into the security tab.
4. **release** — the GitHub release, with notes taken from this version's
   section of [CHANGELOG.md](../../CHANGELOG.en.md).

It can be rehearsed without spending a version number: run it from the Actions
tab with **Publish** left off. See [Release](release.md).

## The same thing locally

```sh
go run ./tools/checks release
golangci-lint run ./...
go test -race ./...
pnpm --dir web check
docker compose config
```

`go test -race` needs cgo and a C compiler. Without one (a plain Windows
setup), run it in the Go image:

```sh
docker run --rm -v "$PWD:/src" -w /src golang:1.27-bookworm go test -race ./...
```

## Formatting and line endings

The format check compares `gofmt` output after normalising CRLF/LF, so a
Windows checkout does not fail on line endings alone while real formatting
drift still does. `.gitattributes` pins LF for the text formats in use.
