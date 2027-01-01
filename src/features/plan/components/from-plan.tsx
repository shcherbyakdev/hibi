"use client";

import { isOpen } from "@/features/items/model";
import { GroupHeader } from "@/features/planner/components/planner-board";
import type { DayPlan } from "../actions";
import { BlockRow, HabitRow } from "./block-row";

/** What the plans of all goals ask for on a day. Nothing when they don't. */
export function FromPlan({ plan: { blocks, habits }, date, today }: { plan: DayPlan; date: string; today: string }) {
  if (!blocks.length && !habits.length) return null;
  const open = [...blocks.map((e) => e.block), ...habits].filter(isOpen).length;
  return (
    <section>
      <GroupHeader count={open} className="px-3">
        From your plan
      </GroupHeader>
      {blocks.map((e) => (
        <BlockRow key={e.block.id} entry={e} date={date} today={today} />
      ))}
      {habits.map((i) => (
        <HabitRow key={i.id} item={i} today={today} />
      ))}
    </section>
  );
}
