import { useEffect, useState } from "react";

export const NOW_TICK_MS = 250;

/** The current time, ticking; for countdowns the store cannot drive between polls. */
export function useNow(intervalMs = NOW_TICK_MS): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
