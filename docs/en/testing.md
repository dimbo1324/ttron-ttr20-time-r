# Testing

**English** · [Русский](../testing.md)

About 500 Go tests across 74 files and about 180 Vitest tests for the console.
Both suites run on every push; see [CI](ci.md).

## Running them

```sh
go test ./...
go test -race ./...          # needs cgo; see CI for the container variant
pnpm --dir web test
pnpm --dir web test:cov      # with coverage thresholds
```

Everything a release gate checks, in one command:

```sh
go run ./tools/checks release
```

## What is covered

**The protocol core.** Additive checksum and CRC-16/Modbus against fixed
vectors, frame encode and decode with every typed validation error, the
streaming parser against fragmentation, noise, several frames per chunk and
resynchronisation, read-time and read-identity payloads, and the codec.

**The gateway's reasoning**, each package against a table rather than a live
device: schedule instants for both modes, the retry budget and backoff, skew
classification on a median, drift with its fit and the minimum span it needs,
health hysteresis and latency percentiles, and the device inventory.

**The services.** The emulator under every fault mode, its history and
counters; `Stop` before `Start` and a refused configuration. Gateway polling,
timeouts, backoff, reconnects, settings changed mid-poll from several
goroutines, and `Stop` called concurrently by several callers. The standalone
client against an in-memory device: success, retries, timeouts, cancellation.

**The adapters.** Both gRPC control APIs and their mappers; HTTP DTOs,
handlers, the error envelope, exports, limits and body size; the middleware
chain (request ids, security headers, panic recovery, CORS, logging and
metrics); the metrics registry including its series cap and concurrent use;
the HTTP server's start, serve and graceful stop; and the health-check binary.

**Repository plumbing.** Config loading and validation, lifecycle groups and
exit codes, the event ring, logging helpers, hex dumps and the repository's own
checks.

**The console.**

- `domain/` — the TypeScript FT1.2 codec against the same vectors as Go, the
  monitoring maths (median, percentiles, least squares, schedule, clock,
  health state machine), and the bench engine with an injected random source:
  every fault path, retry backoff timings, reconnects, identity probing, event
  ids and log bounds.
- `api/` — the client against a fake `fetch`: envelopes, offline detection,
  network failure and response-shape validation.
- `telemetry/` — both projections and every control translation.
- `store/` — the bench store with an injected clock, and the live poller:
  partial failure, single-flight refresh, stale responses discarded after a
  reset, debounced and rolled-back fault writes, settings errors.
- `shell/` — navigation rules (keys, wrapping, gestures, grid).
- `app/` — the whole app in jsdom: navigation by keys and wheel, the grid,
  themes and language, a bench cycle visible in the overview and monitor,
  fault scenarios, gateway settings, the analyzer, the checksum calculator, and
  the live source with the API down.

## Coverage

```sh
make reports
go run ./tools/checks coverage --min 70
```

Go: about **84 %** of hand-written statements, against a floor of 70 %.
Generated protobuf is reported separately, because folding it in makes a
number that moves with the schema rather than with the tests.

Console: about **95 %** of lines; Vitest fails below 80 % of lines,
statements and functions or 75 % of branches.

The Go profile is measured with `-coverpkg=./...` so a package counts as
covered by whichever test exercises it. Every test binary then reports every
package, so the coverage subcommand folds repeated spans before counting.

## Docker

```sh
docker compose up -d --build --wait
curl http://127.0.0.1:8080/api/v1/ready
curl http://127.0.0.1:3000/healthz
curl http://127.0.0.1:3000/upstream/api/v1/health
docker compose down -v
```

The last request goes through the console's nginx proxy, the path a browser
takes.

## Manual smoke

Worth doing before a release, in a browser:

- both data sources, both themes and both languages on every card;
- every fault scenario switched on from the emulator card, and its effect in
  the monitor;
- the live source with the API stopped — the console must say so, not render
  zeros;
- keyboard, wheel and touch navigation, and the grid;
- no text overflow or overlapping elements at 1280 px and on a phone.
