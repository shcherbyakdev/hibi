import { describe, expect, it } from "vitest";
import type { Phase } from "@/lib/sync/db";
import { buildPlan, type Block } from "./model";
import { at, fewTicks, monthTicks, monthsAround, planRange, weekStarts } from "./scale";

const phase = { id: "p", goal_id: "g", name: "P", result: "", kind: "main", created_at: "2026-01-01T00:00:00Z" } as Phase;
const plan = (...dates: Array<[string | null, string]>) =>
  buildPlan([phase], dates.map(([starts_on, ends_on], i) => ({ id: String(i), phase_id: "p", starts_on, ends_on, status: "todo" }) as Block));

describe("the timeline's scale", () => {
  it("covers whole months", () => {
    expect(planRange(plan(["2026-12-07", "2026-12-20"], ["2027-01-04", "2027-02-10"]))).toEqual({ start: "2026-12-01", end: "2027-02-28", days: 90 });
    expect(planRange(plan([null, "2027-02-28"]))).toEqual({ start: "2027-02-01", end: "2027-02-28", days: 28 });
    expect(planRange(plan())).toBeNull();
  });

  it("counts blocks without a phase too", () => {
    const orphan = { id: "x", phase_id: "gone", starts_on: "2027-03-01", ends_on: "2027-03-02", status: "todo" } as Block;
    expect(planRange(buildPlan([phase], [orphan]))).toMatchObject({ start: "2027-03-01", end: "2027-03-31" });
  });

  it("places a date between the ends", () => {
    const r = planRange(plan(["2026-12-07", "2027-02-10"]))!;
    expect(at(r, r.start)).toBe(0);
    expect(at(r, "2027-01-15")).toBe(0.5);
    expect(at(r, "2027-03-01")).toBe(1); // the end of the last day
  });

  it("is right across a clock change", () => {
    const tz = process.env.TZ;
    process.env.TZ = "Europe/London"; // forward on 2027-03-28
    const r = planRange(plan(["2027-03-01", "2027-04-30"]))!;
    expect([r.days, at(r, "2027-04-01") * r.days]).toEqual([61, 31]);
    process.env.TZ = tz;
  });

  it("names months, with the year on the first and on January", () => {
    const ticks = monthTicks(planRange(plan(["2026-11-20", "2027-02-10"]))!);
    expect(ticks.map((t) => t.date)).toEqual(["2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01"]);
    expect(ticks.map((t) => /\d{4}/.exec(t.label)?.[0] ?? null)).toEqual(["2026", null, "2027", null]);
  });

  it("lists week starts inside the range", () => {
    const r = planRange(plan(["2027-02-03", "2027-02-10"]))!;
    expect(weekStarts(r, 1)).toEqual(["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"]);
    expect(weekStarts(r, 0)).toEqual(["2027-02-07", "2027-02-14", "2027-02-21", "2027-02-28"]);
  });

  it("names few enough months for a narrow track, with January as its year", () => {
    const ticks = (start: string, end: string) => fewTicks(monthsAround(start, end)).map((t) => [t.date.slice(0, 7), /^\d{4}$/.test(t.label)]);
    expect(ticks("2026-11-20", "2027-02-10")).toEqual([["2026-11", false], ["2026-12", false], ["2027-01", true], ["2027-02", false]]);
    expect(ticks("2027-01-04", "2027-01-10")).toEqual([["2027-01", false]]);
    expect(ticks("2027-02-04", "2028-02-10")).toEqual([["2027-04", false], ["2027-07", false], ["2027-10", false], ["2028-01", true]]);
    const decade = ticks("2027-02-04", "2037-01-01");
    expect(decade.every(([, year]) => year)).toBe(true);
    expect(decade.at(-1)).toEqual(["2036-01", true]); // no room for 2037 at the edge
  });
});
