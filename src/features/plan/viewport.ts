/* The graph's canvas: a world of boxes, moved and scaled by a View. */

export type Box = { x: number; y: number; w: number; h: number };
/** Screen = world × k + (x, y). */
export type View = { x: number; y: number; k: number };

const MARGIN = 24;
const MIN = 0.25;
const MAX = 2;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export const center = (b: Box, k: number, w: number, h: number): View => ({ k, x: w / 2 - (b.x + b.w / 2) * k, y: h / 2 - (b.y + b.h / 2) * k });

/** Everything, as large as fits, but not above its real size. */
export const fit = (b: Box, w: number, h: number): View => center(b, clamp(Math.min((w - 2 * MARGIN) / (b.w || 1), (h - 2 * MARGIN) / (b.h || 1)), MIN, 1), w, h);

/** Zoom with the point under the pointer standing still. */
export function zoomAt(v: View, px: number, py: number, factor: number): View {
  const k = clamp(v.k * factor, MIN, MAX);
  return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
}

/** Keeps the plan on the canvas: what is larger than it stops at its edges,
    what is smaller stays inside. */
export function settle(v: View, b: Box, w: number, h: number): View {
  const axis = (at: number, from: number, size: number, room: number) => {
    const [a, z] = [MARGIN - from * v.k, room - MARGIN - (from + size) * v.k];
    return clamp(at, Math.min(a, z), Math.max(a, z));
  };
  return { k: v.k, x: axis(v.x, b.x, b.w, w), y: axis(v.y, b.y, b.h, h) };
}

/** The smallest move that shows a box; its start, if it's larger than the canvas. */
export function reveal(v: View, b: Box, w: number, h: number): View {
  const axis = (at: number, from: number, size: number, room: number) => {
    const [a, z] = [at + from * v.k, at + (from + size) * v.k];
    if (a >= 0 && z <= room) return at;
    return a < MARGIN || z - a > room - 2 * MARGIN ? at + MARGIN - a : at + room - MARGIN - z;
  };
  const next = { k: v.k, x: axis(v.x, b.x, b.w, w), y: axis(v.y, b.y, b.h, h) };
  return next.x === v.x && next.y === v.y ? v : next;
}
