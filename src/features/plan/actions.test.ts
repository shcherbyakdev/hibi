import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { ITEM_PLAN_DEFAULTS, LocalDb, ROUTINE_PLAN_DEFAULTS, type Goal, type Item, type Phase } from "@/lib/sync/db";
import { createMutations, type Mutations } from "@/lib/sync/mutate";
import { removeGoal } from "@/features/goals/remove-goal";
import { createPlanActions, readDayPlan } from "./actions";
import { ensureCopies } from "@/features/routines/generate";
import { isLive } from "@/features/items/model";
import { buildPlan, isBlock, type Block } from "./model";
import { readOutline } from "./outline";

const USER = "00000000-0000-4000-8000-000000000001";
const TODAY = "2027-03-10";

let db: LocalDb;
let m: Mutations;
let plan: ReturnType<typeof createPlanActions>;
let goal: Goal;
beforeEach(async () => {
  db = new LocalDb(`plan-${crypto.randomUUID()}`);
  m = createMutations(db, USER, () => {});
  plan = createPlanActions(db, m);
  goal = await addGoal("Learn to sail");
});

async function addGoal(name: string): Promise<Goal> {
  const id = await m.insert("goals", { name, notes: "", icon: null, weekly_target: 5, layout: "graph", sort_key: "a0" });
  return (await db.goals.get(id))!;
}
const task = (over: Partial<Item> = {}) =>
  m.insert("items", { ...ITEM_PLAN_DEFAULTS, title: "Task", notes: "", status: "todo", priority: 0, plan_scope: null, plan_date: null, goal_id: goal.id, routine_id: null, sort_key: "a0", done_at: null, ...over });
const item = async (id: string) => (await db.items.get(id))!;
const block = async (id: string) => (await item(id)) as Block;
const phase = async (name = "Basics", kind?: Phase["kind"]) => (await db.phases.get((await plan.addPhase(goal.id, name, kind))!))!;
const addBlock = (p: Phase, starts_on: string | null, ends_on: string, over: Partial<Item> = {}) => task({ phase_id: p.id, starts_on, ends_on, ...over });
const current = async () => buildPlan(await db.phases.toArray(), (await db.items.toArray()).filter(isBlock));
const queued = () => db.outbox.count();

describe("phases and blocks", () => {
  it("adds a phase, cut to length, and nothing for a blank name", async () => {
    expect(await phase("  Basics  ", "parallel")).toMatchObject({ goal_id: goal.id, name: "Basics", kind: "parallel", result: "" });
    expect((await phase("x".repeat(130))).name.length).toBe(120);
    const before = await queued();
    expect(await plan.addPhase(goal.id, "   ")).toBeNull();
    expect(await queued()).toBe(before);
  });

  it("edits a phase but never empties its name", async () => {
    const p = await phase();
    await plan.editPhase(p, { name: "  " });
    await plan.editPhase(p, { result: "r".repeat(2100), kind: "optional" });
    const saved = (await db.phases.get(p.id))!;
    expect(saved).toMatchObject({ name: "Basics", kind: "optional" });
    expect(saved.result.length).toBe(2000);
  });

  it("adds blocks and checkpoints after what the phase has", async () => {
    const p = await phase();
    await addBlock(p, "2027-03-01", "2027-03-14");
    const now = await current();
    const [entry] = now.phases;
    expect(await item((await plan.addBlock(now, entry, " Knots ", TODAY))!)).toMatchObject({
      title: "Knots", phase_id: p.id, goal_id: goal.id, starts_on: "2027-03-15", ends_on: "2027-03-21", plan_scope: null, plan_date: null, sort_key: "a0", status: "todo",
    });
    expect(await item((await plan.addBlock(now, entry, "Test", TODAY, true))!)).toMatchObject({ starts_on: null, ends_on: "2027-03-15" });
    expect((await item((await plan.addBlock(now, entry, "x".repeat(600), TODAY))!)).title.length).toBe(500);
    expect(await plan.addBlock(now, entry, "  ", TODAY)).toBeNull();
  });

  it("refuses dates the server would refuse", async () => {
    const b = await block(await addBlock(await phase(), "2027-03-01", "2027-03-14"));
    const before = await queued();
    expect(await plan.setDates(b, { starts_on: "2027-03-15", ends_on: "2027-03-14" }, TODAY)).toBe(false);
    expect(await queued()).toBe(before);
    expect(await plan.setDates(b, { starts_on: "2027-03-02", ends_on: "2027-03-15" }, TODAY)).toBe(true);
    expect(await item(b.id)).toMatchObject({ starts_on: "2027-03-02", ends_on: "2027-03-15" });
  });

  it("adds a step for a day, under the block and its goal", async () => {
    const b = await block(await addBlock(await phase(), "2027-03-01", "2027-03-14"));
    await plan.addStep(b, "Buy rope !2", TODAY);
    await plan.addStep(b, "  ", TODAY);
    const steps = await db.items.where("parent_id").equals(b.id).toArray();
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({ title: "Buy rope", priority: 2, plan_scope: "day", plan_date: TODAY, goal_id: goal.id, phase_id: null, ends_on: null });
  });
});

