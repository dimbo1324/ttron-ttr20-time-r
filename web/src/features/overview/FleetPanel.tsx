import { useI18n } from "@/i18n";
import { cn } from "@/shared/lib/cn";
import { Badge, EmptyState, Panel } from "@/shared/ui/Panel";
import { CLOCK_TONE, HEALTH_TONE } from "@/shared/ui/tone";
import type { FleetView } from "@/telemetry/types";

const HEADER_CELL =
  "px-2 py-1.5 text-left text-[10.5px] font-medium uppercase tracking-[0.08em] text-ink-mute";
const CELL = "px-2 py-1.5";

/** Every device an inventory-mode gateway polls. */
export function FleetPanel({ fleet }: { fleet: FleetView }) {
  const { t, format } = useI18n();
  const worst = fleet.devices.find((device) => device.id === fleet.worstDeviceId);

  return (
    <Panel
      title={t.fleet.title}
      actions={
        <span className="font-mono text-[11px] text-ink-mute">
          {fleet.online}/{fleet.degraded}/{fleet.offline}
        </span>
      }
      bodyClassName="p-0"
    >
      {fleet.devices.length === 0 ? (
        <EmptyState>{t.fleet.empty}</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead className="border-b border-line">
              <tr>
                <th className={HEADER_CELL}>{t.fleet.device}</th>
                <th className={HEADER_CELL}>{t.fleet.target}</th>
                <th className={HEADER_CELL}>{t.fleet.state}</th>
                <th className={HEADER_CELL}>{t.fleet.clock}</th>
                <th className={cn(HEADER_CELL, "text-right")}>{t.fleet.skew}</th>
                <th className={cn(HEADER_CELL, "text-right")}>{t.fleet.availability}</th>
              </tr>
            </thead>
            <tbody>
              {fleet.devices.map((device) => (
                <tr key={device.id} className="border-b border-line last:border-0">
                  <td className={cn(CELL, "font-medium")}>{device.name}</td>
                  <td className={cn(CELL, "font-mono text-ink-soft")}>{device.target}</td>
                  <td className={CELL}>
                    <Badge tone={HEALTH_TONE[device.health]}>{t.states[device.health]}</Badge>
                  </td>
                  <td className={CELL}>
                    <Badge tone={CLOCK_TONE[device.clock]}>{t.states[device.clock]}</Badge>
                  </td>
                  <td className={cn(CELL, "tabular text-right font-mono")}>
                    {format.duration(device.skewMs, { signed: true })}
                  </td>
                  <td className={cn(CELL, "tabular text-right font-mono")}>
                    {format.percent(device.availability)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {worst && (
        <p className="border-t border-line px-3.5 py-2 text-[11.5px] text-ink-mute">
          {t.fleet.worst}: <span className="text-ink">{worst.name}</span>{" "}
          <span className="font-mono">{format.duration(fleet.worstSkewMs, { signed: true })}</span>
        </p>
      )}
    </Panel>
  );
}
