import { describe, expect, it } from "vitest";
import { ITEM_PLAN_DEFAULTS, type Phase } from "@/lib/sync/db";
import { label } from "@/features/planner/periods";
import {
  blockState,
  buildPlan,
  comingUp,
  datesError,
  defaultWeeks,
  isBlock,
  isCheckpoint,
  nextBlockDates,
  onDay,
  phaseState,
  progress,
  pushPreview,
  pushed,
  stack,
  summary,
  whenLabel,
  type Block,
} from "./model";

const TODAY = "2027-03-10";
const sync = { user_id: "u", created_at: "2027-01-01T00:00:00.000Z", updated_at: "2027-01-01T00:00:00.000Z", synced_at: "2027-01-01T00:00:00.000Z", deleted_at: null };
const ph = (id: string, kind: Phase["kind"] = "main", over: Partial<Phase> = {}): Phase => ({ ...sync, id, goal_id: "g", name: id, result: "", kind, ...over });
const bl = (id: string, phase_id: string, starts_on: string | null, ends_on: string, over: Partial<Block> = {}): Block => ({
  ...sync, ...ITEM_PLAN_DEFAULTS, id, phase_id, starts_on, ends_on, title: id, notes: "", status: "todo", priority: 0,
  plan_scope: null, plan_date: null, goal_id: "g", routine_id: null, sort_key: "a0", done_at: null, ...over,
});
const done = (at: string): Partial<Block> => ({ status: "done", done_at: new Date(`${at}T12:00:00`).toISOString() });
const ids = (blocks: Block[]) => blocks.map((b) => b.id);

describe("block states", () => {
  it("tells a block and a checkpoint from a task", () => {
    expect(isBlock(bl("a", "p", null, TODAY))).toBe(true);
    expect(isBlock({ ...bl("a", "p", null, TODAY), phase_id: null, ends_on: null })).toBe(false);
    expect(isCheckpoint(bl("a", "p", null, TODAY))).toBe(true);
    expect(isCheckpoint(bl("a", "p", TODAY, TODAY))).toBe(false);
  });

  it("reads the state from the dates, unless it's done or skipped", () => {
    const state = (s: string | null, e: string, over: Partial<Block> = {}) => blockState(bl("a", "p", s, e, over), TODAY);
    expect(state("2027-03-01", "2027-03-14")).toBe("running");
    expect(state("2027-03-10", "2027-03-10")).toBe("running");
    expect(state("2027-03-01", "2027-03-09")).toBe("late");
    expect(state("2027-03-11", "2027-03-14")).toBe("upcoming");
    expect(state(null, "2027-03-10")).toBe("running");
    expect(state(null, "2027-03-09")).toBe("late");
    expect(state(null, "2027-03-11")).toBe("upcoming");
    expect(state("2027-03-01", "2027-03-09", done("2027-03-08"))).toBe("done");
    expect(state("2027-03-01", "2027-03-09", { status: "dropped" })).toBe("skipped");
    expect(state("2027-03-01", "2027-03-14", { status: "doing" })).toBe("running");
  });
});

describe("buildPlan", () => {
  it("orders phases by their first date, undated ones last, and covers checkpoints", () => {
    const plan = buildPlan(
      [ph("2. later"), ph("b. undated"), ph("a. undated"), ph("first undated", "main", { created_at: "2026-12-31T00:00:00.000Z" }), ph("1. early")],
      [bl("x", "2. later", "2027-02-01", "2027-02-10"), bl("check", "1. early", null, "2027-01-20"), bl("y", "1. early", "2027-01-04", "2027-01-17")],
    );
    expect(plan.phases.map((p) => p.phase.id)).toEqual(["1. early", "2. later", "first undated", "a. undated", "b. undated"]);
    expect(plan.phases[0]).toMatchObject({ start: "2027-01-04", end: "2027-01-20" });
    expect(ids(plan.phases[0].blocks)).toEqual(["y", "check"]);
    expect(plan.phases[2]).toMatchObject({ start: null, end: null, blocks: [] });
  });

  it("orders blocks by start, then end", () => {
    const plan = buildPlan([ph("p")], [bl("c", "p", "2027-02-01", "2027-02-20"), bl("b", "p", "2027-02-01", "2027-02-10"), bl("a", "p", null, "2027-01-31")]);
    expect(ids(plan.phases[0].blocks)).toEqual(["a", "b", "c"]);
  });

  it("keeps blocks whose phase is gone", () => {
    expect(ids(buildPlan([ph("p")], [bl("a", "gone", null, TODAY)]).orphans)).toEqual(["a"]);
  });
});

