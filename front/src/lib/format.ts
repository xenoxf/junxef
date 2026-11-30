export const SPEEDS = [1, 1.25, 1.5] as const;

/** Milliseconds to `m:ss` for the lesson clock. */
export function formatTime(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
