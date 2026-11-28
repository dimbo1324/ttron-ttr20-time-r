import type { LogEvent } from "@/domain/events";
import { useI18n } from "@/i18n";
import { DIRECTION_FILL } from "@/shared/ui/tone";
import { pairExchanges } from "./eventFilter";

export const SEQUENCE_EXCHANGES = 6;
const WIDTH = 320;
const ROW = 36;
const LANE_GATEWAY = 56;
const LANE_DEVICE = WIDTH - 56;
const TOP = 34;

/** The last exchanges as arrows between a gateway lane and a device lane. */
export function SequenceDiagram({ events }: { events: readonly LogEvent[] }) {
  const { t, format } = useI18n();
  const exchanges = pairExchanges(events, SEQUENCE_EXCHANGES);
  const height = TOP + Math.max(1, exchanges.length) * ROW + 6;

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${height}`}
      className="mx-auto w-full max-w-md"
      role="img"
      aria-label={t.monitor.sequence}
    >
      <text
        x={LANE_GATEWAY}
        y={12}
        textAnchor="middle"
        className="fill-[var(--c-ink-mute)] text-[10px]"
      >
        gateway
      </text>
      <text
        x={LANE_DEVICE}
        y={12}
        textAnchor="middle"
        className="fill-[var(--c-ink-mute)] text-[10px]"
      >
        device
      </text>
      <line x1={LANE_GATEWAY} x2={LANE_GATEWAY} y1={16} y2={height} stroke="var(--c-line-strong)" />
      <line x1={LANE_DEVICE} x2={LANE_DEVICE} y1={16} y2={height} stroke="var(--c-line-strong)" />
      {exchanges.map((exchange, index) => {
        const y = TOP + index * ROW;
        const reply = exchange.reply;
        const replyFill = reply ? DIRECTION_FILL[reply.direction] : "var(--c-ink-faint)";
        return (
          <g key={exchange.request.id}>
            <line
              x1={LANE_GATEWAY}
              x2={LANE_DEVICE - 4}
              y1={y}
              y2={y + 6}
              stroke={DIRECTION_FILL.tx}
              strokeWidth={1.3}
            />
            <circle cx={LANE_DEVICE - 4} cy={y + 6} r={2} fill={DIRECTION_FILL.tx} />
            <line
              x1={LANE_DEVICE}
              x2={LANE_GATEWAY + 4}
              y1={y + 10}
              y2={y + 16}
              stroke={replyFill}
              strokeWidth={1.3}
              strokeDasharray={reply?.direction === "rx" ? undefined : "3 3"}
            />
            <text
              x={WIDTH / 2}
              y={y - 4}
              textAnchor="middle"
              className="fill-[var(--c-ink-mute)] font-mono text-[9px]"
            >
              {exchange.request.command}
              {reply?.latencyMs !== undefined ? ` · ${format.duration(reply.latencyMs)}` : ""}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