describe("onDay", () => {
  const blocks = [
    bl("long", "p", "2027-02-08", "2027-06-13"),
    bl("running", "p", "2027-03-01", "2027-03-14"),
    bl("late", "p", "2027-02-20", "2027-03-07"),
    bl("upcoming", "p", "2027-03-15", "2027-03-28"),
    bl("skipped", "p", "2027-03-01", "2027-03-14", { status: "dropped" }),
    bl("done today", "p", "2027-03-01", "2027-03-12", done(TODAY)),
    bl("done yesterday", "p", "2027-03-01", "2027-03-12", done("2027-03-09")),
    bl("check", "p", null, TODAY),
  ];

  it("shows what runs or is late today, soonest end first, with what was ticked today", () => {
    expect(ids(onDay(blocks, TODAY, TODAY))).toEqual(["late", "check", "done today", "running", "long"]);
  });
  it("shows only what will run on a later day", () => {
    expect(ids(onDay(blocks, "2027-03-12", TODAY))).toEqual(["running", "long"]);
    expect(ids(onDay(blocks, "2027-03-20", TODAY))).toEqual(["upcoming", "long"]);
  });
  it("shows what ran on an earlier day, also what was finished since", () => {
    expect(ids(onDay(blocks, "2027-03-05", TODAY))).toEqual(["late", "done today", "done yesterday", "running", "long"]);
  });
});

describe("comingUp", () => {
  it("lists the next open blocks by start", () => {
    const plan = buildPlan([ph("p")], [bl("d", "p", "2027-05-01", "2027-05-02"), bl("b", "p", "2027-03-15", "2027-03-28"), bl("c", "p", null, "2027-03-28"), bl("now", "p", "2027-03-01", "2027-03-14"), bl("s", "p", "2027-03-12", "2027-03-13", { status: "dropped" }), bl("e", "p", "2027-06-01", "2027-06-02")]);
    expect(ids(comingUp(plan, TODAY))).toEqual(["b", "c", "d"]);
    expect(ids(comingUp(plan, TODAY, 1))).toEqual(["b"]);
  });
});

describe("whenLabel", () => {
  const on = label.monthDay;
  it("counts weeks for long blocks and names the end", () => {
    expect(whenLabel(bl("a", "p", "2027-02-08", "2027-06-13"), TODAY)).toBe(`week 5 of 18, until ${on("2027-06-13")}`);
    expect(whenLabel(bl("a", "p", "2027-03-08", "2027-03-14"), TODAY)).toBe(`until ${on("2027-03-14")}`);
  });
  it("says when it ended, starts or is due", () => {
    expect(whenLabel(bl("a", "p", "2027-02-20", "2027-03-07"), TODAY)).toBe(`ended ${on("2027-03-07")}`);
    expect(whenLabel(bl("a", "p", "2027-03-15", "2027-03-28"), TODAY)).toBe(`from ${on("2027-03-15")}`);
    expect(whenLabel(bl("a", "p", null, "2027-03-28"), TODAY)).toBe(`on ${on("2027-03-28")}`);
    expect(whenLabel(bl("a", "p", null, TODAY), TODAY)).toBe("today");
    expect(whenLabel(bl("a", "p", null, "2027-03-07"), TODAY)).toBe(`was due ${on("2027-03-07")}`);
  });
});

