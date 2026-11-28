import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "@/i18n";
import { Button } from "./controls";

export const COPIED_FEEDBACK_MS = 1200;

export function CopyButton({ value, label }: { value: string; label?: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
    return () => window.clearTimeout(id);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      // Clipboard access can be denied; the value stays selectable on screen.
    }
  };

  return (
    <Button
      variant="ghost"
      onClick={() => void copy()}
      disabled={value === ""}
      aria-label={label ?? t.common.copy}
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      <span>{copied ? t.common.copied : (label ?? t.common.copy)}</span>
    </Button>
  );
}
