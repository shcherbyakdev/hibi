import type { Item, Phase } from "@/lib/sync/db";
import { isOpen } from "@/features/items/model";
import { addDays, daysBetween, fromISODate, label, toISODate } from "@/features/planner/periods";

/* A goal's plan: phases, and blocks that run from one date to another.
   Everything here is derived from rows; only the rows are stored. */

/** A task that is part of a plan. Without `starts_on` it's a checkpoint. */
export type Block = Item & { phase_id: string; ends_on: string };
export const isBlock = (i: Item): i is Block => i.phase_id !== null && i.ends_on !== null;
export const isCheckpoint = (b: Pick<Block, "starts_on">) => b.starts_on === null;

/** When it begins: its start, or a checkpoint's only date. */
const from = (b: Pick<Block, "starts_on" | "ends_on">) => b.starts_on ?? b.ends_on;
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const byStart = (a: Block, b: Block) => cmp(from(a), from(b)) || cmp(a.ends_on, b.ends_on);
const byEnd = (a: Block, b: Block) => cmp(a.ends_on, b.ends_on) || cmp(from(a), from(b));

export type BlockState = "done" | "skipped" | "late" | "running" | "upcoming";
export function blockState(b: Pick<Block, "status" | "starts_on" | "ends_on">, today: string): BlockState {
  if (b.status === "done") return "done";
  if (b.status === "dropped") return "skipped";
  if (b.ends_on < today) return "late";
  return from(b) <= today ? "running" : "upcoming";
}

/** `start`/`end`: first start to last end of its blocks and checkpoints. */
export type PlanPhase = { phase: Phase; blocks: Block[]; start: string | null; end: string | null };
/** `orphans`: blocks whose phase was deleted on another device. */
export type Plan = { phases: PlanPhase[]; orphans: Block[] };

/** Phases in date order; undated ones last. A tie (a parallel phase starts
    with the one above it) goes by when they were added. Ones added in the same
    millisecond, before stamps counted up (mutate.ts), go by name. */
export function buildPlan(phases: Phase[], blocks: Block[]): Plan {
  const byPhase = new Map(phases.map((p) => [p.id, [] as Block[]]));
  const orphans: Block[] = [];
  for (const b of [...blocks].sort(byStart)) (byPhase.get(b.phase_id) ?? orphans).push(b);
  const entries = phases.map((phase): PlanPhase => {
    const own = byPhase.get(phase.id)!;
    return { phase, blocks: own, start: own.length ? from(own[0]) : null, end: own.reduce<string | null>((max, b) => (max === null || b.ends_on > max ? b.ends_on : max), null) };
  });
  entries.sort(
    (a, b) =>
      Number(a.start === null) - Number(b.start === null) ||
      cmp(a.start ?? "", b.start ?? "") ||
      cmp(a.phase.created_at, b.phase.created_at) ||
      a.phase.name.localeCompare(b.phase.name, undefined, { numeric: true }),
  );
  return { phases: entries, orphans };
}

/** What a day shows, soonest end first: blocks running that day; today also
    late ones and whatever was ticked today (a wrong tick is easy to undo);
    an earlier day also what was finished since. */
export function onDay(blocks: Block[], date: string, today: string): Block[] {
  return blocks
    .filter((b) => {
      if (b.status === "dropped" || from(b) > date) return false;
      if (b.status !== "done") return b.ends_on >= date || date === today;
      const doneDay = toISODate(new Date(b.done_at!));
      return doneDay === date || (doneDay > date && b.ends_on >= date);
    })
    .sort(byEnd);
}

/** The next `n` open blocks that haven't started, soonest first. */
export function comingUp(plan: Plan, today: string, n = 3): Block[] {
  return plan.phases
    .flatMap((p) => p.blocks)
    .filter((b) => blockState(b, today) === "upcoming")
    .sort(byStart)
    .slice(0, n);
}

/** "week 5 of 18, until Jun 13", "ended Mar 7", "from Mar 15", as of `date`. */
export function whenLabel(b: Block, date: string): string {
  const end = label.monthDay(b.ends_on);
  if (b.starts_on === null) return b.ends_on === date ? "today" : b.ends_on < date ? `was due ${end}` : `on ${end}`;
  if (b.ends_on < date) return `ended ${end}`;
  if (b.starts_on > date) return `from ${label.monthDay(b.starts_on)}`;
  const weeks = Math.ceil((daysBetween(b.starts_on, b.ends_on) + 1) / 7);
  return weeks > 1 ? `week ${Math.floor(daysBetween(b.starts_on, date) / 7) + 1} of ${weeks}, until ${end}` : `until ${end}`;
}

/** "4 Jan – 17 Jan", or one date, or that there is none. */
export function rangeLabel(start: string | null, end: string | null): string {
  if (end === null) return "No dates yet";
  return start === null || start === end ? label.monthDay(end) : `${label.monthDay(start)} – ${label.monthDay(end)}`;
}

/** Where a phase stands; null when it has nothing to say: not started, or
    no dates yet. Between two blocks it is still "now". */
export function phaseState({ blocks, start, end }: PlanPhase, today: string): "done" | "skipped" | "late" | "now" | null {
  if (!blocks.length) return null;
  if (!blocks.some(isOpen)) return blocks.some((b) => b.status === "done") ? "done" : "skipped";
  return end! < today ? "late" : start! <= today ? "now" : null;
}

/** The phases that count: optional ones only when there is nothing else. */
function counted(plan: Plan): PlanPhase[] {
  const core = plan.phases.filter((p) => p.phase.kind !== "optional");
  return core.length ? core : plan.phases;
}

