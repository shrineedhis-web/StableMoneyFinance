export const TZ = () => process.env.APP_TIMEZONE || "Asia/Kolkata";

/** Today's date (YYYY-MM-DD) in the team's timezone. */
export function today(tz = TZ()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date()
  );
}

export function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso + "T00:00:00Z") - Date.parse(fromIso + "T00:00:00Z")) / 86400000);
}

export function prettyDate(iso: string | null): string {
  if (!iso) return "no due date";
  const d = new Date(iso + "T00:00:00Z");
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * Parse friendly due dates used in Slack:
 * today, tomorrow, mon..sun (next occurrence), eom (end of month), +3 / +3d,
 * 2026-12-10, 10-dec / dec-10 / 10dec.
 */
export function parseDue(input: string, base = today()): string | null {
  const s = input.trim().toLowerCase();
  if (!s) return null;
  if (s === "today") return base;
  if (s === "tomorrow" || s === "tmrw") return addDays(base, 1);
  if (s === "eom") {
    const d = new Date(base + "T00:00:00Z");
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
  }
  const plus = s.match(/^\+(\d{1,3})d?$/);
  if (plus) return addDays(base, Number(plus[1]));
  const wd = WEEKDAYS.indexOf(s.slice(0, 3));
  if (wd >= 0 && /^[a-z]+$/.test(s)) {
    const cur = new Date(base + "T00:00:00Z").getUTCDay();
    return addDays(base, (wd - cur + 7) % 7); // "fri" on a Friday = today
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s))) return s;
  const m1 = s.match(/^(\d{1,2})[-\s/]?([a-z]{3})[a-z]*$/);
  const m2 = s.match(/^([a-z]{3})[a-z]*[-\s/]?(\d{1,2})$/);
  const dm = m1 ? { d: +m1[1], m: m1[2] } : m2 ? { d: +m2[2], m: m2[1] } : null;
  if (dm) {
    const mi = MONTHS.indexOf(dm.m);
    if (mi < 0 || dm.d < 1 || dm.d > 31) return null;
    const y = +base.slice(0, 4);
    let iso = new Date(Date.UTC(y, mi, dm.d)).toISOString().slice(0, 10);
    if (iso < addDays(base, -60)) iso = new Date(Date.UTC(y + 1, mi, dm.d)).toISOString().slice(0, 10);
    return iso;
  }
  return null;
}
