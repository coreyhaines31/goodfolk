// Report weeks run Monday 00:00 to the next Monday 00:00, in UTC, so every teammate and the
// daily job agree on which week an engagement belongs to. No imports, so `node --test` runs it.

const DAY = 86_400_000;
export const WEEK = 7 * DAY;

export function weekStart(date: Date): Date {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  // getUTCDay: Sunday is 0, so Sunday goes back 6 days to its Monday.
  return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY);
}

export const weekEnd = (start: Date) => new Date(start.getTime() + WEEK);

// The report opens on the last full week: the Monday-to-Sunday before the current one.
export const lastFullWeek = (now: Date) => new Date(weekStart(now).getTime() - WEEK);

export const isoDay = (date: Date) => date.toISOString().slice(0, 10);

// A `?week=2026-12-21` value, moved to its Monday. Weeks after the current one don't exist yet.
export function parseWeek(value: string | undefined, now: Date): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  const start = weekStart(date);
  return start.getTime() > weekStart(now).getTime() ? null : start;
}

// "Dec 21 – 27, 2026", "Dec 28, 2026 – Jan 3, 2027".
export function weekLabel(start: Date): string {
  const last = new Date(start.getTime() + 6 * DAY);
  const month = (d: Date) => d.toLocaleString("en", { month: "short", timeZone: "UTC" });
  const sameYear = start.getUTCFullYear() === last.getUTCFullYear();
  const from = `${month(start)} ${start.getUTCDate()}${sameYear ? "" : `, ${start.getUTCFullYear()}`}`;
  const to = `${month(last) === month(start) && sameYear ? "" : `${month(last)} `}${last.getUTCDate()}, ${last.getUTCFullYear()}`;
  return `${from} – ${to}`;
}
