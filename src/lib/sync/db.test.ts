import "fake-indexeddb/auto";
import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import { foldBoardItem, ITEM_PLAN_DEFAULTS, LocalDb, ROUTINE_PLAN_DEFAULTS } from "./db";

// Must agree with migration 0011's UPDATE (the server-side fold).
describe("foldBoardItem (Dexie v6 upgrade)", () => {
  const base = { board_id: "b", goal_id: null, status: "todo", done_at: null, updated_at: "2026-11-01T10:00:00Z" };
  it("joins the board's goal unless the task has its own", () => {
    expect(foldBoardItem(base, undefined)).toEqual({ goal_id: "b" });
    expect(foldBoardItem({ ...base, goal_id: "own" }, undefined)).toEqual({ goal_id: "own" });
  });
  it("maps Done and Doing columns to a status, stamping done_at", () => {
    expect(foldBoardItem(base, "done")).toEqual({ goal_id: "b", status: "done", done_at: base.updated_at });
    expect(foldBoardItem({ ...base, done_at: "2026-11-02T00:00:00Z" }, "done")).toMatchObject({ done_at: "2026-11-02T00:00:00Z" });
    expect(foldBoardItem(base, "doing")).toEqual({ goal_id: "b", status: "doing" });
    expect(foldBoardItem({ ...base, status: "done" }, "doing")).toEqual({ goal_id: "b" });
  });
  it("leaves dropped tasks dropped", () => {
    expect(foldBoardItem({ ...base, status: "dropped" }, "done")).toEqual({ goal_id: "b" });
  });
});

describe("plan fields (Dexie v7 upgrade)", () => {
  it("fills them in rows saved by an older version, keeping what is there", async () => {
    const name = `upgrade-${crypto.randomUUID()}`;
    const old = new Dexie(name);
    old.version(6).stores({
      items: "id, [plan_scope+plan_date], status, goal_id, routine_id",
      time_entries: "id, item_id",
      goals: "id",
      routines: "id",
      outbox: "++seq",
      meta: "key",
    });
    await old.table("items").bulkAdd([{ id: "plain", title: "Old" }, { id: "has", title: "New", sources: "kept" }]);
    await old.table("routines").add({ id: "r", title: "Stretch", days: 127 });
    old.close();

    const db = new LocalDb(name);
    expect(await db.items.get("plain")).toEqual({ id: "plain", title: "Old", ...ITEM_PLAN_DEFAULTS });
    expect(await db.items.get("has")).toMatchObject({ sources: "kept", phase_id: null });
    expect(await db.routines.get("r")).toEqual({ id: "r", title: "Stretch", days: 127, ...ROUTINE_PLAN_DEFAULTS });
    expect(await db.phases.count()).toBe(0);
    db.close();
  });
});
