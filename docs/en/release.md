# Release

**English** · [Русский](../release.md)

This project is currently prepared for an initial portfolio/MVP release. The
recommended first public version tag is `v0.1.0`.

## Versioning

Use semantic versioning for public tags:

- `v0.1.0`: initial portfolio release.
- Patch versions: documentation, CI, bug fixes that do not change protocol/API contracts.
- Minor versions: new optional features or non-breaking API additions.
- Major versions: breaking protocol, API, or deployment changes.

Go binaries expose build metadata through `/health` for the API. Docker builds
can pass `VERSION`, `COMMIT`, and `BUILD_DATE` build args.

## Cutting A Release

Push a tag and the pipeline does the rest:

```sh
git tag v0.2.0
git push origin v0.2.0
```

`.github/workflows/release.yml` re-runs the full gate first -- a tag is a
promise, and CI running afterwards is a promise made before it was checked --
then builds binaries for linux/amd64, linux/arm64, windows/amd64 and
darwin/arm64 with checksums, publishes multi-architecture images to GHCR with
an SBOM and a provenance attestation, scans them, and creates the GitHub
release from this version's section of `CHANGELOG.md` (the Russian changelog,
which is the primary one; `CHANGELOG.en.md` mirrors it).

To rehearse the whole thing without spending a version number, run the
workflow by hand from the Actions tab with **Publish** left off: it builds and
scans everything and pushes nothing.

## Local Release Check

```sh
go run ./tools/checks release
```

It runs formatting, architecture boundaries, documentation links, `go vet`, the
test suite, the build, Compose configuration and a cleanup dry-run, in that
order -- cheapest first, so a missing `gofmt` is a five-second answer rather
than one that arrives after a Compose build. Compose stages are skipped with a
note when Docker is not installed. Image builds and smoke tests are still worth
running before tagging.

## Manual Docker Smoke

```powershell
docker compose config
docker compose build
docker compose up -d
curl http://127.0.0.1:8080/health
curl http://127.0.0.1:8080/api/v1/ready
curl http://127.0.0.1:8080/api/v1/overview
curl http://127.0.0.1:8080/api/v1/events
curl http://127.0.0.1:8080/api/v1/export/events.json
curl http://127.0.0.1:8080/api/v1/export/events.csv
curl http://127.0.0.1:8080/api/v1/export/overview.json
curl http://127.0.0.1:8080/metrics
docker compose down -v
```

Optional Prometheus config:

```powershell
docker compose --profile observability config
```

## GitHub Release Flow

1. Ensure `main` is green in GitHub Actions.
2. Run the local release check.
3. Run Docker Compose smoke if Docker is available.
4. Review [CHANGELOG.md](../../CHANGELOG.en.md).
5. Choose the version, for example `v0.1.0`.
6. Tag:

```powershell
git tag -a v0.1.0 -m "v0.1.0"
git push origin v0.1.0
```

7. Create a GitHub release from the tag.
8. Include release notes from [CHANGELOG.md](../../CHANGELOG.en.md).
9. Verify the Docker quick start from a fresh clone.

Binaries, images and the release notes are produced by the workflow; steps 1
to 8 are the judgement it cannot make.

## Release Notes Checklist

- Scope summary.
- Supported commands/services.
- Docker Compose quick start.
- Known limitations.
- Security notes: no auth/TLS/persistence yet.
- Links to docs and examples.
