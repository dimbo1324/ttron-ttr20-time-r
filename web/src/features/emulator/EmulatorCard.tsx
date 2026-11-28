import { CHECKSUM_MODES, type ChecksumMode } from "@/domain/ft12";
import { MS_PER_SECOND } from "@/domain/monitoring";
import { useI18n } from "@/i18n";
import { Button, Field, Segmented, Slider, Toggle } from "@/shared/ui/controls";
import { Badge, Notice, Panel } from "@/shared/ui/Panel";
import { useBenchStore } from "@/store/benchStore";
import { FAULT_PRESETS, presetFaults } from "@/telemetry/controls";
import { countActiveFaults } from "@/telemetry/types";
import { useFaultControls, useTelemetry } from "@/telemetry/useTelemetry";

const DELAY_MAX_MS = 3000;
const DELAY_STEP_MS = 50;
const FRAGMENT_DELAY_MAX_MS = 500;
const FRAGMENT_DELAY_STEP_MS = 10;
const PROBABILITY_STEP = 0.05;
const CLOCK_OFFSET_LIMIT_MS = 60 * MS_PER_SECOND;
const CLOCK_OFFSET_STEP_MS = 500;
const CLOCK_DRIFT_LIMIT_MS = 120 * MS_PER_SECOND;
const CLOCK_DRIFT_STEP_MS = 1000;
const ADDRESS_MAX = 0xff;

export function EmulatorCard() {
  const { t, format } = useI18n();
  const telemetry = useTelemetry();
  const controls = useFaultControls(telemetry);
  const faults = telemetry.faults;
  const bench = telemetry.source === "bench";
  const disabled = !controls.writable;
  const active = countActiveFaults(faults);

  return (
    <div className="flex flex-col gap-3">
      {!controls.writable && <Notice tone="warn" title={t.source.emulatorUnavailable} />}

      <Panel
        title={t.emulator.presets}
        actions={
          <Badge tone={active > 0 ? "warn" : "ok"}>
            {active} {t.emulator.activeFaults}
          </Badge>
        }
      >
        <div className="flex flex-wrap gap-2">
          {FAULT_PRESETS.filter((preset) => controls.clockEditable || !preset.needsClock).map(
            (preset) => (
              <Button
                key={preset.key}
                disabled={disabled}
                onClick={() => controls.apply(presetFaults(preset))}
              >
                {t.emulator.presetNames[preset.key]}
              </Button>
            ),
          )}
        </div>
      </Panel>

      {faults && (
        <div className="grid gap-3 lg:grid-cols-2">
          <Panel title={t.emulator.line}>
            <div className="flex flex-col gap-4">
              <Slider
                label={t.emulator.responseDelay}
                value={faults.responseDelayMs}
                min={0}
                max={DELAY_MAX_MS}
                step={DELAY_STEP_MS}
                format={(value) => format.duration(value)}
                disabled={disabled}
                onChange={(responseDelayMs) => controls.apply({ responseDelayMs })}
              />
              <Slider
                label={t.emulator.badChecksum}
                value={faults.badChecksumProb}
                min={0}
                max={1}
                step={PROBABILITY_STEP}
                format={(value) => format.percent(value, 0)}
                disabled={disabled}
                onChange={(badChecksumProb) => controls.apply({ badChecksumProb })}
              />
              <Slider
                label={t.emulator.fragment}
                value={faults.fragmentProb}
                min={0}
                max={1}
                step={PROBABILITY_STEP}
                format={(value) => format.percent(value, 0)}
                disabled={disabled}
                onChange={(fragmentProb) => controls.apply({ fragmentProb })}
              />
              <Slider
                label={t.emulator.fragmentDelay}
                value={faults.fragmentDelayMs}
                min={0}
                max={FRAGMENT_DELAY_MAX_MS}
                step={FRAGMENT_DELAY_STEP_MS}
                format={(value) => format.duration(value)}
                disabled={disabled}
                onChange={(fragmentDelayMs) => controls.apply({ fragmentDelayMs })}
              />
              <Toggle
                label={t.emulator.noResponse}
                hint={t.emulator.noResponseHint}
                checked={faults.noResponse}
                disabled={disabled}
                onChange={(noResponse) => controls.apply({ noResponse })}
              />
              <Toggle
                label={t.emulator.closeAfterRequest}
                hint={t.emulator.closeAfterRequestHint}
                checked={faults.closeAfterRequest}
                disabled={disabled}
                onChange={(closeAfterRequest) => controls.apply({ closeAfterRequest })}
              />
            </div>
          </Panel>

          <div className="flex flex-col gap-3">
            <Panel
              title={t.emulator.clock}
              actions={!controls.clockEditable && <Badge>{t.source.benchOnly}</Badge>}
            >
              <div className="flex flex-col gap-4">
                <Slider
                  label={t.emulator.clockOffset}
                  value={faults.clockOffsetMs ?? 0}
                  min={-CLOCK_OFFSET_LIMIT_MS}
                  max={CLOCK_OFFSET_LIMIT_MS}
                  step={CLOCK_OFFSET_STEP_MS}
                  format={(value) => format.duration(value, { signed: true })}
                  disabled={!controls.clockEditable}
                  onChange={(clockOffsetMs) => controls.apply({ clockOffsetMs })}
                />
                <Slider
                  label={t.emulator.clockDrift}
                  value={faults.clockDriftPerDayMs ?? 0}
                  min={-CLOCK_DRIFT_LIMIT_MS}
                  max={CLOCK_DRIFT_LIMIT_MS}
                  step={CLOCK_DRIFT_STEP_MS}
                  format={(value) => format.driftPerDay(value)}
                  disabled={!controls.clockEditable}
                  onChange={(clockDriftPerDayMs) => controls.apply({ clockDriftPerDayMs })}
                />
              </div>
            </Panel>
            {bench ? (
              <BenchDevicePanel />
            ) : (
              <p className="px-1 text-[12px] text-ink-mute">{t.emulator.identityLive}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Nameplate, checksum mode and address: things only the simulated device has. */
function BenchDevicePanel() {
  const { t } = useI18n();
  const config = useBenchStore((s) => s.config);
  const setIdentity = useBenchStore((s) => s.setIdentity);
  const setChecksumMode = useBenchStore((s) => s.setChecksumMode);
  const setAdapterAddress = useBenchStore((s) => s.setAdapterAddress);

  return (
    <Panel title={t.emulator.identity}>
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-3 gap-2">
          <Field
            label={t.overview.model}
            value={config.identity.model}
            onChange={(model) => setIdentity({ model })}
          />
          <Field
            label={t.overview.serial}
            value={config.identity.serial}
            onChange={(serial) => setIdentity({ serial })}
          />
          <Field
            label={t.overview.firmware}
            value={config.identity.firmware}
            onChange={(firmware) => setIdentity({ firmware })}
          />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="mb-1 text-[12px] text-ink-soft">{t.emulator.checksumMode}</p>
            <Segmented<ChecksumMode>
              label={t.emulator.checksumMode}
              value={config.checksumMode}
              onChange={setChecksumMode}
              options={CHECKSUM_MODES.map((mode) => ({ value: mode, label: mode }))}
            />
          </div>
          <div className="w-40">
            <Slider
              label={t.emulator.address}
              value={config.adapterAddress}
              min={0}
              max={ADDRESS_MAX}
              step={1}
              format={(value) => `0x${value.toString(16).toUpperCase().padStart(2, "0")}`}
              onChange={setAdapterAddress}
            />
          </div>
        </div>
      </div>
    </Panel>
  );
}
