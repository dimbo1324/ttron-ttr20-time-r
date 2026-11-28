import { useEffect, useMemo, useRef, useState } from "react";
import type { LogEvent } from "@/domain/events";
import { decodeFrame, formatHex } from "@/domain/ft12";
import { useI18n } from "@/i18n";
import { cn } from "@/shared/lib/cn";
import { Button, Field, Segmented, Toggle } from "@/shared/ui/controls";
import { EmptyState, Panel } from "@/shared/ui/Panel";
import { DIRECTION_TEXT } from "@/shared/ui/tone";
import { SourceNotice } from "@/shell/SourceNotice";
import { useBenchStore } from "@/store/benchStore";
import { useTelemetry } from "@/telemetry/useTelemetry";
import { FrameInspector } from "../analyzer/FrameView";
import { DIRECTION_FILTERS, type DirectionFilter, filterEvents } from "./eventFilter";
import { SequenceDiagram } from "./SequenceDiagram";

/** Rows rendered at most; the store keeps more, the eye does not need them. */
export const MONITOR_VISIBLE_ROWS = 250;

function useEventText() {
  const { t } = useI18n();
  return (event: LogEvent): string => {
    if (event.note) {
      const args = event.noteArgs ? `: ${event.noteArgs.from} → ${event.noteArgs.to}` : "";
      return `${t.events.notes[event.note]}${args}`;
    }
    if (event.errorCode) return t.events.errors[event.errorCode];
    if (event.detail) return event.detail;
    return formatHex(event.bytes);
  };
}

export function MonitorCard() {
  const { t, format } = useI18n();
  const telemetry = useTelemetry();
  const clearEvents = useBenchStore((s) => s.clearEvents);
  const describe = useEventText();

  const [direction, setDirection] = useState<DirectionFilter>("all");
  const [query, setQuery] = useState("");
  const [follow, setFollow] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const visible = useMemo(
    () => filterEvents(telemetry.events, { direction, query }).slice(-MONITOR_VISIBLE_ROWS),
    [telemetry.events, direction, query],
  );
  const selected = telemetry.events.find((event) => event.id === selectedId) ?? null;
  const lastId = visible.at(-1)?.id;

  useEffect(() => {
    const list = listRef.current;
    if (follow && list && lastId !== undefined) list.scrollTop = list.scrollHeight;
  }, [follow, lastId]);

  const directionLabel = (value: DirectionFilter) =>
    value === "all" ? t.monitor.all : t.directions[value];

  return (
    <div className="flex flex-col gap-3">
      <SourceNotice telemetry={telemetry} />

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <Field label={t.monitor.search} value={query} onChange={setQuery} mono={false} />
        </div>
        <Segmented
          label={t.monitor.direction}
          value={direction}
          onChange={setDirection}
          options={DIRECTION_FILTERS.map((value) => ({ value, label: directionLabel(value) }))}
        />
        <div className="w-28">
          <Toggle label={t.monitor.autoscroll} checked={follow} onChange={setFollow} />
        </div>
        {telemetry.source === "bench" && (
          <Button variant="ghost" onClick={clearEvents} disabled={telemetry.events.length === 0}>
            {t.common.clear}
          </Button>
        )}
      </div>

      <div className="grid gap-3 xl:grid-cols-[1.5fr_1fr]">
        <Panel
          title={t.cards.monitor.title}
          actions={
            <span className="tabular font-mono text-[11px] text-ink-mute">
              {visible.length} {t.monitor.shown} / {telemetry.events.length}
            </span>
          }
          bodyClassName="p-0"
        >
          <div ref={listRef} className="h-[420px] overflow-y-auto" role="log" aria-live="off">
            {telemetry.events.length === 0 ? (
              <EmptyState>{t.monitor.empty}</EmptyState>
            ) : visible.length === 0 ? (
              <EmptyState>{t.monitor.noMatch}</EmptyState>
            ) : (
              <ul className="font-mono text-[11.5px]">
                {visible.map((event) => (
                  <li key={event.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(event.id)}
                      aria-pressed={event.id === selectedId}
                      className={cn(
                        "grid w-full grid-cols-[6.5rem_2.5rem_7.5rem_1fr_4.5rem] items-baseline gap-2 border-b border-line px-3 py-1 text-left transition-colors hover:bg-hover",
                        event.id === selectedId && "bg-accent-soft",
                      )}
                    >
                      <span className="tabular text-ink-mute">{format.clock(event.at)}</span>
                      <span className={cn("font-semibold", DIRECTION_TEXT[event.direction])}>
                        {t.directions[event.direction]}
                      </span>
                      <span className="truncate text-ink-soft">{event.command}</span>
                      <span className="truncate">{describe(event)}</span>
                      <span className="tabular text-right text-ink-mute">
                        {event.latencyMs !== undefined ? format.duration(event.latencyMs) : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Panel>

        <div className="flex flex-col gap-3">
          <Panel title={t.monitor.detail}>
            {selected && selected.bytes.length > 0 ? (
              <FrameInspector decoded={decodeFrame(selected.bytes, telemetry.checksumMode)} />
            ) : selected ? (
              <p className="text-[12.5px] text-ink-soft">{describe(selected)}</p>
            ) : (
              <p className="text-[12.5px] text-ink-mute">{t.monitor.detailHint}</p>
            )}
          </Panel>
          <Panel title={t.monitor.sequence} hint={t.monitor.sequenceHint}>
            <SequenceDiagram events={telemetry.events} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
