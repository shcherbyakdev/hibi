"use client";

import * as React from "react";
import { isOpen } from "@/features/items/model";
import { GroupHeader } from "@/features/planner/components/planner-board";
import type { DayPlan } from "../actions";
import { blockState } from "../model";
import { BlockRow, HabitRow } from "./block-row";
import { PushDialog } from "./push-dialog";

/** What the plans of all goals ask for on a day. Nothing when they don't. */
export function FromPlan({ plan: { blocks, habits }, date, today }: { plan: DayPlan; date: string; today: string }) {
  const [push, setPush] = React.useState<{ goalId: string; open: boolean } | null>(null);
  if (!blocks.length && !habits.length && !push?.open) return null;
  const open = [...blocks.map((e) => e.block), ...habits].filter(isOpen).length;
  // One offer per plan, on its first late block. Parallel phases aren't
  // pushed, so a late block of one doesn't offer it.
  const offered = new Map(blocks.filter((e) => date === today && blockState(e.block, today) === "late" && e.phase.kind !== "parallel").map((e) => [e.goal.id, e.block.id] as const).reverse());
  return (
    <section>
      <GroupHeader count={open} className="px-3">
        From your plan
      </GroupHeader>
      {blocks.map((e) => (
        <BlockRow key={e.block.id} entry={e} date={date} today={today} onPush={offered.get(e.goal.id) === e.block.id ? () => setPush({ goalId: e.goal.id, open: true }) : undefined} />
      ))}
      {habits.map((i) => (
        <HabitRow key={i.id} item={i} today={today} />
      ))}
      {push ? <PushDialog goalId={push.goalId} today={today} open={push.open} onOpenChange={(o) => setPush({ ...push, open: o })} /> : null}
    </section>
  );
}
