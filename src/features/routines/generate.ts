import { ITEM_PLAN_DEFAULTS, ROUTINE_PLAN_DEFAULTS, type Item, type LocalDb, type Routine } from "@/lib/sync/db";
import type { Mutations } from "@/lib/sync/mutate";
import { isLive, isOpen, keyBetween } from "@/features/items/model";
import { addDays, startOfWeek } from "@/features/planner/periods";
import type { PlanScope, RoutineCadence } from "@/db/enums";
import { daysFor, GENERATED_STAMP, habitWeek, isDue, occurrenceId } from "./model";

/** Make the copies due now: today's for a daily routine, this week's for a
    weekly one, unless there is one already — a deleted one too (deleting it
    is how a day or week gets skipped), or a task turned into the routine.
    Idempotent; the derived id makes copies from other devices land on the
    same row. Returns how many copies it made. */
export async function ensureCopies(db: LocalDb, m: Mutations, today: string, weekStart: 0 | 1): Promise<number> {
  const due = (await db.routines.filter(isLive).toArray()).filter((r) => (!r.starts_on || r.starts_on <= today) && (r.cadence === "week" || isDue(r.days, today)));
  if (!due.length) return 0;
  const start = startOfWeek(today, weekStart);
  const planned = (scope: PlanScope, from: string, to: string) => db.items.where("[plan_scope+plan_date]").between([scope, from], [scope, to], true, true).toArray();
  // This week's copies may sit on any of its days, or be dated the day
  // before it (see habitWeek).
  const [days, weeks] = await Promise.all([planned("day", start, addDays(start, 6)), planned("week", addDays(start, -1), addDays(start, 6))]);
  const todays = days.filter((i) => i.plan_date === today);
  const lists = {
    day: { place: { plan_scope: "day", plan_date: today } as const, key: today, copies: todays, last: lastKey(todays) },
    week: { place: { plan_scope: "week", plan_date: start } as const, key: `week:${start}`, copies: [...days, ...weeks], last: lastKey(weeks.filter((i) => i.plan_date === start)) },
  };
  let made = 0;
  for (const r of due) {
    const list = lists[r.cadence];
    if (list.copies.some((i) => i.routine_id === r.id)) continue;
    const sort_key = keyBetween(list.last, null);
    const wrote = await m.ensure(
      "items",
      {
        ...ITEM_PLAN_DEFAULTS,
        id: await occurrenceId(r.id, list.key),
        title: r.title,
        notes: "",
        status: "todo",
        priority: r.priority,
        ...list.place,
        goal_id: r.goal_id,
        routine_id: r.id,
        sort_key,
        done_at: null,
      },
      GENERATED_STAMP,
    );
    if (wrote) {
      made++;
      list.last = sort_key;
    }
  }
  return made;
}

const lastKey = (rows: Item[]) => rows.filter(isLive).reduce<string | null>((max, i) => (max === null || i.sort_key > max ? i.sort_key : max), null);

/** Last sort key in today's day list. */
async function lastTodayKey(db: LocalDb, today: string): Promise<string | null> {
  return lastKey(await db.items.where("[plan_scope+plan_date]").equals(["day", today]).toArray());
}

/** Turn a task into a routine. The task becomes today's copy: it's linked
    and moved to today (wherever it was), so the runner sees today (and this
    week) covered and doesn't add a second one. One transaction, so there's never a
    routine without its copy for the runner to fill in. */
export function routineFromTask(db: LocalDb, m: Mutations, item: Item, today: string, cadence: RoutineCadence = "day"): Promise<string> {
  return db.transaction("rw", db.routines, db.items, db.outbox, async () => {
    const id = await m.insert("routines", { ...ROUTINE_PLAN_DEFAULTS, title: item.title, priority: item.priority, goal_id: item.goal_id, cadence, days: daysFor(cadence) });
    const onToday = item.plan_scope === "day" && item.plan_date === today;
    await m.update("items", item.id, onToday ? { routine_id: id } : { routine_id: id, plan_scope: "day", plan_date: today, sort_key: keyBetween(await lastTodayKey(db, today), null) });
    return id;
  });
}

/** Once a week, or on days. Going daily, this week's open copy becomes
    today's, or it would stay next to the one the runner makes. */
export function setCadence(db: LocalDb, m: Mutations, r: Routine, cadence: RoutineCadence, today: string, weekStart: 0 | 1): Promise<void> {
  return db.transaction("rw", db.routines, db.items, db.outbox, async () => {
    await m.update("routines", r.id, { cadence, days: daysFor(cadence) });
    if (cadence === "week") return;
    const start = startOfWeek(today, weekStart);
    const copy = await db.items.where("routine_id").equals(r.id).filter((i) => isLive(i) && isOpen(i) && i.plan_scope === "week" && habitWeek(i, weekStart) === start).first();
    if (copy) await m.update("items", copy.id, { plan_scope: "day", plan_date: today, sort_key: keyBetween(await lastTodayKey(db, today), null) });
  });
}
