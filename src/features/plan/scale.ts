import { addDays, addMonths, daysBetween, label, startOfMonth, startOfWeek } from "@/features/planner/periods";
import type { Plan } from "./model";

/** The days a timeline shows, both ends included. */
export type Range = { start: string; end: string; days: number };

/** The whole months a plan touches; null without dates. */
export function planRange(plan: Plan): Range | null {
  const blocks = [...plan.phases.flatMap((p) => p.blocks), ...plan.orphans];
  const dates = blocks.flatMap((b) => [b.starts_on ?? b.ends_on, b.ends_on]).sort();
  return dates.length ? monthsAround(dates[0], dates.at(-1)!) : null;
}

/** The whole months from one date to another. */
export function monthsAround(from: string, to: string): Range {
  const start = startOfMonth(from);
  const end = addDays(addMonths(startOfMonth(to), 1), -1);
  return { start, end, days: daysBetween(start, end) + 1 };
}

/** Where a date begins, 0 to 1. The day after the range is 1. */
export const at = (r: Range, date: string) => daysBetween(r.start, date) / r.days;

/** The first of each month; the first one and every January say the year. */
export function monthTicks(r: Range): Array<{ date: string; label: string }> {
  const ticks = [];
  for (let m = r.start; m <= r.end; m = addMonths(m, 1)) ticks.push({ date: m, label: m === r.start || m.slice(5, 7) === "01" ? `${label.monthShort(m)} ${label.year(m)}` : label.monthShort(m) });
  return ticks;
}

/** At most ten or so, for a track too narrow to scroll: every month, quarter,
    half or whole year, but none that would run off the end. January shows its
    year, except as the very first. */
export function fewTicks(r: Range): Array<{ date: string; label: string }> {
  const all = monthTicks(r);
  const step = [1, 3, 6].find((n) => all.length / n <= 9) ?? 12;
  return all
    .filter(({ date }) => (Number(date.slice(5, 7)) - 1) % step === 0 && at(r, date) < 0.95)
    .map(({ date }) => ({ date, label: date.slice(5, 7) === "01" && date !== r.start ? label.year(date) : label.monthShort(date) }));
}

export function weekStarts(r: Range, weekStart: 0 | 1): string[] {
  const first = startOfWeek(r.start, weekStart);
  const weeks = [];
  for (let w = first < r.start ? addDays(first, 7) : first; w <= r.end; w = addDays(w, 7)) weeks.push(w);
  return weeks;
}