describe("when life happens", () => {
  it("pushes the plan and puts every date back on undo", async () => {
    const p = await phase();
    const a = await addBlock(p, "2027-03-01", "2027-03-07");
    const b = await addBlock(p, "2027-03-08", "2027-03-14");
    const undo = await plan.push(await current(), 1, TODAY);
    expect(await item(a)).toMatchObject({ starts_on: "2027-03-01", ends_on: "2027-03-14" });
    expect(await item(b)).toMatchObject({ starts_on: "2027-03-15", ends_on: "2027-03-21" });
    await undo();
    expect(await item(a)).toMatchObject({ starts_on: "2027-03-01", ends_on: "2027-03-07" });
    expect(await item(b)).toMatchObject({ starts_on: "2027-03-08", ends_on: "2027-03-14" });
  });

  it("writes nothing when nothing is left to push", async () => {
    await addBlock(await phase(), "2027-03-01", "2027-03-07", { status: "done", done_at: "2027-03-07T10:00:00Z" });
    const before = await queued();
    await plan.push(await current(), 1, TODAY);
    expect(await queued()).toBe(before);
  });

  it("skips a phase's open blocks, and undo brings their status back", async () => {
    const p = await phase();
    const todo = await addBlock(p, "2027-03-01", "2027-03-07");
    const doing = await addBlock(p, null, "2027-03-14", { status: "doing" });
    const done = await addBlock(p, "2027-02-01", "2027-02-07", { status: "done", done_at: "2027-02-07T10:00:00Z" });
    const undo = await plan.skipPhase(p);
    expect([(await item(todo)).status, (await item(doing)).status, (await item(done)).status]).toEqual(["dropped", "dropped", "done"]);
    await undo();
    expect([(await item(todo)).status, (await item(doing)).status, (await item(done)).status]).toEqual(["todo", "doing", "done"]);
  });

  it("deletes a phase with its blocks; steps stay", async () => {
    const p = await phase();
    const other = await addBlock(await phase("Next"), "2027-04-01", "2027-04-07");
    const b = await addBlock(p, "2027-03-01", "2027-03-07");
    const step = await task({ parent_id: b, plan_scope: "day", plan_date: TODAY });
    await plan.removePhase(p);
    expect((await db.phases.get(p.id))!.deleted_at).not.toBeNull();
    expect((await item(b)).deleted_at).not.toBeNull();
    expect((await item(step)).deleted_at).toBeNull();
    expect((await item(other)).deleted_at).toBeNull();
  });
});

