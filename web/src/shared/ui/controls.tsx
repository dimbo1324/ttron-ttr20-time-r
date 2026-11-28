import { type ButtonHTMLAttributes, type ReactNode, useId } from "react";
import { cn } from "@/shared/lib/cn";

type ButtonVariant = "solid" | "outline" | "ghost";

const BUTTON_VARIANT: Record<ButtonVariant, string> = {
  solid: "border-accent bg-accent text-ink-inverse hover:opacity-90",
  outline: "border-line-strong bg-transparent text-ink-soft hover:border-line-focus hover:text-ink",
  ghost: "border-transparent bg-transparent text-ink-mute hover:bg-hover hover:text-ink",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

export function Button({ variant = "outline", className, type = "button", ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        BUTTON_VARIANT[variant],
        className,
      )}
      {...rest}
    />
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  title?: string;
}

export interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
}

/** A radio group drawn as a segmented switch. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
  className,
}: SegmentedProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("inline-flex rounded-md border border-line-strong bg-sunken p-0.5", className)}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          // biome-ignore lint/a11y/useSemanticElements: a styled radio button, not a native input
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={option.title}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "h-6 rounded-[5px] px-2.5 text-[11.5px] font-medium transition-colors disabled:opacity-40",
              active ? "bg-raised text-ink shadow-sm" : "text-ink-mute hover:text-ink",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  format: (value: number) => string;
  hint?: string;
  disabled?: boolean;
}

/** A labelled range input with its value read out beside the label. */
export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
  hint,
  disabled,
}: SliderProps) {
  const id = useId();
  return (
    <div className={cn("min-w-0", disabled && "opacity-50")}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="truncate text-[12px] text-ink-soft">
          {label}
        </label>
        <output htmlFor={id} className="tabular font-mono text-[12px] text-ink">
          {format(value)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-1.5 w-full accent-[var(--c-accent)]"
      />
      {hint && <p className="mt-0.5 text-[11px] text-ink-mute">{hint}</p>}
    </div>
  );
}

export interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
  disabled?: boolean;
}

export function Toggle({ label, checked, onChange, hint, disabled }: ToggleProps) {
  const id = useId();
  return (
    <div className={cn("flex items-start justify-between gap-3", disabled && "opacity-50")}>
      <div className="min-w-0">
        <label htmlFor={id} className="text-[12px] text-ink-soft">
          {label}
        </label>
        {hint && <p className="text-[11px] text-ink-mute">{hint}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-4.5 w-8 shrink-0 rounded-full border transition-colors",
          checked ? "border-accent bg-accent" : "border-line-strong bg-sunken",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-3 w-3 rounded-full transition-[left]",
            checked ? "left-[calc(100%-0.875rem)] bg-ink-inverse" : "left-0.5 bg-ink-mute",
          )}
        />
      </button>
    </div>
  );
}

/** `options` plus `current` when the source holds a value the list does not offer. */
export function withCurrent(options: readonly number[], current: number): number[] {
  return options.includes(current) ? [...options] : [...options, current].sort((a, b) => a - b);
}

export interface ChoiceProps {
  label: string;
  value: number;
  options: readonly number[];
  onChange: (value: number) => void;
  format: (value: number) => string;
  disabled?: boolean;
}

/**
 * A numeric setting picked from discrete steps. A select rather than a slider:
 * on the live source every change is a request, and a drag would be dozens.
 */
export function Choice({ label, value, options, onChange, format, disabled }: ChoiceProps) {
  const id = useId();
  return (
    <div className={cn("flex items-center justify-between gap-3", disabled && "opacity-50")}>
      <label htmlFor={id} className="truncate text-[12px] text-ink-soft">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className="tabular rounded-md border border-line-strong bg-sunken px-2 py-1 font-mono text-[12px] text-ink focus:border-line-focus focus:outline-none"
      >
        {withCurrent(options, value).map((option) => (
          <option key={option} value={option}>
            {format(option)}
          </option>
        ))}
      </select>
    </div>
  );
}

export interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  disabled?: boolean;
  mono?: boolean;
  invalid?: boolean;
}

export function Field({
  label,
  value,
  onChange,
  placeholder,
  multiline,
  disabled,
  mono = true,
  invalid,
}: FieldProps) {
  const id = useId();
  const classes = cn(
    "w-full rounded-md border bg-sunken px-2.5 py-1.5 text-[12.5px] text-ink placeholder:text-ink-faint focus:border-line-focus focus:outline-none disabled:opacity-50",
    mono && "font-mono",
    invalid ? "border-bad" : "border-line-strong",
  );
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-[12px] text-ink-soft">
        {label}
      </label>
      {multiline ? (
        <textarea
          id={id}
          rows={3}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={invalid}
          onChange={(event) => onChange(event.target.value)}
          className={cn(classes, "resize-y")}
        />
      ) : (
        <input
          id={id}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={invalid}
          onChange={(event) => onChange(event.target.value)}
          className={classes}
        />
      )}
    </div>
  );
}