describe("progress and summary", () => {
  const many = (n: number, phase: string, over: (i: number) => Partial<Block> = () => ({})) => Array.from({ length: n }, (_, i) => bl(`${phase}${i}`, phase, "2027-01-04", "2027-05-30", over(i)));
  const plan = buildPlan(
    [ph("m"), ph("par", "parallel"), ph("o", "optional")],
    [
      ...many(20, "m", (i) => (i < 9 ? done("2027-02-01") : {})),
      ...many(5, "par", (i) => (i < 1 ? done("2027-02-01") : {})),
      ...many(9, "o", () => done("2027-02-01")),
      bl("skip", "m", "2027-01-04", "2027-01-10", { status: "dropped" }),
      bl("mid check", "m", null, "2027-02-21", done("2027-02-21")),
      bl("Final review", "m", null, "2027-06-13"),
      bl("extra", "o", null, "2027-09-05"),
    ],
  );

  it("leaves checkpoints, skipped blocks and optional phases out", () => {
    expect(progress(plan)).toEqual({ done: 10, total: 25 });
  });
  it("counts optional phases when there is nothing else", () => {
    expect(progress(buildPlan([ph("o", "optional")], many(3, "o", (i) => (i ? {} : done("2027-02-01")))))).toEqual({ done: 1, total: 3 });
  });
  it("sums up the plan in one line", () => {
    expect(summary(plan, TODAY)).toBe("10 of 25 blocks done. 14 weeks to Final review");
    expect(summary(plan, "2027-06-06")).toBe("10 of 25 blocks done. 1 week to Final review");
    expect(summary(plan, "2027-06-10")).toBe("10 of 25 blocks done. 3 days to Final review");
    expect(summary(plan, "2027-06-12")).toBe("10 of 25 blocks done. 1 day to Final review");
    expect(summary(plan, "2027-06-13")).toBe("10 of 25 blocks done. Final review is today");
    expect(summary(plan, "2027-06-14")).toBe("10 of 25 blocks done");
  });
  it("counts down to the start, and says when all is done", () => {
    const one = buildPlan([ph("m")], [bl("a", "m", "2027-03-15", "2027-03-28")]);
    expect(summary(one, TODAY)).toBe("Starts in 5 days");
    expect(summary(one, "2027-03-14")).toBe("Starts tomorrow");
    expect(summary(one, "2027-03-15")).toBe("0 of 1 block done");
    expect(summary(buildPlan([ph("m")], many(25, "m", () => done("2027-02-01"))), TODAY)).toBe("All 25 blocks done");
    expect(summary(buildPlan([ph("m")], many(1, "m", () => done("2027-02-01"))), TODAY)).toBe("All done");
  });
  it("counts down to the last checkpoint still open", () => {
    const two = (over: Partial<Block>) => summary(buildPlan([ph("m")], [bl("Mock", "m", null, "2027-03-24"), bl("Exam", "m", null, "2027-04-28", over)]), TODAY);
    expect(two({})).toBe("7 weeks to Exam");
    expect(two(done("2027-03-09"))).toBe("2 weeks to Mock");
    expect(two({ status: "dropped" })).toBe("2 weeks to Mock");
  });
  it("never says 0 of 0", () => {
    expect(summary(buildPlan([ph("m")], [bl("Exam", "m", null, "2027-03-31")]), TODAY)).toBe("3 weeks to Exam");
    expect(summary(buildPlan([ph("m")], [bl("Exam", "m", null, "2027-03-01")]), TODAY)).toBeNull();
    expect(summary(buildPlan([ph("m")], many(3, "m", () => ({ status: "dropped" }))), TODAY)).toBeNull();
    expect(summary(buildPlan([ph("m")], []), TODAY)).toBeNull();
    expect(summary(buildPlan([], []), TODAY)).toBeNull();
  });
});

