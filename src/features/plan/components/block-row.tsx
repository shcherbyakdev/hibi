"use client";

import * as React from "react";
import Link from "next/link";
import type { Item } from "@/lib/sync/db";
import { cn } from "@/lib/utils";
import { AddNamed } from "@/components/shared/inline-name";
import { isOpen } from "@/features/items/model";
import { DoneCheck } from "@/features/items/components/done-check";
import { HoverActions, ItemRow } from "@/features/items/components/item-row";
import { useItemSheet } from "@/features/items/components/item-sheet";
import { useRoutine } from "@/features/routines/use-routines";
import { RowTime } from "@/features/time/components/row-timer";
import type { DayBlock } from "../actions";
import { isCheckpoint, whenLabel } from "../model";
import { usePlanActions } from "../use-plan";
import { SourceList } from "./source-list";

/** A block or a habit, in Today and the goal's panel: title, one quiet line, sources, and what's below. The
    top part is the focus stop, so the task keys (shortcuts.tsx) work on it. */
export function PlanRow({ item, today, diamond, meta, sources, children }: { item: Item; today: string; diamond?: boolean; meta: React.ReactNode; sources: string; children?: React.ReactNode }) {
  const sheet = useItemSheet();
  const done = item.status === "done";
  return (
    <div className="border-b py-1.5">
      <div
        tabIndex={0}
        data-item-id={item.id}
        aria-label={item.title}
        className="group/row hover:bg-muted focus-visible:bg-muted has-data-popup-open:bg-muted focus-visible:ring-ring/50 relative flex items-start gap-3 rounded-lg px-3 py-1.5 text-[14px] outline-none transition-colors duration-150 focus-visible:ring-1"
      >
        <DoneCheck item={item} diamond={diamond} className="border-foreground/20 hover:border-foreground/45 mt-0.5" />
        <div className="min-w-0 flex-1">
          <button type="button" tabIndex={-1} onClick={() => sheet.open(item.id)} className={cn("block max-w-full text-left leading-5 break-words outline-none", done && "text-muted-foreground line-through")}>
            {item.title}
          </button>
          <p className="text-subtle text-xs leading-5">{meta}</p>
        </div>
        <RowTime item={item} />
        <HoverActions item={item} today={today} className="top-1 right-1 h-7" />
      </div>
      {/* Under the title: padding 12 + checkbox 16 + gap 12. */}
      <div className="flex flex-col pr-1 pl-10">
        <SourceList text={sources} className="pb-1" />
        {children}
      </div>
    </div>
  );
}

// The ::after is the finger-sized part.
const metaButton = "relative pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-2.5 text-muted-foreground hover:text-foreground focus-visible:ring-ring/40 -my-1 ml-1.5 rounded-md px-1.5 py-1 whitespace-nowrap outline-none focus-visible:ring-2";

/** A block on a day, with that day's steps. `onPush` offers "Push plan later". */
export function BlockRow({ entry: { block, phase, goal, steps }, date, today, onPush }: { entry: DayBlock; date: string; today: string; onPush?: () => void }) {
  const actions = usePlanActions();
  const [adding, setAdding] = React.useState(false);
  const addLabel = date === today ? "Add a step for today" : "Add a step for this day";
  return (
    <PlanRow
      item={block}
      today={today}
      diamond={isCheckpoint(block)}
      meta={
        <>
          <Link href={`/goals/${goal.id}`} title={goal.name} className="hover:text-foreground focus-visible:text-foreground outline-none focus-visible:underline">
            {phase.name}
          </Link>
          , {whenLabel(block, date)}
          {isOpen(block) && !isCheckpoint(block) ? (
            <button type="button" title={addLabel} aria-label={`${addLabel}: ${block.title}`} onClick={() => setAdding(true)} className={metaButton}>
              + Step
            </button>
          ) : null}
          {onPush ? (
            <button type="button" onClick={onPush} className={metaButton}>
              Push plan later
            </button>
          ) : null}
        </>
      }
      sources={block.sources}
    >
      <div className="-ml-2">
        {steps.map((s) => (
          <ItemRow key={s.id} item={s} today={today} />
        ))}
        {adding ? <AddNamed label={addLabel} maxLength={500} onAdd={(title) => void actions.addStep(block, title, date)} onClose={() => setAdding(false)} className="my-1 ml-2 w-[calc(100%-0.5rem)]" /> : null}
      </div>
    </PlanRow>
  );
}

/** This week's copy of a weekly habit; its sources are on the routine. */
export function HabitRow({ item, today }: { item: Item; today: string }) {
  const routine = useRoutine(item.routine_id);
  return <PlanRow item={item} today={today} meta="this week" sources={routine?.sources ?? ""} />;
}
