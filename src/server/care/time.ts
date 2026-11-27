export const SLOTS = ["morning", "afternoon", "evening", "night"] as const;
export type Slot = (typeof SLOTS)[number];

/** The household's calendar date (YYYY-MM-DD) at an instant. Care dates follow the household's clock, never the server's. */
export const localDate = (at: Date, timeZone: string): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function localHourMinute(at: Date, timeZone: string): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { hour: get("hour") % 24, minute: get("minute") };
}

/** Which part of the day an hour belongs to: 5-11 morning, 12-15 afternoon, 16-19 evening, otherwise night. */
export const slotForHour = (hour: number): Slot => (hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 16 ? "afternoon" : hour >= 16 && hour < 20 ? "evening" : "night");

/** "8:12" with the part of the day, for speaking a reported time. */
export function spokenClock(at: Date, timeZone: string): { slot: Slot; text: string } {
  const { hour, minute } = localHourMinute(at, timeZone);
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return { slot: slotForHour(hour), text: `${h12}:${String(minute).padStart(2, "0")}` };
}
