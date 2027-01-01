import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { ITEM_PLAN_DEFAULTS, LocalDb, ROUTINE_PLAN_DEFAULTS, type Routine } from "@/lib/sync/db";
import { createMutations, type Mutations } from "@/lib/sync/mutate";
import { ensureCopies, setCadence } from "./generate";
import { EVERY_DAY, GENERATED_STAMP, habitWeek, WEEKLY_DAYS } from "./model";

const USER = "00000000-0000-4000-8000-000000000001";
const MON = 1;
const SUN = 0;
const WED = "2027-01-06";

let db: LocalDb;
let m: Mutations;
beforeEach(() => {
  db = new LocalDb(`routines-${crypto.randomUUID()}`);
  m = createMutations(db, USER, () => {});
});

const weekly = (over: Partial<Routine> = {}) =>
  m.insert("routines", { ...ROUTINE_PLAN_DEFAULTS, title: "Long run", priority: 2, goal_id: null, days: WEEKLY_DAYS, cadence: "week", ...over });
const daily = (over: Partial<Routine> = {}) => m.insert("routines", { ...ROUTINE_PLAN_DEFAULTS, title: "Stretch", priority: 0, goal_id: null, days: EVERY_DAY, ...over });
/** A copy that is already there, planned for a week or a day. */
const copy = (routine_id: string, plan_scope: "day" | "week", plan_date: string) =>
  m.insert("items", { ...ITEM_PLAN_DEFAULTS, title: "Long run", notes: "", status: "todo", priority: 0, plan_scope, plan_date, goal_id: null, routine_id, sort_key: "a0", done_at: null });

describe("switching a routine from weekly to daily", () => {
  const items = async () => (await db.items.toArray()).map((i) => [i.plan_scope, i.plan_date, i.status]);
  const switched = async (r: string) => {
    await setCadence(db, m, (await db.routines.get(r))!, "day", WED, MON);
    await ensureCopies(db, m, WED, MON);
  };

  it("turns this week's open copy into today's", async () => {
    const r = await weekly();
    await ensureCopies(db, m, WED, MON);
    await switched(r);
    expect(await db.routines.get(r)).toMatchObject({ cadence: "day", days: EVERY_DAY });
    expect(await items()).toEqual([["day", WED, "todo"]]);
  });

  it("leaves a ticked one, and last week's, where they are", async () => {
    const r = await weekly();
    await copy(r, "week", "2026-12-28");
    await m.update("items", await copy(r, "week", "2027-01-04"), { status: "done", done_at: "2027-01-05T10:00:00Z" });
    await switched(r);
    expect((await items()).sort()).toEqual([["day", WED, "todo"], ["week", "2026-12-28", "todo"], ["week", "2027-01-04", "done"]]);
  });

  it("keeps today's copy when it goes back to weekly", async () => {
    const r = await daily();
    await ensureCopies(db, m, WED, MON);
    await setCadence(db, m, (await db.routines.get(r))!, "week", WED, MON);
    expect(await ensureCopies(db, m, WED, MON)).toBe(0);
    expect(await items()).toEqual([["day", WED, "todo"]]);
  });
});

describe("daily copies", () => {
  it("makes one a day, none before the first date", async () => {
    await daily();
    await daily({ starts_on: "2027-01-07" });
    expect(await ensureCopies(db, m, WED, MON)).toBe(1);
    expect(await ensureCopies(db, m, WED, MON)).toBe(0);
    expect(await ensureCopies(db, m, "2027-01-07", MON)).toBe(2);
  });
});

describe("weekly copies", () => {
  it("makes one a week, planned for the week", async () => {
    const r = await weekly();
    expect(await ensureCopies(db, m, WED, MON)).toBe(1);
    const [made] = await db.items.toArray();
    expect(made).toMatchObject({ title: "Long run", priority: 2, plan_scope: "week", plan_date: "2027-01-04", routine_id: r, status: "todo", updated_at: GENERATED_STAMP });
    expect(await ensureCopies(db, m, WED, MON)).toBe(0);
    expect(await ensureCopies(db, m, "2027-01-10", MON)).toBe(0); // Sunday, still that week
    expect(await ensureCopies(db, m, "2027-01-11", MON)).toBe(1); // the next Monday
    expect((await db.items.toArray()).filter((i) => i.plan_scope === "day")).toEqual([]);
  });

  it("gives two devices the same row", async () => {
    const r = await weekly();
    const other = new LocalDb(`routines-${crypto.randomUUID()}`);
    await other.routines.put((await db.routines.get(r))!);
    await ensureCopies(db, m, WED, MON);
    await ensureCopies(other, createMutations(other, USER, () => {}), "2027-01-08", MON);
    expect((await other.items.toArray()).map((i) => i.id)).toEqual((await db.items.toArray()).map((i) => i.id));
  });

  it("doesn't bring back a deleted copy, or make another after a tick", async () => {
    await weekly();
    await ensureCopies(db, m, WED, MON);
    const [made] = await db.items.toArray();
    await m.update("items", made.id, { status: "done", done_at: new Date().toISOString() });
    expect(await ensureCopies(db, m, "2027-01-07", MON)).toBe(0);
    await m.remove("items", made.id);
    expect(await ensureCopies(db, m, "2027-01-08", MON)).toBe(0);
  });

  it("survives a change of the week's first day", async () => {
    await copy(await weekly(), "week", "2027-01-04");
    expect(await ensureCopies(db, m, WED, SUN)).toBe(0); // Monday → Sunday weeks
    await db.items.clear();
    await db.routines.clear();
    await copy(await weekly(), "week", "2027-01-03");
    expect(await ensureCopies(db, m, WED, MON)).toBe(0); // Sunday → Monday weeks
  });

  it("counts a copy dragged onto a day of this week", async () => {
    await copy(await weekly(), "day", "2027-01-08");
    expect(await ensureCopies(db, m, WED, MON)).toBe(0);
  });

  it("still makes this week's copy when last week's was dragged onto last Sunday", async () => {
    await copy(await weekly(), "day", "2027-01-03");
    expect(await ensureCopies(db, m, WED, MON)).toBe(1);
  });

  it("waits for the first date", async () => {
    await weekly({ starts_on: "2027-01-07" });
    expect(await ensureCopies(db, m, WED, MON)).toBe(0);
    expect(await ensureCopies(db, m, "2027-01-07", MON)).toBe(1);
  });

  it("knows the week a copy belongs to", () => {
    expect(habitWeek({ plan_scope: "week", plan_date: "2027-01-04" }, MON)).toBe("2027-01-04");
    expect(habitWeek({ plan_scope: "week", plan_date: "2027-01-03" }, MON)).toBe("2027-01-04"); // made under Sunday weeks
    expect(habitWeek({ plan_scope: "week", plan_date: "2027-01-04" }, SUN)).toBe("2027-01-03");
    expect(habitWeek({ plan_scope: "day", plan_date: "2027-01-03" }, MON)).toBe("2026-12-28");
  });
});
