import type { Goal, LocalDb } from "@/lib/sync/db";
import type { Mutations } from "@/lib/sync/mutate";
import { isLive } from "@/features/items/model";

/** Soft-deletes the goal with its plan (phases, blocks) and its routines (no
    more copies); its tasks and a block's steps stay, unlinked (the UI
    confirms). Unlinked blocks would all land in the Inbox. One transaction:
    the mutations' own transactions nest in it, so a crash can't leave a live
    goal half taken apart. */
export function removeGoal(db: LocalDb, m: Mutations, goal: Goal): Promise<void> {
  return db.transaction("rw", db.items, db.goals, db.phases, db.routines, db.outbox, async () => {
    const phases = (await db.phases.where("goal_id").equals(goal.id).toArray()).filter(isLive);
    const inPlan = await db.items.where("phase_id").anyOf(phases.map((p) => p.id)).toArray();
    const linked = await db.items.where("goal_id").equals(goal.id).toArray();
    for (const i of new Map([...inPlan, ...linked].map((i) => [i.id, i])).values()) {
      if (!i.phase_id) await m.update("items", i.id, { goal_id: null });
      else if (isLive(i)) await m.remove("items", i.id);
    }
    for (const p of phases) await m.remove("phases", p.id);
    const routines = await db.routines.filter((r) => r.goal_id === goal.id && isLive(r)).toArray();
    for (const r of routines) await m.remove("routines", r.id);
    await m.remove("goals", goal.id);
  });
}
