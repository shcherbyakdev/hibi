import { describe, expect, it } from "vitest";
import type { PhaseKind } from "@/db/enums";
import type { Phase, Routine } from "@/lib/sync/db";
import { layoutGraph, type GraphNode } from "./graph-layout";
import { buildPlan, type Block } from "./model";

type Spec = [id: string, kind: PhaseKind, ...blocks: Array<[string | null, string]>];
function phases(...specs: Spec[]) {
  const rows = specs.map(([id, kind], i) => ({ id, name: id, kind, result: "", goal_id: "g", created_at: `2026-01-01T00:00:0${i}Z` }) as Phase);
  const blocks = specs.flatMap(([phase_id, , ...dates]) => dates.map(([starts_on, ends_on], i) => ({ id: `${phase_id}-${i}`, phase_id, starts_on, ends_on, status: "todo" }) as Block));
  return buildPlan(rows, blocks).phases;
}
const habit = (id: string) => ({ id, title: id }) as Routine;
const byId = (nodes: GraphNode[]) => new Map(nodes.map((n) => [n.id, n]));
const overlap = (a: GraphNode, b: GraphNode) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const P1: Spec = ["p1", "main", ["2027-01-01", "2027-01-31"]];
const P2: Spec = ["p2", "main", ["2027-02-01", "2027-02-28"]];
const P3: Spec = ["p3", "main", ["2027-03-01", "2027-03-31"]];
const P4: Spec = ["p4", "main", ["2027-04-01", "2027-04-30"], [null, "2027-04-15"], [null, "2027-04-30"]];
const P5: Spec = ["p5", "optional", ["2027-05-01", "2027-05-31"]];
const P6: Spec = ["p6", "optional", ["2027-06-01", "2027-06-30"]];

describe("layoutGraph", () => {
  const all = layoutGraph(phases(P1, P2, P3, P4, P5, P6, ["side", "parallel", ["2027-02-10", "2027-03-10"]]), [habit("h1"), habit("h2")]);
  const at = byId(all.nodes);

  it("climbs from phase to phase, joined in order", () => {
    expect(["p1", "p2", "p3"].map((id) => [at.get(id)!.x, at.get(id)!.y, at.get(id)!.w, at.get(id)!.h])).toEqual([[0, 0, 236, 148], [262, -112, 236, 148], [524, -224, 236, 148]]);
    expect(all.edges.map((e) => [e.id, e.dashed])).toEqual([["p1-p2", false], ["p2-p3", false], ["p3-p4", false], ["p4-p5", true], ["p5-p6", true]]);
  });

  it("puts no box on another", () => {
    expect(all.nodes).toHaveLength(10);
    for (const a of all.nodes) for (const b of all.nodes) if (a !== b) expect(overlap(a, b), `${a.id} / ${b.id}`).toBe(false);
  });

  it("draws the last checkpoint before the optional part as a fork on the arrow", () => {
    const fork = all.nodes.find((n) => n.kind === "fork")!;
    expect(fork).toMatchObject({ checkpoint: { id: "p4-2" }, w: 250, h: 56 });
    // Its diamond (28px, at its right end) is centred over p4, where the arrow turns to p5.
    const [p4, p5] = [at.get("p4")!, at.get("p5")!];
    expect([fork.x + fork.w - 14, fork.y + fork.h / 2]).toEqual([p4.x + p4.w / 2, p5.y + p5.h / 2]);
  });

  it("lays parallel phases under the ones they overlap", () => {
    expect(at.get("side")).toMatchObject({ kind: "bar", x: 262, w: 262 + 236, y: 204, h: 112 });
    expect(at.get("h1")).toMatchObject({ kind: "habit", x: 0, w: 262 * 5 + 236, h: 40 });
    const after = byId(layoutGraph(phases(P1, P2, ["later", "parallel", ["2027-08-01", "2027-08-10"]], ["undated", "parallel"]), []).nodes);
    expect(after.get("later")).toMatchObject({ x: 262, w: 236 });
    expect(after.get("undated")).toMatchObject({ x: 0, w: 236 });
  });

  it("encloses everything in its bounds", () => {
    const { x, y, w, h } = all.bounds;
    for (const n of all.nodes) expect(n.x >= x && n.y >= y && n.x + n.w <= x + w && n.y + n.h <= y + h, n.id).toBe(true);
    expect(layoutGraph(phases(P1), []).bounds).toEqual({ x: 0, y: 0, w: 236, h: 148 });
  });

  it("copes with odd plans", () => {
    const only = layoutGraph(phases(["a", "parallel", ["2027-01-01", "2027-01-31"]], ["b", "parallel"]), [habit("h")]);
    expect(only.edges).toEqual([]);
    expect(only.bounds.y).toBe(0);
    const optional = layoutGraph(phases([P5[0], "optional", [null, "2027-05-05"]], P6), []);
    expect(optional.nodes.map((n) => n.kind)).toEqual(["phase", "phase"]);
    expect(optional.edges).toEqual([]); // nothing they are an option to
    const plain = layoutGraph(phases(P3, P5), []); // no checkpoint to fork at
    expect([plain.nodes.length, plain.edges.length, plain.edges[0].dashed]).toEqual([2, 1, true]);
    expect(byId(layoutGraph(phases(["new", "main"], P1), []).nodes).get("new")!.x).toBe(262); // undated last
    expect(layoutGraph([], [])).toEqual({ nodes: [], edges: [], bounds: { x: 0, y: 0, w: 0, h: 0 } });
  });
});
