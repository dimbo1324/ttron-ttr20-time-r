import { useI18n } from "@/i18n";
import { OutcomeStrip, SkewChart, SkewGauge, Sparkline } from "@/shared/charts/charts";
import { useNow } from "@/shared/lib/useNow";
import { Badge, Metric, Panel } from "@/shared/ui/Panel";
import { CLOCK_TONE, HEALTH_TONE } from "@/shared/ui/tone";
import { PollingBar } from "@/shell/PollingBar";
import { SourceNotice } from "@/shell/SourceNotice";
import { useTelemetry } from "@/telemetry/useTelemetry";
import { FleetPanel } from "./FleetPanel";

const ROUND_TRIP_SPARK_POINTS = 40;

export function OverviewCard() {
  const { t, format } = useI18n();
  const telemetry = useTelemetry();
  const now = useNow();
  const { clock, health, counters, schedule, identity, thresholds } = telemetry;
  const none = t.common.none;

  const untilNext = schedule.nextPollAt > now ? schedule.nextPollAt - now : 0;
  const roundTrips = telemetry.samples.slice(-ROUND_TRIP_SPARK_POINTS).map((s) => s.roundTripMs);

  return (
    <div className="flex flex-col gap-3">
      <SourceNotice telemetry={telemetry} />
      <PollingBar telemetry={telemetry} />

      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Panel
          title={t.overview.skew}
          hint={t.overview.skewHint}
          actions={<Badge tone={CLOCK_TONE[clock.state]}>{t.states[clock.state]}</Badge>}
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <p className="tabular font-mono text-4xl font-light tracking-tight">
              {clock.samples > 0 ? format.duration(clock.skewMs, { signed: true }) : none}
            </p>
            <dl className="grid grid-cols-2 gap-6 text-right">
              <Metric
                label={t.overview.median}
                value={format.duration(clock.medianMs, { signed: true })}
                sub={`${t.overview.range} ${format.duration(clock.minMs)} … ${format.duration(clock.maxMs)}`}
              />
              <Metric
                label={t.overview.drift}
                value={clock.driftDetermined ? format.driftPerDay(clock.driftPerDayMs) : none}
                sub={
                  clock.driftDetermined
                    ? `${t.overview.fit} ${clock.fit.toFixed(2)}`
                    : t.overview.driftUndetermined
                }
              />
            </dl>
          </div>
          <div className="mt-4">
            <SkewGauge valueMs={clock.medianMs} thresholds={thresholds} label={t.overview.skew} />
          </div>
          <div className="mt-4">
            <SkewChart
              samples={telemetry.samples}
              thresholds={thresholds}
              label={t.overview.skewHistory}
              emptyText={t.overview.noSamples}
            />
          </div>
        </Panel>

        <div className="flex flex-col gap-3">
          <Panel
            title={t.overview.availability}
            actions={<Badge tone={HEALTH_TONE[health.state]}>{t.states[health.state]}</Badge>}
          >
            <dl className="grid grid-cols-2 gap-4">
              <Metric
                label={t.overview.availability}
                value={health.windowSamples > 0 ? format.percent(health.availability) : none}
                sub={`${health.windowSamples}`}
              />
              <Metric
                label={t.overview.latency}
                value={`${format.duration(health.latencyP50Ms)} / ${format.duration(health.latencyP95Ms)}`}
              />
            </dl>
            <p className="mt-3 mb-1 text-[10.5px] uppercase tracking-[0.1em] text-ink-mute">
              {t.overview.outcomes}
            </p>
            <OutcomeStrip window={health.window} label={t.overview.outcomes} />
          </Panel>

          <Panel title={t.overview.schedule}>
            <dl className="grid grid-cols-2 gap-4">
              <Metric
                label={t.overview.nextPoll}
                value={telemetry.running && untilNext > 0 ? format.duration(untilNext) : none}
                sub={schedule.mode === "aligned" ? t.gateway.aligned : t.gateway.interval}
              />
              <Metric label={t.overview.roundTrip} value={format.duration(clock.roundTripMs)} />
              <Metric
                label={t.overview.deviceTime}
                value={
                  telemetry.lastDeviceTime ? format.clock(telemetry.lastDeviceTime, false) : none
                }
              />
              <Metric
                label={t.overview.lastCycle}
                value={telemetry.lastCycleAt ? format.clock(telemetry.lastCycleAt) : none}
              />
            </dl>
            <div className="mt-3">
              <Sparkline values={roundTrips} label={t.overview.roundTrip} />
            </div>
          </Panel>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-[1.4fr_1fr]">
        <Panel title={t.overview.counters}>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Metric
              label={t.overview.successfulReads}
              value={format.count(counters.successfulReads)}
            />
            <Metric
              label={t.overview.failedReads}
              value={format.count(counters.failedReads)}
              tone={counters.failedReads > 0 ? "warn" : "neutral"}
            />
            <Metric label={t.overview.retries} value={format.count(counters.retries)} />
            <Metric
              label={t.overview.protocolErrors}
              value={format.count(counters.protocolErrors)}
              tone={counters.protocolErrors > 0 ? "bad" : "neutral"}
            />
            <Metric label={t.overview.reconnects} value={format.count(counters.reconnects)} />
            <Metric label={t.overview.connections} value={format.count(counters.connections)} />
          </dl>
        </Panel>

        <Panel title={t.overview.identity}>
          {identity ? (
            <dl className="grid grid-cols-3 gap-4">
              <Metric label={t.overview.model} value={identity.model} />
              <Metric label={t.overview.serial} value={identity.serial} />
              <Metric label={t.overview.firmware} value={identity.firmware} />
            </dl>
          ) : (
            <p className="text-[12.5px] text-ink-mute">{t.overview.identityUnknown}</p>
          )}
          <p className="mt-3 text-[11.5px] text-ink-mute">
            {t.overview.checksum}:{" "}
            <span className="font-mono text-ink">{telemetry.checksumMode}</span>
            {telemetry.target && (
              <>
                {" · "}
                {t.gateway.target}: <span className="font-mono text-ink">{telemetry.target}</span>
              </>
            )}
          </p>
        </Panel>
      </div>

      {telemetry.fleet && <FleetPanel fleet={telemetry.fleet} />}
    </div>
  );
}