describe("stack", () => {
  it("puts overlapping blocks on separate lines", () => {
    const blocks = [bl("a", "p", "2027-03-01", "2027-03-14"), bl("b", "p", "2027-03-10", "2027-03-20"), bl("c", "p", "2027-03-15", "2027-03-28")];
    expect(stack(blocks).map(ids)).toEqual([["a", "c"], ["b"]]);
    expect(stack([])).toEqual([]);
  });
});

describe("datesError", () => {
  it("names what's wrong", () => {
    const err = (starts_on: string | null, ends_on: string) => datesError({ starts_on, ends_on }, TODAY);
    expect(err("2027-03-01", "2027-03-14")).toBeNull();
    expect(err(null, "2027-03-14")).toBeNull();
    expect(err("2027-03-15", "2027-03-14")).toBe("Ends before it starts");
    expect(err(null, "2037-03-10")).toBeNull();
    expect(err(null, "2037-03-11")).toBe("Pick a date within 10 years");
    expect(err("2017-03-09", "2027-03-14")).toBe("Pick a date within 10 years");
    expect(err("0002-03-01", "2027-03-14")).toBe("Pick a date within 10 years");
    expect(err("2027-02-30", "2027-03-14")).toBe("No such date: 2027-02-30");
    expect(err(null, "2027-13-01")).toBe("No such date: 2027-13-01");
    expect(err(null, "")).toBe("Pick a date");
  });
});

describe("nextBlockDates", () => {
  const starts = (id: string, phases: Phase[], ...blocks: Block[]) => {
    const plan = buildPlan(phases, blocks);
    return nextBlockDates(plan, plan.phases.find((p) => p.phase.id === id)!, TODAY);
  };
  it("starts the day after the phase's last end, or today, for a week", () => {
    expect(starts("p", [ph("p")])).toEqual({ starts_on: "2027-03-10", ends_on: "2027-03-16" });
    expect(starts("p", [ph("p")], bl("a", "p", "2027-03-01", "2027-03-14"))).toEqual({ starts_on: "2027-03-15", ends_on: "2027-03-21" });
    expect(starts("p", [ph("p")], bl("a", "p", "2027-01-01", "2027-01-14"))).toEqual({ starts_on: "2027-03-10", ends_on: "2027-03-16" });
  });

  it("starts an empty phase after everything but the parallel ones", () => {
    const blocks = [bl("a", "p", "2027-04-01", "2027-04-14"), bl("b", "side", "2027-04-01", "2027-06-30")];
    const phases = [ph("p"), { ...ph("side"), kind: "parallel" as const }, ph("next"), { ...ph("beside"), kind: "parallel" as const }];
    expect(starts("next", phases, ...blocks).starts_on).toBe("2027-04-15");
    expect(starts("beside", phases, ...blocks).starts_on).toBe("2027-04-01"); // with the plan
    expect(starts("next", phases, blocks[1]).starts_on).toBe("2027-04-01");
  });
});

