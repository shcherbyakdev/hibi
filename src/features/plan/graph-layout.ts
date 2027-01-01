import type { Routine } from "@/lib/sync/db";
import { isCheckpoint, type Block, type PlanPhase } from "./model";
import type { Box } from "./viewport";

export type GraphNode = Box & { id: string } & (
    | { kind: "phase" | "bar"; entry: PlanPhase }
    | { kind: "habit"; routine: Routine }
    | { kind: "fork"; checkpoint: Block }
  );
/** `d` is an SVG path. */
export type GraphEdge = { id: string; d: string; dashed: boolean };

const CARD = { w: 236, h: 148 };
/** From one card to the next: right and up. */
const STEP = { x: 262, up: 112 };
const BAR_H = 112;
const HABIT_H = 40;
const BELOW = 56; // under the first card
const GAP = 12;
const FORK = { w: 250, h: 56, diamond: 28 };

/** Phases climb left to right in date order. Parallel ones are bars below,
    under the cards they overlap in time, then the weekly habits. */
export function layoutGraph(phases: PlanPhase[], habits: Routine[]): { nodes: GraphNode[]; edges: GraphEdge[]; bounds: Box } {
  const chain = phases.filter((p) => p.phase.kind !== "parallel");
  const cards = chain.map((entry, i): GraphNode => ({ id: entry.phase.id, kind: "phase", entry, x: i * STEP.x, y: 0 - i * STEP.up, ...CARD }));

  // Only optional phases: nothing leads to them, they are just there.
  const linked = chain.some((p) => p.phase.kind === "main") ? cards.slice(1) : [];
  const edges = linked.map((b, i): GraphEdge => {
    // Up from the middle of a card, then right into the side of the next.
    const a = cards[i];
    const x = a.x + a.w / 2;
    const y = b.y + b.h / 2;
    return { id: `${a.id}-${b.id}`, d: `M${x} ${a.y}V${y + 10}Q${x} ${y} ${x + 10} ${y}H${b.x - 6}`, dashed: chain[i + 1].phase.kind === "optional" };
  });

  // Where the optional part begins, the checkpoint before it decides.
  const first = chain.findIndex((p) => p.phase.kind === "optional");
  const checkpoint = first > 0 ? chain[first - 1].blocks.filter(isCheckpoint).at(-1) : undefined;
  const forks = checkpoint ? [forkNode(checkpoint, cards[first - 1], cards[first])] : [];

  let y = cards.length ? CARD.h + BELOW : 0;
  const below = <T extends GraphNode>(node: T) => {
    y += node.h + GAP;
    return node;
  };
  const bars = phases
    .filter((p) => p.phase.kind === "parallel")
    .map((entry) => below({ id: entry.phase.id, kind: "bar", entry, y, h: BAR_H, ...span(entry, chain) }));
  const width = Math.max(cards.length - 1, 1) * STEP.x + CARD.w; // room for a name and its weeks
  const rows = habits.map((routine) => below({ id: routine.id, kind: "habit", routine, x: 0, y, w: width, h: HABIT_H }));

  // In date order, so Tab walks the plan.
  const nodes = [...cards.flatMap((card, i) => (i === first - 1 ? [card, ...forks] : [card])), ...bars, ...rows];
  return { nodes, edges, bounds: bounds(nodes) };
}

/** Its diamond sits where the arrow turns; the words go to the left of it. */
function forkNode(checkpoint: Block, from: Box, to: Box): GraphNode {
  return { id: `fork-${checkpoint.id}`, kind: "fork", checkpoint, w: FORK.w, h: FORK.h, x: from.x + from.w / 2 + FORK.diamond / 2 - FORK.w, y: to.y + to.h / 2 - FORK.h / 2 };
}

/** From the first to the last card a parallel phase overlaps in time; else
    under the last one that starts before it. */
function span({ start, end }: PlanPhase, chain: PlanPhase[]): { x: number; w: number } {
  const hit = start === null || end === null ? [] : chain.flatMap((p, i) => (p.start !== null && p.start <= end && p.end! >= start ? [i] : []));
  const from = hit[0] ?? Math.max(0, start === null ? 0 : chain.findLastIndex((p) => p.start !== null && p.start <= start));
  return { x: from * STEP.x, w: ((hit.at(-1) ?? from) - from) * STEP.x + CARD.w };
}

function bounds(boxes: Box[]): Box {
  if (!boxes.length) return { x: 0, y: 0, w: 0, h: 0 };
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}
