import { type ReactNode, useMemo, useState } from "react";
import {
  buildRequest,
  COMMANDS,
  computeChecksum,
  crc16,
  encodeFrame,
  formatHex,
  parseHex,
  REQUEST_CONTROL,
  sum8,
  toHex,
} from "@/domain/ft12";
import { useI18n } from "@/i18n";
import { Field } from "@/shared/ui/controls";
import { Panel } from "@/shared/ui/Panel";

const DEFAULT_CALCULATOR_INPUT = "00 01 01";
const WORD_DIGITS = 4;

function Prose({ paragraphs }: { paragraphs: readonly string[] }) {
  return (
    <div className="flex flex-col gap-2 text-[13px] leading-relaxed text-ink-soft">
      {paragraphs.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel title={title} className="break-inside-avoid">
      {children}
    </Panel>
  );
}

const TH =
  "px-2 py-1 text-left text-[10.5px] font-medium uppercase tracking-[0.08em] text-ink-mute";
const TD = "px-2 py-1 align-top";

/** The protocol from zero, with a live checksum calculator. */
export function ReferenceCard() {
  const { t } = useI18n();
  const r = t.reference;

  return (
    <div className="columns-1 gap-3 space-y-3 xl:columns-2">
      <Section title={r.basics.title}>
        <Prose paragraphs={r.basics.body} />
      </Section>

      <Section title={r.exchange.title}>
        <Prose paragraphs={r.exchange.body} />
        <dl className="mt-3 grid grid-cols-[3rem_1fr] gap-x-3 gap-y-1 text-[12.5px]">
          {r.exchange.lanes.map((lane) => (
            <div key={lane.label} className="contents">
              <dt className="font-mono font-semibold">{lane.label}</dt>
              <dd className="text-ink-soft">{lane.meaning}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title={r.frame.title}>
        <Prose paragraphs={r.frame.body} />
        <p className="mt-3 font-mono text-[11.5px] text-ink-mute">{r.frame.walkthroughHint}</p>
        <table className="mt-2 w-full text-[12.5px]">
          <thead className="border-b border-line">
            <tr>
              <th className={TH}>{r.frame.columns.byte}</th>
              <th className={TH}>{r.frame.columns.name}</th>
              <th className={TH}>{r.frame.columns.meaning}</th>
            </tr>
          </thead>
          <tbody>
            {r.frame.rows.map((row) => (
              <tr key={`${row.name}-${row.byte}`} className="border-b border-line last:border-0">
                <td className={`${TD} font-mono`}>{row.byte}</td>
                <td className={`${TD} font-medium`}>{row.name}</td>
                <td className={`${TD} text-ink-soft`}>{row.meaning}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title={r.checksums.title}>
        <Prose paragraphs={r.checksums.body} />
        <dl className="mt-3 flex flex-col gap-2 text-[12.5px]">
          {r.checksums.modes.map((mode) => (
            <div key={mode.name}>
              <dt className="font-mono font-semibold">{mode.name}</dt>
              <dd className="text-ink-soft">{mode.body}</dd>
            </div>
          ))}
        </dl>
        <ChecksumCalculator />
      </Section>

      <Section title={r.commands.title}>
        <Prose paragraphs={r.commands.body} />
        <CommandTable />
      </Section>

      <Section title={r.stream.title}>
        <Prose paragraphs={r.stream.body} />
      </Section>

      <Section title={r.zone.title}>
        <Prose paragraphs={r.zone.body} />
      </Section>

      <Section title={r.glossary.title}>
        <dl className="flex flex-col gap-1.5 text-[12.5px]">
          {r.glossary.terms.map((entry) => (
            <div key={entry.term}>
              <dt className="inline font-semibold">{entry.term}</dt>
              <dd className="inline text-ink-soft"> — {entry.definition}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </div>
  );
}

function ChecksumCalculator() {
  const { t } = useI18n();
  const r = t.reference.checksums;
  const [input, setInput] = useState(DEFAULT_CALCULATOR_INPUT);
  const bytes = useMemo(() => parseHex(input).bytes, [input]);

  return (
    <div className="mt-4 rounded-md border border-line bg-sunken p-3">
      <Field label={r.calculatorInput} value={input} onChange={setInput} />
      <p className="mt-1 text-[11px] text-ink-mute">{r.calculatorHint}</p>
      <dl className="mt-3 grid grid-cols-2 gap-3 font-mono text-[12.5px]">
        <div>
          <dt className="text-ink-mute">sum</dt>
          <dd data-testid="sum">{toHex(sum8(bytes))}</dd>
        </div>
        <div>
          <dt className="text-ink-mute">crc16</dt>
          <dd data-testid="crc16">
            {toHex(crc16(bytes), WORD_DIGITS)}{" "}
            <span className="text-ink-mute">({formatHex(computeChecksum("crc16", bytes))})</span>
          </dd>
        </div>
      </dl>
    </div>
  );
}

function CommandTable() {
  const { t } = useI18n();
  const columns = t.reference.commands.columns;
  return (
    <table className="mt-3 w-full text-[12.5px]">
      <thead className="border-b border-line">
        <tr>
          <th className={TH}>{columns.id}</th>
          <th className={TH}>{columns.name}</th>
          <th className={TH}>{columns.purpose}</th>
          <th className={TH}>{columns.request}</th>
        </tr>
      </thead>
      <tbody>
        {COMMANDS.map((command) => (
          <tr key={command.id} className="border-b border-line last:border-0">
            <td className={`${TD} font-mono`}>0x{toHex(command.id)}</td>
            <td className={`${TD} font-mono`}>{command.name}</td>
            <td className={`${TD} text-ink-soft`}>{t.analyzer.commands[command.key]}</td>
            <td className={`${TD} font-mono text-[11.5px] text-ink-mute`}>
              {formatHex(encodeFrame(REQUEST_CONTROL, 1, buildRequest(command.id), "sum"))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
