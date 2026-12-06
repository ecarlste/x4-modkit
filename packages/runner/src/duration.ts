const UNIT_MS = { ms: 1, s: 1000, min: 60_000, h: 3_600_000 } as const;

/** An MD time literal as `tests.xml` and the duration keys take it: a number and a unit, `500ms`, `30s`, `2min` or `1h`. */
export const DURATION = /^(\d+(?:\.\d+)?)(ms|s|min|h)$/;

/** `"2min"` → `120000`; `undefined` for anything that isn't a {@link DURATION}. */
export function parseDuration(text: string): number | undefined {
  const match = DURATION.exec(text);
  if (!match) return undefined;
  return Math.round(Number(match[1]) * UNIT_MS[match[2] as keyof typeof UNIT_MS]);
}

/** `344000` → `"5min 44s"`, rounded up to the second. */
export function formatDuration(ms: number): string {
  let seconds = Math.ceil(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  seconds -= hours * 3600;
  const minutes = Math.floor(seconds / 60);
  seconds -= minutes * 60;
  const parts = [hours && `${hours}h`, minutes && `${minutes}min`, seconds && `${seconds}s`].filter(Boolean);
  return parts.length ? parts.join(" ") : "0s";
}
