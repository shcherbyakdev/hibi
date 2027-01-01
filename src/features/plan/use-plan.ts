"use client";

import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import type { Item, Routine } from "@/lib/sync/db";
import { useSync } from "@/lib/sync/provider";
import { usePrefs } from "@/lib/prefs";
import { bySortKey, isLive } from "@/features/items/model";
import { createPlanActions, readDayPlan, type DayPlan } from "./actions";
import { buildPlan, isBlock, type Plan } from "./model";

/** A goal's plan and its weekly habits. A block whose phase was deleted on
    another device still belongs to the goal, as an orphan. */
export function usePlan(goalId: string): { plan: Plan; habits: Routine[] } | undefined {
  const { db } = useSync();
  return useLiveQuery(async () => {
    const [phases, rows, routines] = await Promise.all([db.phases.filter(isLive).toArray(), db.items.where("phase_id").above("").filter(isLive).toArray(), db.routines.filter(isLive).toArray()]);
    const own = phases.filter((p) => p.goal_id === goalId);
    const ownIds = new Set(own.map((p) => p.id));
    const liveIds = new Set(phases.map((p) => p.id));
    const blocks = rows.filter(isBlock).filter((b) => ownIds.has(b.phase_id) || (b.goal_id === goalId && !liveIds.has(b.phase_id)));
    return {
      plan: buildPlan(own, blocks),
      habits: routines.filter((r) => r.goal_id === goalId && r.cadence === "week").sort((a, b) => (a.created_at < b.created_at ? -1 : 1)),
    };
  }, [db, goalId]);
}

export function useDayPlan(date: string, today: string): DayPlan | undefined {
  const { db } = useSync();
  const { weekStart } = usePrefs();
  return useLiveQuery(() => readDayPlan(db, date, today, weekStart), [db, date, today, weekStart]);
}

/** Every step of a block, by day. */
export function useSteps(blockId: string): Item[] | undefined {
  const { db } = useSync();
  return useLiveQuery(
    async () => (await db.items.where("parent_id").equals(blockId).filter(isLive).toArray()).sort((a, b) => ((a.plan_date ?? "") < (b.plan_date ?? "") ? -1 : (a.plan_date ?? "") > (b.plan_date ?? "") ? 1 : bySortKey(a, b))),
    [db, blockId],
  );
}

export function usePlanActions() {
  const { db, mutations } = useSync();
  return useMemo(() => createPlanActions(db, mutations), [db, mutations]);
}
