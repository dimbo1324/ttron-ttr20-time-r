import type { ScheduleMode } from "@/domain/monitoring";
import { useI18n } from "@/i18n";
import { ScheduleTimeline } from "@/shared/charts/charts";
import { useNow } from "@/shared/lib/useNow";
import { Choice, Segmented } from "@/shared/ui/controls";
import { Badge, Notice, Panel } from "@/shared/ui/Panel";
import { HEALTH_TONE } from "@/shared/ui/tone";
import { PollingBar } from "@/shell/PollingBar";
import { SourceNotice } from "@/shell/SourceNotice";
import { useSettingsControls, useTelemetry } from "@/telemetry/useTelemetry";
import {
  criticalsFor,
  INTERVAL_OPTIONS,
  offsetsFor,
  POLICY_OPTIONS,
  RETRY_DELAY_OPTIONS,
  RETRY_OPTIONS,
  TIMELINE_INTERVALS,
  timeoutsFor,
  warningsFor,
} from "./options";

export function GatewayCard() {
  const { t, format } = useI18n();
  const telemetry = useTelemetry();
  const settings = useSettingsControls(telemetry);
  const now = useNow();
  const { schedule, limits, thresholds, policy } = telemetry;
  const disabled = !settings.writable || settings.busy;
  const ms = (value: number) => format.duration(value);
  const times = (unit: string) => (value: number) => `${value} ${unit}`;

  return (
    <div className="flex flex-col gap-3">
      <SourceNotice telemetry={telemetry} />

      <Panel
        title={t.gateway.polling}
        actions={
          telemetry.deviceName && (
            <span className="text-[11.5px] text-ink-mute">
              {t.source.controlledDevice}: <span className="text-ink">{telemetry.deviceName}</span>
            </span>
          )
        }
      >
        <PollingBar telemetry={telemetry} />
        {telemetry.source === "live" && !settings.writable && (
          <p className="mt-2 text-[11.5px] text-ink-mute">{t.source.readOnly}</p>
        )}
        {telemetry.settingsError && (
          <div className="mt-3">
            <Notice tone="bad" title={t.source.settingsRejected}>
              <p className="mt-1 font-mono text-[11.5px]">{telemetry.settingsError}</p>
            </Notice>
          </div>
        )}
      </Panel>

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel
          title={t.gateway.schedule}
          hint={schedule.mode === "aligned" ? t.gateway.alignedHint : t.gateway.intervalHint}
        >
          <div className="flex flex-col gap-3">
            <Segmented<ScheduleMode>
              label={t.gateway.scheduleMode}
              value={schedule.mode}
              disabled={disabled}
              onChange={(scheduleMode) => settings.apply({ scheduleMode })}
              options={[
                { value: "interval", label: t.gateway.interval },
                { value: "aligned", label: t.gateway.aligned },
              ]}
            />
            <Choice
              label={t.gateway.intervalMs}
              value={schedule.intervalMs}
              options={INTERVAL_OPTIONS}
              format={ms}
              disabled={disabled}
              onChange={(intervalMs) => settings.apply({ intervalMs })}
            />
            <Choice
              label={t.gateway.offsetMs}
              value={schedule.offsetMs}
              options={offsetsFor(schedule.intervalMs)}
              format={ms}
              disabled={disabled || schedule.mode !== "aligned"}
              onChange={(offsetMs) => settings.apply({ offsetMs })}
            />
          </div>
        </Panel>

        <Panel title={t.gateway.limits} hint={t.gateway.retryHint}>
          <div className="flex flex-col gap-3">
            <Choice
              label={t.gateway.requestTimeout}
              value={limits.requestTimeoutMs}
              options={timeoutsFor(schedule.intervalMs)}
              format={ms}
              disabled={disabled}
              onChange={(requestTimeoutMs) => settings.apply({ requestTimeoutMs })}
            />
            <Choice
              label={t.gateway.retryAttempts}
              value={limits.retryAttempts}
              options={RETRY_OPTIONS}
              format={String}
              disabled={disabled}
              onChange={(retryAttempts) => settings.apply({ retryAttempts })}
            />
            <Choice
              label={t.gateway.retryDelay}
              value={limits.retryDelayMs}
              options={RETRY_DELAY_OPTIONS}
              format={ms}
              disabled={disabled}
              onChange={(retryDelayMs) => settings.apply({ retryDelayMs })}
            />
          </div>
        </Panel>

        <Panel title={t.gateway.thresholds}>
          <div className="flex flex-col gap-3">
            <Choice
              label={t.gateway.warn}
              value={thresholds.warnMs}
              options={warningsFor(thresholds.criticalMs)}
              format={ms}
              disabled={disabled}
              onChange={(warnMs) => settings.apply({ warnMs })}
            />
            <Choice
              label={t.gateway.critical}
              value={thresholds.criticalMs}
              options={criticalsFor(thresholds.warnMs)}
              format={ms}
              disabled={disabled}
              onChange={(criticalMs) => settings.apply({ criticalMs })}
            />
          </div>
        </Panel>

        <Panel
          title={t.gateway.policy}
          actions={
            <Badge tone={HEALTH_TONE[telemetry.health.state]}>
              {t.states[telemetry.health.state]}
            </Badge>
          }
        >
          <div className="flex flex-col gap-3">
            <Choice
              label={t.gateway.degradeAfter}
              value={policy.degradeAfter}
              options={POLICY_OPTIONS}
              format={times(t.gateway.failures)}
              disabled={disabled}
              onChange={(degradeAfter) => settings.apply({ degradeAfter })}
            />
            <Choice
              label={t.gateway.offlineAfter}
              value={policy.offlineAfter}
              options={POLICY_OPTIONS.filter((value) => value >= policy.degradeAfter)}
              format={times(t.gateway.failures)}
              disabled={disabled}
              onChange={(offlineAfter) => settings.apply({ offlineAfter })}
            />
            <Choice
              label={t.gateway.recoverAfter}
              value={policy.recoverAfter}
              options={POLICY_OPTIONS}
              format={times(t.gateway.successes)}
              disabled={disabled}
              onChange={(recoverAfter) => settings.apply({ recoverAfter })}
            />
          </div>
        </Panel>
      </div>

      <Panel title={t.gateway.timeline} hint={t.gateway.timelineHint}>
        <ScheduleTimeline
          ticks={telemetry.ticks}
          now={now}
          spanMs={Math.max(1, schedule.intervalMs) * TIMELINE_INTERVALS}
          nextPollAt={telemetry.running ? schedule.nextPollAt : 0}
          label={t.gateway.timeline}
        />
      </Panel>
    </div>
  );
}
