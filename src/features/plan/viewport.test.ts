import { describe, expect, it } from "vitest";
import { band, center, fit, GLIDE_MS, reveal, settle, thrown, zoomAt, type View } from "./viewport";

const bounds = { x: 0, y: -560, w: 1546, h: 964 };
const onScreen = (v: View, x: number, y: number) => [v.x + x * v.k, v.y + y * v.k];

describe("the canvas view", () => {
  it("fits everything, never above its real size", () => {
    for (const [w, h] of [[900, 600], [340, 520], [3000, 2000]]) {
      const v = fit(bounds, w, h);
      const [x0, y0] = onScreen(v, bounds.x, bounds.y);
      const [x1, y1] = onScreen(v, bounds.x + bounds.w, bounds.y + bounds.h);
      expect(v.k).toBeLessThanOrEqual(1);
      if (v.k > 0.25) expect([x0 >= 24, y0 >= 24, x1 <= w - 24, y1 <= h - 24]).toEqual([true, true, true, true]);
      expect((x0 + x1) / 2).toBeCloseTo(w / 2);
    }
  });

  it("has an answer for a hidden canvas or an empty plan", () => {
    for (const v of [fit(bounds, 0, 0), fit({ x: 0, y: 0, w: 0, h: 0 }, 800, 600)]) expect([v.x, v.y, v.k].every(Number.isFinite)).toBe(true);
  });

  it("zooms around the pointer and stops at the limits", () => {
    const v = { x: 40, y: -30, k: 0.8 };
    const z = zoomAt(v, 300, 200, 1.25);
    expect(z.k).toBeCloseTo(1);
    expect((300 - z.x) / z.k).toBeCloseTo((300 - v.x) / v.k);
    expect((200 - z.y) / z.k).toBeCloseTo((200 - v.y) / v.k);
    expect(zoomAt(v, 0, 0, 100).k).toBe(2);
    expect(zoomAt(v, 0, 0, 0.001).k).toBe(0.25);
    expect(zoomAt({ ...v, k: 2 }, 300, 200, 2)).toEqual({ ...v, k: 2 });
  });

  it("brings a box into view, and leaves a visible one alone", () => {
    const v = { x: 0, y: 0, k: 1 };
    expect(reveal(v, { x: 100, y: 100, w: 236, h: 148 }, 800, 600)).toBe(v);
    expect(reveal(v, { x: 700, y: -200, w: 236, h: 148 }, 800, 600)).toEqual({ x: 800 - 24 - 936, y: 224, k: 1 });
    expect(reveal(v, { x: 0, y: 100, w: 1500, h: 100 }, 800, 600)).toEqual({ x: 24, y: 0, k: 1 }); // wider than the canvas: its start
  });

  it("centres on a box at a readable size", () => {
    expect(center({ x: 100, y: 100, w: 200, h: 100 }, 0.5, 400, 300)).toEqual({ x: 100, y: 75, k: 0.5 });
  });

  it("can't lose the plan: it stops at the edges, and moves freely only inside the canvas", () => {
    const box = { x: 0, y: 0, w: 1000, h: 200 };
    expect(settle({ x: 500, y: 50, k: 1 }, box, 400, 600)).toEqual({ x: 24, y: 50, k: 1 }); // wide: past its left edge
    expect(settle({ x: -5000, y: 50, k: 1 }, box, 400, 600)).toEqual({ x: 400 - 24 - 1000, y: 50, k: 1 });
    expect(settle({ x: 0, y: -900, k: 1 }, box, 400, 600).y).toBe(24); // fits in height: stays inside
    expect(settle({ x: 0, y: 900, k: 1 }, box, 400, 600).y).toBe(600 - 24 - 200);
  });

  it("gives a little past an edge, less the further it is pulled, and comes back the same way", () => {
    const box = { x: 0, y: 0, w: 1000, h: 200 };
    const at = (x: number) => band({ x, y: 50, k: 1 }, box, 400, 600).x - 24;
    expect(band({ x: -100, y: 50, k: 1 }, box, 400, 600)).toEqual({ x: -100, y: 50, k: 1 }); // inside: under the finger
    expect(at(24)).toBe(0);
    expect(at(124)).toBeGreaterThan(10);
    expect(at(124)).toBeLessThan(25);
    expect(at(224) - at(124)).toBeLessThan(at(124));
    expect(at(1e6)).toBeLessThan(400);
  });

  it("throws on at the speed it was let go", () => {
    const v = { x: 0, y: 0, k: 1 };
    const to = thrown(v, 2, -1);
    // cubic-bezier(0.23, 1, …) starts at 1 / 0.23 of its average speed.
    expect((to.x - v.x) / GLIDE_MS / 0.23).toBeCloseTo(2);
    expect((to.y - v.y) / GLIDE_MS / 0.23).toBeCloseTo(-1);
    expect(thrown(v, 0, 0)).toEqual(v);
  });
});