describe("push later", () => {
  const plan = buildPlan(
    [ph("m"), ph("m2"), ph("o", "optional"), ph("par", "parallel")],
    [
      bl("d", "m", "2027-02-15", "2027-02-28", done("2027-02-27")),
      bl("s", "m", "2027-02-15", "2027-02-28", { status: "dropped" }),
      bl("a", "m", "2027-03-01", "2027-03-14"),
      bl("c", "m", null, "2027-03-14"),
      bl("b", "m2", "2027-03-15", "2027-03-28"),
      bl("o", "o", "2027-03-29", "2027-04-04"),
      bl("p", "par", "2027-03-01", "2027-06-30"),
    ],
  );

  it("gives the first started block more time and moves the rest", () => {
    const expected = [
      { id: "a", starts_on: "2027-03-01", ends_on: "2027-03-21" },
      { id: "c", starts_on: null, ends_on: "2027-03-21" },
      { id: "b", starts_on: "2027-03-22", ends_on: "2027-04-04" }, // moves whole, though it has started too
      { id: "o", starts_on: "2027-04-05", ends_on: "2027-04-11" },
    ];
    expect(pushed(plan, 1, "2027-03-20")).toEqual(expected);
    // Two offline devices push the same plan: the same dates, so it moves once.
    expect(pushed(plan, 1, "2027-03-20")).toEqual(expected);
  });
  it("moves everything whole when nothing has started", () => {
    expect(pushed(plan, 2, "2027-02-01")[0]).toEqual({ id: "a", starts_on: "2027-03-15", ends_on: "2027-03-28" });
  });
  it("moves a late checkpoint at the front whole", () => {
    const late = buildPlan([ph("m")], [bl("c", "m", null, "2027-03-01"), bl("b", "m", "2027-03-08", "2027-03-14")]);
    expect(pushed(late, 1, TODAY)).toEqual([
      { id: "c", starts_on: null, ends_on: "2027-03-08" },
      { id: "b", starts_on: "2027-03-15", ends_on: "2027-03-21" },
    ]);
  });
  it("does nothing when nothing is left", () => {
    const over = buildPlan([ph("m"), ph("par", "parallel")], [bl("d", "m", "2027-02-15", "2027-02-28", done("2027-02-27")), bl("p", "par", "2027-03-01", "2027-06-30")]);
    expect(pushed(over, 1, TODAY)).toEqual([]);
    expect(defaultWeeks(over, TODAY)).toBe(1);
  });
  it("offers enough weeks to bring the first end to today", () => {
    expect(defaultWeeks(plan, TODAY)).toBe(1);
    expect(defaultWeeks(plan, "2027-03-20")).toBe(1);
    expect(defaultWeeks(plan, "2027-03-21")).toBe(1);
    expect(defaultWeeks(plan, "2027-03-22")).toBe(2);
    expect(defaultWeeks(plan, "2027-03-30")).toBe(3);
    expect(defaultWeeks(plan, "2028-03-30")).toBe(12);
  });
});

describe("phaseState", () => {
  const state = (...blocks: Block[]) => phaseState(buildPlan([ph("p")], blocks).phases[0], "2027-03-10");
  it("says where a phase stands", () => {
    expect(state()).toBeNull();
    expect(state(bl("a", "p", "2027-03-01", "2027-03-14"))).toBe("now");
    expect(state(bl("a", "p", "2027-03-11", "2027-03-14"))).toBeNull();
    expect(state(bl("a", "p", "2027-03-01", "2027-03-09"))).toBe("late");
    expect(state(bl("a", "p", "2027-03-01", "2027-03-09"), bl("b", "p", "2027-03-20", "2027-03-25"))).toBe("now");
    expect(state(bl("a", "p", "2027-03-01", "2027-03-09", { status: "done", done_at: "2027-03-09T10:00:00Z" }))).toBe("done");
    expect(state(bl("a", "p", "2027-03-01", "2027-03-09", { status: "dropped" }))).toBe("skipped");
  });
});

describe("pushPreview", () => {
  it("counts what moves and finds the new end", () => {
    const plan = buildPlan(
      [ph("p"), ph("side", "parallel")],
      [bl("a", "p", "2027-03-01", "2027-03-07"), bl("b", "p", "2027-03-08", "2027-03-14"), bl("t", "p", null, "2027-03-14"), bl("old", "p", "2027-02-01", "2027-02-07", done("2027-02-07")), bl("r", "side", "2027-03-01", "2027-03-16")],
    );
    expect(pushPreview(plan, 1, TODAY)).toEqual({ blocks: 2, checkpoints: 1, end: "2027-03-21" });
    expect(pushPreview(buildPlan([ph("p")], [bl("old", "p", "2027-02-01", "2027-02-07", done("2027-02-07"))]), 1, TODAY)).toEqual({ blocks: 0, checkpoints: 0, end: "2027-02-07" });
    expect(pushPreview(buildPlan([ph("p"), ph("side", "parallel")], [bl("a", "p", "2027-03-01", "2027-03-07"), bl("r", "side", "2027-03-01", "2027-06-16")]), 1, TODAY).end).toBe("2027-06-16");
  });
});