describe("creating a plan", () => {
  const text = "Basics\n\tResult: a trip\n\tKnots 1w\n\t\tGuide https://example.com\n\t\tslowly\n\tCheckpoint: test\nReading (parallel)\nLong run, every week\n\teasy pace";
  const draft = (t: string) => readOutline(t, "2027-03-08", goal.name, TODAY).draft;
  const live = async () => ({
    phases: (await db.phases.toArray()).filter(isLive).map((p) => p.name),
    items: (await db.items.toArray()).filter(isLive).map((i) => i.title),
    routines: (await db.routines.toArray()).filter(isLive).map((r) => r.title),
  });

  it("writes phases, blocks, checkpoints and habits, linked and in order", async () => {
    expect(await plan.create(goal.id, draft(text))).not.toBeNull();
    const { phases, orphans } = await current();
    expect(orphans).toEqual([]);
    expect(phases.map((p) => [p.phase.name, p.phase.kind, p.phase.result, p.phase.goal_id])).toEqual([["Basics", "main", "a trip", goal.id], ["Reading", "parallel", "", goal.id]]);
    expect(phases[0].blocks).toMatchObject([
      { title: "Knots", starts_on: "2027-03-08", ends_on: "2027-03-14", notes: "slowly", sources: "Guide https://example.com", goal_id: goal.id, plan_scope: null },
      { title: "Test", starts_on: null, ends_on: "2027-03-14" },
    ]);
    expect(await db.routines.toArray()).toMatchObject([{ title: "Long run", cadence: "week", days: 2, starts_on: "2027-03-08", sources: "easy pace", goal_id: goal.id }]);
  });

  it("keeps phases that start together in the order they were written", async () => {
    await plan.create(goal.id, draft("Zero\nYoga (parallel)\nArt (parallel)\nMusic (parallel)"));
    expect((await current()).phases.map((p) => p.phase.name)).toEqual(["Zero", "Yoga", "Art", "Music"]);
  });

  it("creates a plan once", async () => {
    const d = draft(text);
    const made = await Promise.all([plan.create(goal.id, d), plan.create(goal.id, d)]);
    expect(made.filter(Boolean)).toHaveLength(1);
    const before = await queued();
    expect(await plan.create(goal.id, d)).toBeNull();
    expect(await plan.create((await addGoal("Other")).id, draft(""))).toBeNull(); // nothing in it
    expect(await queued()).toBe(before + 1); // the other goal
  });

  it("undoes all of it, with the copies its habits made, and can be made again", async () => {
    await task({ title: "Mine" });
    const undo = (await plan.create(goal.id, draft(text)))!;
    await ensureCopies(db, m, TODAY, 1);
    expect((await live()).items.sort()).toEqual(["Knots", "Long run", "Mine", "Reading", "Test"]);
    await undo();
    expect(await live()).toEqual({ phases: [], items: ["Mine"], routines: [] });
    expect(await plan.create(goal.id, draft(text))).not.toBeNull();
    expect((await live()).routines).toEqual(["Long run"]);
  });

  it("keeps the weekly habits the goal already has, also when undone", async () => {
    await plan.create(goal.id, draft("A\nRow, every week"));
    for (const p of await db.phases.toArray()) await plan.removePhase(p);
    const undo = (await plan.create(goal.id, draft("A\nRow, every week\nSwim, every week")))!;
    expect((await live()).routines.sort()).toEqual(["Row", "Swim"]);
    await undo();
    expect((await live()).routines).toEqual(["Row"]);
  });
});

describe("deleting a goal", () => {
  const build = async () => {
    const p = await phase();
    const b = await addBlock(p, "2027-03-01", "2027-03-07");
    const step = await task({ parent_id: b, plan_scope: "day", plan_date: TODAY });
    const loose = await task();
    const r = await m.insert("routines", { ...ROUTINE_PLAN_DEFAULTS, title: "Long run", priority: 0, goal_id: goal.id, days: 127 });
    return { p, b, step, loose, r };
  };

  it("takes the plan and routines with it, and keeps tasks and steps", async () => {
    const { p, b, step, loose, r } = await build();
    await removeGoal(db, m, goal);
    expect([(await db.goals.get(goal.id))!.deleted_at, (await db.phases.get(p.id))!.deleted_at, (await item(b)).deleted_at, (await db.routines.get(r))!.deleted_at]).not.toContain(null);
    expect(await item(step)).toMatchObject({ deleted_at: null, goal_id: null });
    expect(await item(loose)).toMatchObject({ deleted_at: null, goal_id: null });
  });

  it("does all of it or none", async () => {
    const { p, b, loose } = await build();
    const before = await queued();
    const broken: Mutations = { ...m, remove: (table, id) => (table === "goals" ? Promise.reject(new Error("crash")) : m.remove(table, id)) };
    await expect(removeGoal(db, broken, goal)).rejects.toThrow("crash");
    expect((await db.phases.get(p.id))!.deleted_at).toBeNull();
    expect((await item(b)).deleted_at).toBeNull();
    expect((await item(loose)).goal_id).toBe(goal.id);
    expect(await queued()).toBe(before);
  });
});

