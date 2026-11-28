import { CheckCircle2, XCircle } from "lucide-react";
import {
  asciiGlyph,
  commandById,
  type DecodedFrame,
  type FieldKind,
  formatBinary,
  formatHex,
  isResponseControl,
  parsePayload,
  toHex,
} from "@/domain/ft12";
import { useI18n } from "@/i18n";
import { cn } from "@/shared/lib/cn";

/** Shades per field: monochrome, told apart by weight rather than hue. */
const FIELD_SHADE: Record<FieldKind, string> = {
  start: "bg-ink-faint/40",
  length: "bg-ink-faint/60",
  startRepeat: "bg-ink-faint/40",
  control: "bg-accent-soft",
  address: "bg-accent-soft",
  data: "bg-raised",
  checksum: "bg-accent/25",
  end: "bg-ink-faint/40",
  trailing: "bg-bad/20",
};

/** Field kind of every byte offset, for the byte table. */
export function fieldMap(decoded: DecodedFrame): Map<number, FieldKind> {
  const map = new Map<number, FieldKind>();
  for (const field of decoded.fields) {
    field.bytes.forEach((_, index) => {
      map.set(field.offset + index, field.kind);
    });
  }
  return map;
}

export function FrameLayout({ decoded }: { decoded: DecodedFrame }) {
  const { t } = useI18n();
  const broken = new Set(decoded.issues.map((issue) => issue.offset));
  return (
    <div className="flex flex-wrap gap-1">
      {decoded.fields.map((field) => (
        <div
          key={`${field.kind}-${field.offset}`}
          className={cn(
            "min-w-14 rounded-md border px-2 py-1.5",
            FIELD_SHADE[field.kind],
            broken.has(field.offset) ? "border-bad" : "border-line",
          )}
        >
          <p className="text-[10px] uppercase tracking-[0.08em] text-ink-mute">
            {t.analyzer.fields[field.kind]}
          </p>
          <p className="mt-0.5 break-all font-mono text-[12px]">{formatHex(field.bytes)}</p>
        </div>
      ))}
    </div>
  );
}

export function ByteTable({ bytes, decoded }: { bytes: readonly number[]; decoded: DecodedFrame }) {
  const { t } = useI18n();
  const kinds = fieldMap(decoded);
  return (
    <div className="max-h-64 overflow-auto rounded-md border border-line">
      <table className="w-full font-mono text-[11.5px]">
        <thead className="sticky top-0 bg-surface text-ink-mute">
          <tr>
            <th className="px-2 py-1 text-left font-normal">{t.analyzer.offset}</th>
            <th className="px-2 py-1 text-left font-normal">HEX</th>
            <th className="px-2 py-1 text-left font-normal">BIN</th>
            <th className="px-2 py-1 text-left font-normal">ASCII</th>
            <th className="px-2 py-1 text-left font-normal">{t.analyzer.layout}</th>
          </tr>
        </thead>
        <tbody>
          {bytes.map((byte, offset) => {
            const kind = kinds.get(offset);
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: the offset is the byte's identity
              <tr key={offset} className="border-t border-line">
                <td className="px-2 py-0.5 text-ink-mute">{toHex(offset, 3)}</td>
                <td className="px-2 py-0.5">{toHex(byte)}</td>
                <td className="px-2 py-0.5 text-ink-soft">{formatBinary(byte)}</td>
                <td className="px-2 py-0.5 text-ink-soft">{asciiGlyph(byte)}</td>
                <td className="px-2 py-0.5 font-sans text-ink-mute">
                  {kind ? t.analyzer.fields[kind] : ""}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function FrameVerdict({ decoded }: { decoded: DecodedFrame }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-1.5">
      <p
        className={cn(
          "flex items-center gap-1.5 text-[12.5px] font-medium",
          decoded.ok ? "text-ok" : "text-bad",
        )}
      >
        {decoded.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
        {decoded.ok ? t.analyzer.valid : t.analyzer.invalid}
      </p>
      {decoded.issues.map((issue) => (
        <p key={`${issue.code}-${issue.offset ?? "x"}`} className="text-[12px] text-ink-soft">
          {t.analyzer.errors[issue.code]}
          {issue.expected && issue.actual && (
            <span className="ml-1.5 font-mono text-[11.5px] text-ink-mute">
              {t.analyzer.expected} {formatHex(issue.expected)}, {t.analyzer.actual}{" "}
              {formatHex(issue.actual)}
            </span>
          )}
        </p>
      ))}
    </div>
  );
}

export function PayloadDecode({ decoded }: { decoded: DecodedFrame }) {
  const { t } = useI18n();
  if (!decoded.frame) return null;
  const { control, data } = decoded.frame;
  const payload = parsePayload(data, isResponseControl(control));
  const info = payload.commandId !== undefined ? commandById(payload.commandId)?.key : undefined;

  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
      <dt className="text-ink-mute">{t.analyzer.command}</dt>
      <dd className="font-mono">
        {payload.commandName}
        {info && <span className="ml-2 font-sans text-ink-mute">{t.analyzer.commands[info]}</span>}
      </dd>
      {payload.value !== undefined && (
        <>
          <dt className="text-ink-mute">{t.analyzer.payload}</dt>
          <dd className="break-all font-mono">{payload.value}</dd>
        </>
      )}
      {payload.error && (
        <>
          <dt className="text-ink-mute" />
          <dd className="text-bad">{t.analyzer.errors[payload.error]}</dd>
        </>
      )}
    </dl>
  );
}

/** Verdict, layout and payload together: what the monitor shows for a row. */
export function FrameInspector({ decoded }: { decoded: DecodedFrame }) {
  return (
    <div className="flex flex-col gap-3">
      <FrameVerdict decoded={decoded} />
      <FrameLayout decoded={decoded} />
      <PayloadDecode decoded={decoded} />
    </div>
  );
}
