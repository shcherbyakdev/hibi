"use client";

import * as React from "react";
import type { Routine } from "@/lib/sync/db";
import { cn } from "@/lib/utils";
import { usePrefs } from "@/lib/prefs";
import { useCoarse } from "@/lib/use-media";
import { SEGMENTED_NAV_CLASS, segmentedItemClass } from "@/components/ui/segmented";
import { useItemSheet } from "@/features/items/components/item-sheet";
import { addDays, label, startOfWeek, toISODate } from "@/features/planner/periods";
import { blockState, isCheckpoint, rangeLabel, stack, type Block, type BlockState, type Plan } from "../model";
import { at, monthTicks, planRange, weekStarts, type Range } from "../scale";
import { useHabitWeeks } from "../use-plan";

type Scale = "all" | "weeks";
const SCALES: Array<[Scale, string]> = [["all", "Whole plan"], ["weeks", "Week by week"]];
const WEEKS_PX = 21; // a day, "Week by week"
/** Heights in px: a line of bars, a line of checkpoints, the row around them,
    and where the checkpoints start under the bars. For a finger every line is
    44px, which the marks' ::after areas fill without overlapping. */
const MOUSE = { bar: 35, checkpoint: 22, around: 17, under: 7 };
const FINGER = { bar: 44, checkpoint: 44, around: 4, under: 13 };

/** The name column: it stays put while the days scroll under it, and covers
    its row's border so the today line can't show through. */
const nameCol = "-mb-px w-33 shrink-0 border-r border-b px-3 text-left text-[13px] leading-[1.25] @min-[860px]/plan:w-52 bg-background sticky left-0 z-3 flex flex-col justify-center";
const days = "absolute inset-y-0 right-3.5 left-33 @min-[860px]/plan:left-52";

/** `text-current` is the goal's colour here (the track sets it). */
const BAR: Record<BlockState, string> = {
  done: "border-current/50 bg-current/25",
  running: "border-brand bg-brand/15 border-[1.5px]",
  late: "border-brand border-[1.5px] border-dashed",
  skipped: "border-foreground/20 before:bg-foreground/40 before:absolute before:inset-x-0 before:top-1/2 before:h-px",
  upcoming: "border-border bg-muted",
};

/** Phases as rows, blocks as bars, checkpoints as diamonds, weekly habits as
    rows of weeks. Places are shares of the track, so "Whole plan" follows
    the width without measuring it. */