describe("readDayPlan", () => {
  it("joins what runs on a day to its phase, goal and that day's steps", async () => {
    const p = await phase();
    const b = await addBlock(p, "2027-03-01", "2027-03-14");
    await addBlock(p, "2027-03-15", "2027-03-28");
    const step = await task({ parent_id: b, plan_scope: "day", plan_date: TODAY });
    await task({ parent_id: b, plan_scope: "day", plan_date: "2027-03-09" });
    await task({ plan_scope: "day", plan_date: TODAY });
    const day = await readDayPlan(db, TODAY, TODAY, 1);
    expect(day.blocks.map((e) => [e.block.id, e.phase.id, e.goal.id, e.steps.map((s) => s.id)])).toEqual([[b, p.id, goal.id, [step]]]);
  });

  it("leaves out blocks whose goal or phase is gone, and deleted ones", async () => {
    const gone = await phase("Gone");
    await addBlock(gone, "2027-03-01", "2027-03-14");
    await m.remove("phases", gone.id);
    await m.remove("items", await addBlock(await phase(), "2027-03-01", "2027-03-14"));
    const other = await addGoal("Other");
    const theirs = (await plan.addPhase(other.id, "Theirs"))!;
    await task({ goal_id: other.id, phase_id: theirs, starts_on: "2027-03-01", ends_on: "2027-03-14" });
    await m.remove("goals", other.id);
    expect((await readDayPlan(db, TODAY, TODAY, 1)).blocks).toEqual([]);
  });

  it("shows one week's habits on the Sunday the first day of the week changes", async () => {
    const r = await m.insert("routines", { ...ROUTINE_PLAN_DEFAULTS, title: "Row", priority: 0, goal_id: goal.id, days: 2, cadence: "week" });
    const last = await task({ routine_id: r, plan_scope: "week", plan_date: "2027-03-07" }); // made under Sunday weeks
    const next = await task({ routine_id: r, plan_scope: "week", plan_date: "2027-03-14" });
    const on = async (day: string) => (await readDayPlan(db, day, day, 1)).habits.map((i) => i.id);
    expect(await on("2027-03-14")).toEqual([last]);
    expect(await on("2027-03-15")).toEqual([next]);
  });

  it("brings this week's habits, today only", async () => {
    const r = await m.insert("routines", { ...ROUTINE_PLAN_DEFAULTS, title: "Long run", priority: 0, goal_id: goal.id, days: 2, cadence: "week" });
    const habit = await task({ routine_id: r, plan_scope: "week", plan_date: "2027-03-08" });
    await task({ routine_id: r, plan_scope: "week", plan_date: "2027-03-01" });
    await task({ plan_scope: "week", plan_date: "2027-03-08" }); // a plain task of the week
    expect((await readDayPlan(db, TODAY, TODAY, 1)).habits.map((i) => i.id)).toEqual([habit]);
    expect((await readDayPlan(db, TODAY, TODAY, 0)).habits.map((i) => i.id)).toEqual([habit]);
    expect((await readDayPlan(db, "2027-03-11", TODAY, 1)).habits).toEqual([]);
    await m.update("items", habit, { status: "done", done_at: "2027-03-09T10:00:00Z" });
    expect((await readDayPlan(db, TODAY, TODAY, 1)).habits.map((i) => i.id)).toEqual([habit]); // ticked, for the whole week
    await m.update("items", habit, { status: "dropped", done_at: null });
    expect((await readDayPlan(db, TODAY, TODAY, 1)).habits).toEqual([]); // not this week
    await m.update("items", habit, { status: "todo" });
    await m.remove("items", habit);
    expect((await readDayPlan(db, TODAY, TODAY, 1)).habits).toEqual([]);
  });
});
