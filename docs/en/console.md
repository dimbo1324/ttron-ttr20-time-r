# Web console

**English** · [Русский](../console.md)

A single-page operator console under `web/`, built with Vite, React 19,
TypeScript, Tailwind CSS 4 and Zustand. It shows the whole exchange between the
gateway and the device, frame by frame, and can drive either a model of the
stack running in the browser or a real Go stack.

![The overview card, Midnight theme](../media/en/overview.png)

## Running it

```sh
pnpm --dir web install
pnpm --dir web dev
```

Then open `http://localhost:3000`. Node 24 and pnpm 12 are required; the exact
pnpm version is pinned by `packageManager` in `web/package.json`.

Or everything at once, in Docker — see [Docker](docker.md):

```sh
docker compose up --build
```

## The card deck

The console is a horizontal deck of six cards. One card is open at a time; the
others sit beside it as narrow spines, and the rail at the bottom shows where
you are.

| # | Card | What it is for |
| --- | --- | --- |
| 01 | Overview | clock skew and drift, availability, schedule, counters, identity, fleet |
| 02 | Monitor | the frame log with filtering, a decoder for any row, a sequence diagram |
| 03 | Gateway | start/stop, schedule, timeouts and retries, clock thresholds, health policy |
| 04 | Emulator | one-click fault scenarios, line faults, device clock, nameplate |
| 05 | Analyzer | decode or build a frame byte by byte; scan a raw byte stream |
| 06 | Reference | the protocol from zero, with a live checksum calculator |

Moving around:

| Input | Effect |
| --- | --- |
| `←` / `→` | previous / next card (wraps around) |
| `1`–`6` | jump to a card |
| `Home` / `End` | first / last card |
| `G` | open or close the grid of all cards; `Esc` closes it |
| horizontal wheel or trackpad swipe, touch swipe | previous / next card |
| a spine, a rail segment or a grid tile | open that card |

Keys are ignored while typing in a field. The open card is reflected in the URL
hash (`#monitor`), so a link opens the same card.

## Themes and language

Two monochrome themes — **Midnight** (near-black and navy) and **Paper**
(white and grey with navy type) — toggled from the header. State colours are
kept as desaturated tints so the palette stays monochrome.

The interface is in Russian and English (the RU/EN switch in the header).
Russian is the default; English is chosen when the browser prefers English.
Theme, language, data source and the open card are remembered in
`localStorage`.

![The overview card, Paper theme](../media/en/overview-paper.png)

## Data sources

The header switch selects where every number comes from. Both sources are
projected into one `Telemetry` shape (`web/src/telemetry/types.ts`), so the
cards never know which one they are drawing.

**Bench** — a working model of the device, the line and the gateway running in
the browser (`web/src/domain/bench`). It needs no backend. Frames are built
with the same FT1.2 encoder the analyzer decodes with, faults behave as on the
wire, and the schedule, retry, clock and health rules mirror the Go packages.

**Live** — a running Go stack read over the HTTP API, refreshed once a second.
Start the three services (or use Compose):

```sh
go run ./cmd/ft12-emulator -grpc-listen 127.0.0.1:9100
go run ./cmd/ft12-gateway -grpc-listen 127.0.0.1:9200 -devices examples/devices.demo.json
go run ./cmd/ft12-api -http-listen 127.0.0.1:8080 -emulator-grpc 127.0.0.1:9100 -gateway-grpc 127.0.0.1:9200
```

With the demo inventory the overview gains a fleet table: two devices
answering and one aimed at a closed port that goes degraded, then offline.

### How requests reach the API

The browser only talks to the console's own origin. `/upstream/*` is forwarded
to ft12-api — by the Vite dev server in development (`FT12_API_URL`, default
`http://127.0.0.1:8080`) and by nginx in the container. No CORS is involved,
and the API never has to be exposed publicly.

Every response is validated with Zod at the boundary
(`web/src/api/schema.ts`): missing fields from an older gateway default to
zero, a structurally wrong shape fails loudly. A bare 5xx from the proxy reads
as "API unreachable"; an error with the API's own envelope reads as the API
answering with a failure.

### What the live source can change

Start and stop polling; the emulator's fault mode (delay, corrupt checksum,
fragmentation, silence, drop after request); and the gateway's schedule,
request timeout, retry budget, clock thresholds and health policy. Changes
apply to the running processes immediately. The gateway validates the whole
configuration first, so a refused value changes nothing and the reason is
shown on the gateway card.

Fault sliders are optimistic and debounced — dragging one sends a single
request — and roll back if the emulator refuses. Settings are never shown as
applied before the gateway confirms them.

In inventory mode the control plane is bound to the primary device (the first
by id); the gateway card names it. The device clock offset and drift are
bench-only: the Go emulator answers with its host clock.

When the API is not answering, every card says so and shows how to start the
stack, instead of rendering zeros that would look like a healthy idle gateway.

## Code layout

| Path | Contents |
| --- | --- |
| `src/domain/ft12` | frame codec, checksums, commands, hex parsing |
| `src/domain/monitoring` | schedule, clock skew and drift, health state machine |
| `src/domain/bench` | the pure bench engine: one poll cycle with retries and faults |
| `src/api` | the HTTP client and its Zod schemas |
| `src/telemetry` | bench and live projections, control mappings, the React hooks |
| `src/store` | Zustand stores: bench, live poller, preferences |
| `src/shell` | the deck, rail, grid, top bar and their navigation rules |
| `src/features` | one folder per card |
| `src/shared` | UI primitives, SVG charts, formatting, storage helpers |
| `src/i18n` | English (canonical, defines the type) and Russian dictionaries |

Everything with logic in it — the codec, the engine, the projections, the
navigation rules — is a pure function tested without rendering.

## Checks

```sh
pnpm --dir web typecheck   # tsc -b, strict
pnpm --dir web lint        # Biome
pnpm --dir web test        # Vitest + Testing Library (jsdom)
pnpm --dir web test:cov    # with coverage thresholds
pnpm --dir web build       # the production bundle the image serves
pnpm --dir web check       # all of the above except coverage
```

Coverage is written to `runtime/reports/web-coverage/` and must stay above
80 % of lines, statements and functions and 75 % of branches.

## Screenshots

The images on this page come from a script, not a snipping tool — see
[tools/docmedia](../../tools/docmedia/README.en.md).
