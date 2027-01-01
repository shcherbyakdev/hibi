import type { PhaseKind } from "@/db/enums";
import { ITEM_PLAN_DEFAULTS, ROUTINE_PLAN_DEFAULTS, type Goal, type Item, type LocalDb, type Phase } from "@/lib/sync/db";
import type { Mutations, NewRow } from "@/lib/sync/mutate";
import { bySortKey, isLive, isOpen, keyBetween, parseQuickTitle } from "@/features/items/model";
import { addDays, startOfWeek } from "@/features/planner/periods";
import { habitWeek, WEEKLY_DAYS } from "@/features/routines/model";
import { datesError, isBlock, nextBlockDates, onDay, pushed, type Block, type Dates, type Plan, type PlanPhase } from "./model";
import type { Draft } from "./paste";

export type Undo = () => Promise<void>;

/** A block's row. Blocks are listed by date, so sort_key (required) is moot. */
const blockRow = (phase: Pick<Phase, "id" | "goal_id">, b: Dates & { title: string; notes?: string; sources?: string }): NewRow<"items"> => ({
  ...ITEM_PLAN_DEFAULTS,
  notes: "",
  ...b,
  phase_id: phase.id,
  goal_id: phase.goal_id,
  status: "todo",
  priority: 0,
  plan_scope: null,
  plan_date: null,
  routine_id: null,
  sort_key: "a0",
  done_at: null,
});

/** Writes to a goal's plan. Plain functions over (db, mutations), so they can
    be tested without React; use-plan.ts hands them to components. */
export function createPlanActions(db: LocalDb, m: Mutations) {
  const inOne = <T>(fn: () => Promise<T>) => db.transaction("rw", db.items, db.phases, db.routines, db.outbox, fn);
  const liveBlocks = async (phaseId: string) => (await db.items.where("phase_id").equals(phaseId).toArray()).filter(isLive);

  return {
    async addPhase(goalId: string, name: string, kind: PhaseKind = "main"): Promise<string | null> {
      const n = name.trim().slice(0, 120);
      return n ? m.insert("phases", { goal_id: goalId, name: n, result: "", kind }) : null;
    },

    async editPhase(p: Phase, patch: Partial<Pick<Phase, "name" | "result" | "kind">>): Promise<void> {
      const next = { ...patch };
      if (next.name !== undefined) next.name = next.name.trim().slice(0, 120);
      if (next.name === "") return;
      if (next.result !== undefined) next.result = next.result.slice(0, 2000);
      await m.update("phases", p.id, next);
    },

    /** With its blocks; their steps stay as ordinary tasks. */
    removePhase: (p: Phase): Promise<void> =>
      inOne(async () => {
        for (const b of await liveBlocks(p.id)) await m.remove("items", b.id);
        await m.remove("phases", p.id);
      }),

    /** Marks everything still open as skipped, so it never reaches Today. */
    skipPhase: (p: Phase): Promise<Undo> =>
      inOne(async () => {
        const open = (await liveBlocks(p.id)).filter(isOpen);
        for (const b of open) await m.update("items", b.id, { status: "dropped" });
        return () => inOne(async () => void (await Promise.all(open.map((b) => m.update("items", b.id, { status: b.status })))));
      }),

    async addBlock(p: PlanPhase, title: string, today: string, checkpoint = false): Promise<string | null> {
      const t = title.trim().slice(0, 500);
      if (!t) return null;
      const d = nextBlockDates(p, today);
      return m.insert("items", blockRow(p.phase, { title: t, ...(checkpoint ? { starts_on: null, ends_on: d.starts_on! } : d) }));
    },

    /** False when the dates can't be saved (datesError says why). */
    async setDates(b: Block, d: Dates, today: string): Promise<boolean> {
      if (datesError(d, today)) return false;
      await m.update("items", b.id, { starts_on: d.starts_on, ends_on: d.ends_on });
      return true;
    },

    setPhase: (b: Block, phaseId: string): Promise<void> => m.update("items", b.id, { phase_id: phaseId }),
    setSources: (i: Item, text: string): Promise<void> => m.update("items", i.id, { sources: text.slice(0, 20000) }),

    /** An ordinary task for a day, linked to the block and its goal. */
    async addStep(b: Block, raw: string, date: string): Promise<void> {
      if (!raw.trim()) return;
      const { title, priority } = parseQuickTitle(raw);
      const last = (await db.items.where("[plan_scope+plan_date]").equals(["day", date]).toArray()).filter(isLive).sort(bySortKey).at(-1);
      await m.insert("items", {
        ...ITEM_PLAN_DEFAULTS,
        title: title.slice(0, 500),
        notes: "",
        status: "todo",
        priority,
        plan_scope: "day",
        plan_date: date,
        goal_id: b.goal_id,
        parent_id: b.id,
        routine_id: null,
        sort_key: keyBetween(last?.sort_key ?? null, null),
        done_at: null,
      });
    },

    /** Adds a parsed plan (paste.ts), all of it or nothing. False if it has
        errors or nothing new to add, or the goal has a plan already: a second
        click finds the first one's phases. */
    paste: (goalId: string, d: Draft): Promise<boolean> =>
      inOne(async () => {
        // Deleting a plan's phases leaves its habits, so pasting a corrected one finds them here.
        const have = new Set((await db.routines.filter((r) => isLive(r) && r.goal_id === goalId && r.cadence === "week").toArray()).map((r) => r.title));
        const habits = d.habits.filter((h) => !have.has(h.title));
        if (d.errors.length || !(d.phases.length || habits.length)) return false;
        if ((await db.phases.where("goal_id").equals(goalId).toArray()).some(isLive)) return false;
        for (const { blocks, ...p } of d.phases) {
          const phase = { id: await m.insert("phases", { goal_id: goalId, ...p }), goal_id: goalId };
          for (const b of blocks) await m.insert("items", blockRow(phase, b));
        }
        for (const h of habits) await m.insert("routines", { ...ROUTINE_PLAN_DEFAULTS, ...h, cadence: "week", days: WEEKLY_DAYS, priority: 0, goal_id: goalId });
        return true;
      }),

    /** Moves what's left of the plan (model.ts, pushed). */
    push: (plan: Plan, weeks: number, today: string): Promise<Undo> =>
      inOne(async () => {
        const before = new Map(plan.phases.flatMap((p) => p.blocks).map((b) => [b.id, { starts_on: b.starts_on, ends_on: b.ends_on }]));
        const moved = pushed(plan, weeks, today);
        for (const { id, ...dates } of moved) await m.update("items", id, dates);
        return () => inOne(async () => void (await Promise.all(moved.map(({ id }) => m.update("items", id, before.get(id)!)))));
      }),
  };
}

