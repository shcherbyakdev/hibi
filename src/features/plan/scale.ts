import { addDays, addMonths, daysBetween, label, startOfMonth, startOfWeek } from "@/features/planner/periods";
import type { Plan } from "./model";

/** The days a timeline shows, both ends included. */
export type Range = { start: string; end: string; days: number };

/** The whole months a plan touches; null without dates. */
export function planRange(plan: Plan): Range | null {
  const blocks = [...plan.phases.flatMap((p) => p.blocks), ...plan.orphans];
  const dates = blocks.flatMap((b) => [b.starts_on ?? b.ends_on, b.ends_on]).sort();
  if (!dates.length) return null;
  const start = startOfMonth(dates[0]);
  const end = addDays(addMonths(startOfMonth(dates.at(-1)!), 1), -1);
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

export function weekStarts(r: Range, weekStart: 0 | 1): string[] {
  const first = startOfWeek(r.start, weekStart);
  const weeks = [];
  for (let w = first < r.start ? addDays(first, 7) : first; w <= r.end; w = addDays(w, 7)) weeks.push(w);
  return weeks;
}
