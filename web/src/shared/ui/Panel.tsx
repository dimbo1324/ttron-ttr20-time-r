import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import { TONE_DOT, TONE_TEXT, type Tone } from "./tone";

export interface PanelProps {
  title?: string;
  hint?: string;
  actions?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

/** The unit every card is assembled from: a titled, bordered block. */
export function Panel({ title, hint, actions, className, bodyClassName, children }: PanelProps) {
  return (
    <section
      aria-label={title}
      className={cn("flex min-w-0 flex-col rounded-lg border border-line bg-surface", className)}
    >
      {(title || actions) && (
        <header className="flex items-start justify-between gap-3 border-b border-line px-3.5 py-2.5">
          <div className="min-w-0">
            {title && (
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                {title}
              </h3>
            )}
            {hint && <p className="mt-0.5 text-[11.5px] leading-snug text-ink-mute">{hint}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
        </header>
      )}
      <div className={cn("min-h-0 flex-1 p-3.5", bodyClassName)}>{children}</div>
    </section>
  );
}

export interface MetricProps {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: Tone;
  className?: string;
}

/** A labelled readout. */
export function Metric({ label, value, sub, tone = "neutral", className }: MetricProps) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="truncate text-[10.5px] uppercase tracking-[0.1em] text-ink-mute">{label}</dt>
      <dd
        className={cn(
          "tabular mt-1 truncate font-mono text-[15px] font-medium",
          tone === "neutral" ? "text-ink" : TONE_TEXT[tone],
        )}
      >
        {value}
      </dd>
      {sub !== undefined && <dd className="mt-0.5 truncate text-[11px] text-ink-mute">{sub}</dd>}
    </div>
  );
}

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line-strong px-2 py-0.5 text-[11px] font-medium text-ink-soft">
      <span className={cn("h-1.5 w-1.5 rounded-full", TONE_DOT[tone])} aria-hidden="true" />
      {children}
    </span>
  );
}

export function Notice({
  tone = "neutral",
  title,
  children,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div
      role={tone === "bad" ? "alert" : "status"}
      className="rounded-md border border-line-strong bg-sunken px-3 py-2 text-[12px] text-ink-soft"
    >
      {title && (
        <p className={cn("font-semibold", tone === "neutral" ? "text-ink" : TONE_TEXT[tone])}>
          {title}
        </p>
      )}
      {children}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="flex h-full min-h-24 items-center justify-center px-4 text-center text-[12.5px] text-ink-mute">
      {children}
    </p>
  );
}