/** Blocks done. Checkpoints are tests, not work, and a skipped block is off
    the plan: neither counts. */
export function progress(plan: Plan): { done: number; total: number } {
  const blocks = counted(plan).flatMap((p) => p.blocks).filter((b) => !isCheckpoint(b) && b.status !== "dropped");
  return { done: blocks.filter((b) => b.status === "done").length, total: blocks.length };
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The plan in one line, or null when there is nothing to say. */
export function summary(plan: Plan, today: string): string | null {
  const starts = plan.phases.flatMap((p) => p.blocks.flatMap((b) => b.starts_on ?? [])).sort();
  const wait = starts.length ? daysBetween(today, starts[0]) : 0;
  if (wait > 0) return wait === 1 ? "Starts tomorrow" : `Starts in ${wait} days`;

  const { done, total } = progress(plan);
  const last = counted(plan).flatMap((p) => p.blocks).filter((b) => isCheckpoint(b) && isOpen(b)).sort(byEnd).at(-1);
  const left = last ? daysBetween(today, last.ends_on) : -1;
  const parts = [
    total === 0 ? null : done < total ? `${done} of ${plural(total, "block")} done` : total === 1 ? "All done" : `All ${total} blocks done`,
    left < 0 ? null : left === 0 ? `${last!.title} is today` : `${left < 7 ? plural(left, "day") : plural(Math.ceil(left / 7), "week")} to ${last!.title}`,
  ];
  return parts.filter(Boolean).join(". ") || null;
}

/** Blocks (in start order) on as few lines as possible without overlaps. */
export function stack(blocks: Block[]): Block[][] {
  const lines: Block[][] = [];
  for (const b of blocks) {
    const free = lines.find((line) => line[line.length - 1].ends_on < from(b));
    if (free) free.push(b);
    else lines.push([b]);
  }
  return lines;
}

export type Dates = { starts_on: string | null; ends_on: string };

const MAX_YEARS = 10;
const exists = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && toISODate(fromISODate(s)) === s;
const yearsFrom = (s: string, n: number) => `${String(Number(s.slice(0, 4)) + n).padStart(4, "0")}${s.slice(4)}`;

/** For date inputs; what was typed is still checked by datesError. */
export const dateLimits = (today: string) => ({ min: yearsFrom(today, -MAX_YEARS), max: yearsFrom(today, MAX_YEARS) });

/** Why these dates can't be saved, or null. The server refuses bad ones and
    the row would then vanish from the device, so ask here first. */
export function datesError({ starts_on, ends_on }: Dates, today: string): string | null {
  if (!ends_on || starts_on === "") return "Pick a date";
  const { min, max } = dateLimits(today);
  for (const d of starts_on === null ? [ends_on] : [starts_on, ends_on]) {
    // The range first: JS reads years below 100 as 19xx.
    if (d < min || d > max) return "Pick a date within 10 years";
    if (!exists(d)) return `No such date: ${d}`;
  }
  return starts_on !== null && starts_on > ends_on ? "Ends before it starts" : null;
}

/** A new block: a week from the day after the phase's last one, not in the
    past. An empty phase continues the plan, after its last main or optional
    block; a parallel one starts with the plan. */
export function nextBlockDates(plan: Plan, { phase, end }: PlanPhase, today: string): Dates {
  const ends = phase.kind === "parallel" ? [] : plan.phases.flatMap((p) => (p.phase.kind !== "parallel" && p.end) || []);
  const last = end ?? ends.sort().at(-1);
  const next = last ? addDays(last, 1) : (plan.phases[0]?.start ?? today);
  const starts_on = next > today ? next : today;
  return { starts_on, ends_on: addDays(starts_on, 6) };
}

/** What "push later" moves, in date order: open blocks and checkpoints, but
    not those of parallel phases, which keep their own pace. */
function pushable(plan: Plan): Block[] {
  return plan.phases.filter((p) => p.phase.kind !== "parallel").flatMap((p) => p.blocks).filter(isOpen).sort(byStart);
}

/** New dates after pushing by `weeks`. The first block, if it has started,
    keeps its start and gets more time; everything after it moves whole. */
export function pushed(plan: Plan, weeks: number, today: string): Array<Dates & { id: string }> {
  const days = weeks * 7;
  return pushable(plan).map((b, i) => ({
    id: b.id,
    starts_on: b.starts_on === null ? null : i === 0 && b.starts_on <= today ? b.starts_on : addDays(b.starts_on, days),
    ends_on: addDays(b.ends_on, days),
  }));
}

/** What pushing moves, and the day the whole plan ends after it. */
export function pushPreview(plan: Plan, weeks: number, today: string): { blocks: number; checkpoints: number; end: string | null } {
  const moved = new Map(pushed(plan, weeks, today).map((d) => [d.id, d]));
  const ends = plan.phases.flatMap((p) => p.blocks).map((b) => moved.get(b.id)?.ends_on ?? b.ends_on);
  const checkpoints = [...moved.values()].filter((d) => d.starts_on === null).length;
  return { blocks: moved.size - checkpoints, checkpoints, end: ends.sort().at(-1) ?? null };
}

export const MAX_PUSH_WEEKS = 12;
/** Fewest weeks (1–12) that bring the first open block's end to today or later. */
export function defaultWeeks(plan: Plan, today: string): number {
  const first = pushable(plan)[0];
  const late = first ? daysBetween(first.ends_on, today) : 0;
  return Math.min(Math.max(Math.ceil(late / 7), 1), MAX_PUSH_WEEKS);
}
