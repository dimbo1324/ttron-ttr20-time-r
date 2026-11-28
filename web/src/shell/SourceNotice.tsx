import { useI18n } from "@/i18n";
import { Notice } from "@/shared/ui/Panel";
import type { Telemetry } from "@/telemetry/types";

export const START_STACK_COMMAND = "docker compose up --build";

/** What a card says when the live source has nothing to show, and why. */
export function SourceNotice({ telemetry }: { telemetry: Telemetry }) {
  const { t } = useI18n();
  if (telemetry.source !== "live") return null;

  if (telemetry.link === "unreachable") {
    return (
      <Notice tone="bad" title={t.source.unreachableTitle}>
        <p className="mt-1">{t.source.unreachableBody}</p>
        <code className="mt-1.5 block font-mono text-[11.5px] text-ink">{START_STACK_COMMAND}</code>
        {telemetry.error && (
          <p className="mt-1.5 font-mono text-[11px] text-ink-mute">{telemetry.error}</p>
        )}
      </Notice>
    );
  }

  if (telemetry.error) {
    return (
      <Notice tone="warn" title={t.source.upstreamError}>
        <p className="mt-1 font-mono text-[11.5px]">{telemetry.error}</p>
      </Notice>
    );
  }
  return null;
}
