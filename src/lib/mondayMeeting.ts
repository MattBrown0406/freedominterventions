// Family Squares: the free family support meeting on Zoom, every Monday at 7:00 PM Pacific,
// hosted by Sober Helpline. Registration lives at soberhelpline.com/family-squares.

export const MONDAY_MEETING_TIME = "7:00 PM Pacific";

const pacificParts = (date: Date) => Object.fromEntries(new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
}).formatToParts(date).map(part => [part.type, part.value]));

/** Resolve the next Monday at 7 PM in Pacific time, including daylight saving. */
export function nextMondayMeetingAt(now: Date = new Date()): Date {
  const parts = pacificParts(now);
  const calendar = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day, 19));
  calendar.setUTCDate(calendar.getUTCDate() + (8 - calendar.getUTCDay()) % 7);
  if (calendar.getUTCDay() === 1 && +parts.hour >= 19 && new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day)).getUTCDay() === 1) {
    calendar.setUTCDate(calendar.getUTCDate() + 7);
  }
  const wallTime = calendar.getTime();
  let instant = wallTime;
  for (let i = 0; i < 3; i++) {
    const p = pacificParts(new Date(instant));
    const represented = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    instant += wallTime - represented;
  }
  return new Date(instant);
}

export function isFamilySquaresPopupDay(now: Date = new Date()): boolean {
  const p = pacificParts(now);
  const weekday = new Date(Date.UTC(+p.year, +p.month - 1, +p.day)).getUTCDay();
  return weekday === 5 || weekday === 6 || weekday === 0 || (weekday === 1 && +p.hour < 19);
}

export function isFamilySquaresDismissed(raw: string | null, now: Date = new Date()): boolean {
  if (!raw || !Number.isFinite(Number(raw))) return false;
  const dismissedAt = new Date(Number(raw));
  return nextMondayMeetingAt(dismissedAt).getTime() === nextMondayMeetingAt(now).getTime();
}

export function familySquaresCountdown(now: Date = new Date()): { days: number; hours: number; minutes: number } {
  const minutes = Math.max(0, Math.ceil((nextMondayMeetingAt(now).getTime() - now.getTime()) / 60000));
  return { days: Math.floor(minutes / 1440), hours: Math.floor(minutes % 1440 / 60), minutes: minutes % 60 };
}

/**
 * The next meeting as words: "Tonight" on a Monday before 8 PM Pacific, else
 * "Monday, December 21". Only the calendar date is worked out (in Pacific time), so
 * daylight saving never matters.
 */
export function nextMondayMeetingLabel(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const date = new Date(Date.UTC(Number(v.year), Number(v.month) - 1, Number(v.day), 12));
  const day = date.getUTCDay();
  const hour = Number(v.hour) % 24;
  if (day === 1 && hour < 20) return "Tonight";
  date.setUTCDate(date.getUTCDate() + ((8 - day) % 7 || 7));
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" }).format(date);
}
