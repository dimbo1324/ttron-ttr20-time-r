import { Play, RotateCcw, Square, Zap } from "lucide-react";
import { useI18n } from "@/i18n";
import { Button } from "@/shared/ui/controls";
import { Badge } from "@/shared/ui/Panel";
import { useBenchStore } from "@/store/benchStore";
import type { Telemetry } from "@/telemetry/types";
import { usePollingControls } from "@/telemetry/useTelemetry";

/** Start, stop and (bench only) poll-now and reset, routed to the selected source. */
export function PollingBar({ telemetry }: { telemetry: Telemetry }) {
  const { t } = useI18n();
  const controls = usePollingControls();
  const pollNow = useBenchStore((s) => s.pollNow);
  const live = telemetry.source === "live";
  const blocked = controls.busy || (live && telemetry.link !== "ready");

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge tone={telemetry.running ? "ok" : "neutral"}>
        {telemetry.running ? t.common.running : t.common.stopped}
      </Badge>
      {telemetry.running ? (
        <Button onClick={controls.stop} disabled={blocked}>
          <Square className="h-3 w-3" />
          {t.common.stop}
        </Button>
      ) : (
        <Button variant="solid" onClick={controls.start} disabled={blocked}>
          <Play className="h-3 w-3" />
          {t.common.start}
        </Button>
      )}
      {!live && (
        <Button variant="ghost" onClick={pollNow} disabled={!telemetry.running}>
          <Zap className="h-3 w-3" />
          {t.common.pollNow}
        </Button>
      )}
      {controls.reset ? (
        <Button variant="ghost" onClick={controls.reset}>
          <RotateCcw className="h-3 w-3" />
          {t.common.reset}
        </Button>
      ) : (
        <span className="text-[11px] text-ink-mute">{t.source.noReset}</span>
      )}
    </div>
  );
}