export type DayBlock = { block: Block; phase: Phase; goal: Goal; steps: Item[] };
export type DayPlan = { blocks: DayBlock[]; habits: Item[] };

/** What the plans of all live goals ask for on a day: blocks with that day's
    steps and, today, this week's habits. */
export async function readDayPlan(db: LocalDb, date: string, today: string, weekStart: 0 | 1): Promise<DayPlan> {
  const start = startOfWeek(today, weekStart);
  const [rows, phases, goals, week] = await Promise.all([
    db.items.where("phase_id").above("").filter(isLive).toArray(),
    db.phases.filter(isLive).toArray(),
    db.goals.filter(isLive).toArray(),
    // From the day before: see habitWeek.
    date === today ? db.items.where("[plan_scope+plan_date]").between(["week", addDays(start, -1)], ["week", addDays(start, 6)], true, true).toArray() : [],
  ]);
  const phaseById = new Map(phases.map((p) => [p.id, p]));
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const joined = onDay(rows.filter(isBlock), date, today).flatMap((block) => {
    const phase = phaseById.get(block.phase_id);
    const goal = phase && goalById.get(phase.goal_id);
    return phase && goal ? [{ block, phase, goal }] : [];
  });
  const steps = await db.items.where("parent_id").anyOf(joined.map((e) => e.block.id)).toArray();
  const onDate = steps.filter((s) => isLive(s) && s.plan_scope === "day" && s.plan_date === date).sort(bySortKey);
  return {
    blocks: joined.map((e) => ({ ...e, steps: onDate.filter((s) => s.parent_id === e.block.id) })),
    habits: week.filter((i) => isLive(i) && i.routine_id && i.status !== "dropped" && habitWeek(i, weekStart) === start).sort(bySortKey),
  };
}
