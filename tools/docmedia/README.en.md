# Documentation media

**English** · [Русский](README.md)

The console screenshots in `docs/media/` are produced by a script rather than
taken by hand: a stale screenshot looks authoritative and is silently wrong,
and re-running a script after an interface change takes a minute.

## What it produces

| File | What it shows |
| --- | --- |
| `overview.png` | the overview card, Midnight theme |
| `overview-paper.png` | the same card, Paper theme |
| `monitor.png` | the exchange monitor with a decoded frame |
| `gateway.png` | schedule, retries, clock thresholds, health policy |
| `emulator.png` | fault scenarios, line faults, device clock, nameplate |
| `analyzer.png` | the frame analyzer and builder |
| `reference.png` | the protocol reference |

## Running it

The script drives the console's built-in bench source, so only the console
has to be running — no Go services:

```sh
pnpm --dir web dev
```

Then, once:

```sh
npm --prefix tools/docmedia install
```

and:

```sh
node tools/docmedia/capture.mjs --base http://127.0.0.1:3000
```

It switches the bench to a one-second interval, lets it run for 25 seconds so
the charts have history, then photographs each card at 1440×900, scale 2.

An installed Chrome or Edge is used rather than a downloaded browser; edit
`CHROME_CANDIDATES` in `capture.mjs` if yours lives elsewhere.
