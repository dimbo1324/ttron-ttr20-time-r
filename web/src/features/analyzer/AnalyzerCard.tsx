import { useMemo } from "react";
import {
  CHECKSUM_MODES,
  type ChecksumMode,
  COMMANDS,
  decodeFrame,
  formatHex,
  parseHex,
  scanFrames,
} from "@/domain/ft12";
import { useI18n } from "@/i18n";
import { cn } from "@/shared/lib/cn";
import { CopyButton } from "@/shared/ui/CopyButton";
import { Button, Choice, Field, Segmented, Toggle } from "@/shared/ui/controls";
import { EmptyState, Panel } from "@/shared/ui/Panel";
import { useAnalyzerStore } from "./analyzerStore";
import { ByteTable, FrameLayout, FrameVerdict, PayloadDecode } from "./FrameView";
import { buildFrame, SAMPLE_KEYS, sampleFrame } from "./samples";

const ADDRESS_OPTIONS = [0, 1, 2, 3, 4, 8, 16, 0xfe] as const;
const hex = (value: number) => `0x${value.toString(16).toUpperCase().padStart(2, "0")}`;

export function AnalyzerCard() {
  const { t } = useI18n();
  const { input, mode, setInput, setMode } = useAnalyzerStore();
  const parsed = useMemo(() => parseHex(input), [input]);
  const decoded = useMemo(() => decodeFrame(parsed.bytes, mode), [parsed.bytes, mode]);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 lg:grid-cols-[1.3fr_1fr]">
        <Panel
          title={t.analyzer.input}
          hint={t.analyzer.inputHint}
          actions={<CopyButton value={formatHex(parsed.bytes)} />}
        >
          <div className="flex flex-col gap-3">
            <Field
              label={t.analyzer.input}
              value={input}
              onChange={setInput}
              multiline
              invalid={parsed.invalid.length > 0}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Segmented<ChecksumMode>
                label={t.analyzer.mode}
                value={mode}
                onChange={setMode}
                options={CHECKSUM_MODES.map((value) => ({ value, label: value }))}
              />
              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_KEYS.map((key) => (
                  <Button
                    key={key}
                    variant="ghost"
                    onClick={() => setInput(sampleFrame(key, mode))}
                  >
                    {t.analyzer[key]}
                  </Button>
                ))}
              </div>
            </div>
            {parsed.invalid.length > 0 && (
              <p className="text-[11.5px] text-bad">
                {t.analyzer.invalidTokens}:{" "}
                <span className="font-mono">{parsed.invalid.join(" ")}</span>
              </p>
            )}
            {parsed.truncated && <p className="text-[11.5px] text-warn">{t.analyzer.truncated}</p>}
          </div>
        </Panel>

        <BuilderPanel />
      </div>

      {parsed.bytes.length === 0 ? (
        <Panel>
          <EmptyState>{t.analyzer.empty}</EmptyState>
        </Panel>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          <Panel title={t.analyzer.layout}>
            <div className="flex flex-col gap-3">
              <FrameVerdict decoded={decoded} />
              <FrameLayout decoded={decoded} />
              <PayloadDecode decoded={decoded} />
            </div>
          </Panel>
          <Panel title={t.analyzer.bytes}>
            <ByteTable bytes={parsed.bytes} decoded={decoded} />
          </Panel>
        </div>
      )}

      <StreamPanel />
    </div>
  );
}

function BuilderPanel() {
  const { t } = useI18n();
  const { builder, mode, patchBuilder, setInput } = useAnalyzerStore();
  const frame = buildFrame(builder, mode);

  return (
    <Panel title={t.analyzer.builder}>
      <div className="flex flex-col gap-3">
        <Choice
          label={t.analyzer.address}
          value={builder.address}
          options={ADDRESS_OPTIONS}
          format={hex}
          onChange={(address) => patchBuilder({ address })}
        />
        <Segmented
          label={t.analyzer.command}
          value={String(builder.commandId)}
          onChange={(value) => patchBuilder({ commandId: Number(value) })}
          options={COMMANDS.map((command) => ({ value: String(command.id), label: command.name }))}
        />
        <Toggle
          label={t.analyzer.response}
          checked={builder.response}
          onChange={(response) => patchBuilder({ response })}
        />
        <p className="break-all rounded-md border border-line bg-sunken px-2.5 py-1.5 font-mono text-[12px]">
          {frame}
        </p>
        <div>
          <Button variant="solid" onClick={() => setInput(frame)}>
            {t.analyzer.insert}
          </Button>
        </div>
      </div>
    </Panel>
  );
}

function StreamPanel() {
  const { t } = useI18n();
  const { stream, mode, setStream } = useAnalyzerStore();
  const result = useMemo(() => scanFrames(parseHex(stream).bytes, mode), [stream, mode]);

  return (
    <Panel
      title={t.analyzer.stream}
      hint={t.analyzer.streamHint}
      actions={
        <span className="font-mono text-[11px] text-ink-mute">
          {result.frames.filter((frame) => frame.ok).length} {t.analyzer.framesFound}
        </span>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t.analyzer.stream} value={stream} onChange={setStream} multiline />
        {result.frames.length > 0 && (
          <ol className="flex flex-col gap-1 font-mono text-[12px]">
            {result.frames.map((frame, index) => (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: frames are positional in the scan
                key={index}
                className={cn(
                  "break-all",
                  frame.ok ? "text-ink" : "text-bad line-through decoration-1",
                )}
              >
                {formatHex(frame.frame?.raw ?? frame.fields.flatMap((field) => field.bytes))}
              </li>
            ))}
          </ol>
        )}
        {result.rest.length > 0 && (
          <p className="text-[12px] text-ink-mute">
            {t.analyzer.rest}: <span className="font-mono">{formatHex(result.rest)}</span>
          </p>
        )}
      </div>
    </Panel>
  );
}