export function Timeline({ plan, habits, today, tone, selected, onSelect }: { plan: Plan; habits: Routine[]; today: string; tone: string; selected: string | null; onSelect: (phaseId: string | null) => void }) {
  const { weekStart } = usePrefs();
  const [scale, setScale] = React.useState<Scale>("all");
  const scroller = React.useRef<HTMLDivElement>(null);
  const now = React.useRef<HTMLElement>(null);
  const range = planRange(plan);
  const inRange = range && range.start <= today && today <= range.end;
  const over = !!range && today > range.end;
  // Where the days don't fit, start a little before today.
  React.useLayoutEffect(() => {
    const el = scroller.current;
    el?.scrollTo({ left: over ? el.scrollWidth : (now.current?.offsetLeft ?? 0) - 60 });
    // Only when the scale is picked: not again at midnight, or as dates change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scale]);

  const width = range ? (scale === "weeks" ? { width: range.days * WEEKS_PX + 14 } : { minWidth: range.days * 2 + 14 }) : undefined;
  const todayAt = range && inRange ? at(range, today) + 0.5 / range.days : null;
  const ticks = !range ? [] : scale === "weeks" ? weekStarts(range, weekStart).map((date) => ({ date, label: label.monthDay(date) })) : monthTicks(range);
  const row = "relative flex border-b";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div role="group" aria-label="Scale" className={cn(SEGMENTED_NAV_CLASS, "shrink-0")}>
        {SCALES.map(([value, name]) => (
          <button key={value} type="button" aria-pressed={scale === value} onClick={() => setScale(value)} className={segmentedItemClass(scale === value)}>
            {name}
          </button>
        ))}
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto overscroll-x-contain border-t">
        <div className={cn("relative flex min-w-fit flex-col", scale === "weeks" && "w-fit")}>
          {/* Month or week lines and today, behind every row. */}
          {range ? (
            <div aria-hidden className={days}>
              {monthTicks(range).map((m) => (
                <i key={m.date} className="bg-border absolute inset-y-0 w-px" style={{ left: `${at(range, m.date) * 100}%` }} />
              ))}
              {todayAt !== null ? <i ref={now} className="bg-brand absolute inset-y-0 w-0.5 -translate-x-1/2" style={{ left: `${todayAt * 100}%` }} /> : null}
            </div>
          ) : null}

          {range ? (
            <div aria-hidden className={cn(row, "text-subtle bg-background sticky top-0 z-4 h-11 font-mono text-[11px]")}>
              <div className={nameCol} />
              <div className="relative mr-3.5 flex-1" style={width}>
                {ticks.map((t) => (
                  <span key={t.date} className="absolute bottom-1.5 pl-1.5 whitespace-nowrap uppercase" style={{ left: `${at(range, t.date) * 100}%` }}>
                    {t.label}
                  </span>
                ))}
                {todayAt !== null ? <i className="bg-brand absolute inset-y-0 w-0.5 -translate-x-1/2" style={{ left: `${todayAt * 100}%` }} /> : null}
                {todayAt !== null ? (
                  <span className={cn("bg-brand absolute top-0 rounded-b-[2px] px-1 py-0.5 whitespace-nowrap text-white", todayAt > 0.9 && "-translate-x-full")} style={{ left: `${todayAt * 100}%` }}>
                    {label.monthDay(today)}
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          {plan.phases.map(({ phase, blocks }) => (
            <div key={phase.id} role="group" aria-label={phase.name} className={row}>
              <button
                type="button"
                aria-pressed={selected === phase.id}
                onClick={() => onSelect(selected === phase.id ? null : phase.id)}
                className={cn(nameCol, "hover:bg-muted focus-visible:ring-ring/40 outline-none focus-visible:ring-2 focus-visible:ring-inset", selected === phase.id && "bg-muted", phase.kind === "optional" && "text-muted-foreground")}
              >
                <span className="line-clamp-2 break-words">{phase.name}</span>
              </button>
              <Track range={range} blocks={blocks} today={today} tone={tone} style={width} />
            </div>
          ))}

          {plan.orphans.length ? (
            <div role="group" aria-label="No phase" className={row}>
              <div className={cn(nameCol, "text-muted-foreground")}>No phase</div>
              <Track range={range} blocks={plan.orphans} today={today} tone={tone} style={width} />
            </div>
          ) : null}

          {range && habits.length ? <HabitRows range={range} habits={habits} today={today} tone={tone} style={width} /> : null}
        </div>
      </div>
    </div>
  );
}

/** One phase's blocks, on as many lines as overlaps need. Checkpoints go on
    a line of their own below: over the bars, one would cover most of a
    one-week block next to it. */
function Track({ range, blocks, today, tone, style }: { range: Range | null; blocks: Block[]; today: string; tone: string; style?: React.CSSProperties }) {
  const line = useCoarse() ? FINGER : MOUSE;
  const bars = stack(blocks.filter((b) => !isCheckpoint(b)));
  const checkpoints = stack(blocks.filter(isCheckpoint));
  const under = bars.length ? line.under + bars.length * line.bar : 14;
  const top = new Map([...bars.flatMap((on, i) => on.map((b) => [b.id, 10 + i * line.bar] as const)), ...checkpoints.flatMap((on, i) => on.map((b) => [b.id, under + i * line.checkpoint] as const))]);
  const height = Math.max(52, line.around + bars.length * line.bar + checkpoints.length * line.checkpoint);
  return (
    <div data-track className={cn("relative mr-3.5 flex-1", tone)} style={{ ...style, height }}>
      {range && blocks.length ? (
        // In date order, so Tab walks the plan.
        blocks.map((b) => <Mark key={b.id} block={b} range={range} top={top.get(b.id)!} state={blockState(b, today)} />)
      ) : (
        <span className="text-subtle flex h-full items-center px-3 text-[13px]">No dates yet</span>
      )}
    </div>
  );
}

const pct = (share: number) => `${share * 100}%`;

function Mark({ block: b, range, top, state }: { block: Block; range: Range; top: number; state: BlockState }) {
  const sheet = useItemSheet();
  const end = at(range, addDays(b.ends_on, 1));
  const text = `${b.title}, ${rangeLabel(b.starts_on, b.ends_on)}, ${state}`;
  const common = { type: "button" as const, title: text, onClick: () => sheet.open(b.id) };
  const focus = "outline-none focus-visible:ring-2 focus-visible:ring-ring/60";

  if (isCheckpoint(b))
    return (
      <button {...common} aria-label={`Checkpoint: ${text}`} className={cn("group/mark absolute z-2 flex size-6 -translate-x-1/2 items-center justify-center rounded-md pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5", focus)} style={{ left: pct(end), top }}>
        <span
          className={cn(
            "bg-background group-hover/mark:border-foreground size-3.25 rotate-45 rounded-[1px] border-[1.5px]",
            state === "done" ? "border-current bg-current" : state === "late" ? "border-brand border-dashed" : state === "running" ? "border-brand" : state === "skipped" ? "border-foreground/25" : "border-foreground/60",
          )}
        />
      </button>
    );

  const start = at(range, b.starts_on!);
  return (
    <button
      {...common}
      aria-label={text}
      // The ::after widens a one-day bar's click area; the bar stays true to its dates.
      className={cn(
        "hover:border-foreground/60 @container/bar absolute z-1 h-7.5 min-w-1.5 rounded-[2px] border text-[12px] leading-7 after:absolute after:inset-y-0 after:-inset-x-0.5 pointer-coarse:after:-inset-y-2 hover:z-2 focus-visible:z-2",
        BAR[state],
        focus,
      )}
      style={{ left: `calc(${pct(start)} + 1px)`, width: `calc(${pct(end - start)} - 2px)`, top }}
    >
      <span className={cn("hidden overflow-clip text-left text-ellipsis whitespace-nowrap @min-[64px]/bar:block", state === "skipped" ? "text-muted-foreground line-through" : "text-foreground")}>
        <span className="sticky left-33 px-1.5 @min-[860px]/plan:left-52">
          {state === "done" ? "✓ " : ""}
          {b.title}
        </span>
      </span>
    </button>
  );
}

function HabitRows({ range, habits, today, tone, style }: { range: Range; habits: Routine[]; today: string; tone: string; style?: React.CSSProperties }) {
  const { weekStart } = usePrefs();
  const done = useHabitWeeks(habits);
  const now = startOfWeek(today, weekStart);
  return habits.map((r) => {
    const first = startOfWeek(r.starts_on ?? toISODate(new Date(r.created_at)), weekStart);
    const weeks = weekStarts(range, weekStart).filter((w) => w >= first);
    const ticked = weeks.filter((w) => done?.get(r.id)?.has(w));
    return (
      <div key={r.id} className="relative flex h-10 border-b">
        <div className={nameCol}>
          <span className="line-clamp-2 break-words">{r.title}</span>
        </div>
        <div role="img" aria-label={`${r.title}, every week: done in ${ticked.length} of ${weeks.filter((w) => w <= now).length} weeks so far`} className={cn("relative mr-3.5 flex-1", tone)} style={style}>
          {weeks.map((w) => (
            <i
              key={w}
              className={cn("absolute top-3.5 h-3 rounded-[2px]", ticked.includes(w) ? "bg-current" : w === now ? "border-brand border-[1.5px]" : "bg-foreground/[0.09]")}
              style={{ left: `calc(${pct(at(range, w))} + 1px)`, width: `calc(${pct(Math.min(7 / range.days, 1 - at(range, w)))} - 3px)` }}
            />
          ))}
        </div>
      </div>
    );
  });
}
