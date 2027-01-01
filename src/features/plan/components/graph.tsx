"use client";

import * as React from "react";
import { Minus, Plus } from "lucide-react";
import type { Routine } from "@/lib/sync/db";
import { cn } from "@/lib/utils";
import { usePrefs } from "@/lib/prefs";
import { useItemSheet } from "@/features/items/components/item-sheet";
import { label, startOfWeek, toISODate } from "@/features/planner/periods";
import { layoutGraph, type GraphEdge, type GraphNode } from "../graph-layout";
import { blockState, isCheckpoint, phaseState, plural, rangeLabel, type Block, type BlockState, type Plan, type PlanPhase } from "../model";
import { planRange, weekStarts } from "../scale";
import { useDayPlan, useHabitWeeks } from "../use-plan";
import { band, center, fit, GLIDE_MS, reveal, settle, thrown, zoomAt, type Box, type View } from "../viewport";

/** Below this zoom a card drops its result line and its text grows, against
    the zoom (--k), so it stays readable for as long as it fits the card. */
const FAR = 0.78;
const FAR_NAME = "group-data-far/world:text-[clamp(22px,calc(10.5px/var(--k)),28px)] group-data-far/world:leading-[1.12]";
const FAR_DATE = "group-data-far/world:text-[clamp(15px,calc(9px/var(--k)),19px)] group-data-far/world:tracking-[-0.06em]";
/** If all of it would be smaller than this, open on the current phase. */
const READABLE = 0.34;
const DRAG = 4; // px before a press becomes a drag
const STEP_MS = 200; // a zoom button, or back from past an edge

/** The plan as cards on a canvas: drag or scroll to move, pinch or
    ⌘/Ctrl+scroll to zoom (as in Figma and Miro). */
export function Graph({ plan, habits, today, tone, selected, onSelect }: { plan: Plan; habits: Routine[]; today: string; tone: string; selected: string | null; onSelect: (phaseId: string | null) => void }) {
  const { nodes, edges, bounds } = React.useMemo(() => layoutGraph(plan.phases, habits), [plan, habits]);
  const current = nodes.find((n) => "entry" in n && ["now", "late"].includes(phaseState(n.entry, today) ?? "")) ?? nodes[0];
  const { ref, shown, handlers, zoom, refit, show } = useCanvas(bounds, current);
  const view = shown?.view;
  const far = !!view && view.k < FAR;
  const glide = (...properties: string[]) => (shown?.ms ? properties.map((p) => `${p} ${shown.ms}ms var(--ease-strong)`).join() : "none");

  const world = React.useMemo(
    () => <World nodes={nodes} edges={edges} plan={plan} habits={habits} today={today} tone={tone} far={far} selected={selected} onSelect={onSelect} />,
    [nodes, edges, plan, habits, today, tone, far, selected, onSelect],
  );
  const dots = view ? 22 * view.k * (view.k < 0.6 ? 2 : 1) : 22;
  const button = "hover:bg-muted active:bg-muted focus-visible:ring-ring/40 flex h-8 min-w-8 touch-manipulation items-center justify-center px-2 text-[13px] outline-none focus-visible:ring-2 pointer-coarse:h-11 pointer-coarse:min-w-11";

  return (
    <div
      ref={ref}
      role="group"
      aria-label="Plan graph"
      {...handlers}
      onFocus={(e) => {
        // Tab brings a card into view. Not a click: the card would move from under it.
        const node = nodes.find((n) => n.id === (e.target as HTMLElement).dataset.node);
        if (node && e.target.matches(":focus-visible")) show(node);
      }}
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest("button")) onSelect(null);
      }}
      className="relative min-h-0 flex-1 cursor-grab overflow-clip rounded-lg border select-none [-webkit-tap-highlight-color:transparent] active:cursor-grabbing motion-reduce:transition-none! motion-reduce:*:transition-none!"
      style={{
        backgroundImage: "radial-gradient(color-mix(in srgb, var(--foreground) 14%, transparent) 1px, transparent 1px)",
        backgroundSize: `${dots}px ${dots}px`,
        backgroundPosition: view ? `${view.x}px ${view.y}px` : undefined,
        transition: glide("background-position", "background-size"),
      }}
    >
      {/* Top left: the phases climb away from that corner. Before the cards, for Tab. */}
      <div className="bg-card absolute top-3 left-3 z-1 flex cursor-default divide-x overflow-clip rounded-md border" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" aria-label="Zoom out" onClick={(e) => zoom(1 / 1.25, e)} className={button}>
          <Minus className="size-3.5" />
        </button>
        <button type="button" aria-label="Zoom in" onClick={(e) => zoom(1.25, e)} className={button}>
          <Plus className="size-3.5" />
        </button>
        <button type="button" onClick={refit} className={button}>
          Fit
        </button>
      </div>
      {view ? (
        <div data-world className="absolute top-0 left-0 origin-top-left" style={{ transition: glide("transform"), transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, "--k": view.k } as React.CSSProperties}>
          {world}
        </div>
      ) : null}
    </div>
  );
}

/** Pan and zoom. Until the person moves it, the view follows the size of the
    canvas and of the plan. */
function useCanvas(bounds: Box, current: Box | undefined) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [shown, setShown] = React.useState<{ view: View; ms: number } | null>(null);
  const latest = React.useRef(shown);
  const touched = React.useRef(false);
  const pointers = React.useRef(new Map<number, { x: number; y: number }>());
  /** Since the first pointer went down: where the fingers have it (the view
      shown stretches less past an edge), and the speed of the last move. */
  const drag = React.useRef<{ view: View; moved: boolean; vx: number; vy: number; t: number } | null>(null);

  const size = () => [ref.current!.clientWidth, ref.current!.clientHeight] as const;
  const at = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  /** The only way the view changes. `ms`: glide there instead of jumping. */
  const place = (view: View, ms = 0) => {
    latest.current = { view, ms };
    setShown(latest.current);
    // If the whole plan fits in height, an up or down swipe scrolls the page.
    ref.current!.style.touchAction = bounds.h * view.k > size()[1] ? "none" : "pan-y";
  };
  /** Where the canvas is on screen, also halfway through a glide. */
  const now = (): View | null => {
    const world = ref.current!.querySelector("[data-world]");
    if (!latest.current?.ms || !world) return latest.current?.view ?? null;
    const m = new DOMMatrix(getComputedStyle(world).transform);
    return { x: m.e, y: m.f, k: m.a };
  };
  const move = (step: (v: View) => View, ms = 0) => {
    const v = now();
    if (!v) return;
    touched.current = true;
    place(settle(step(v), bounds, ...size()), ms);
  };

  const open = React.useEffectEvent(() => {
    if (touched.current) return move((v) => v);
    const all = fit(bounds, ...size());
    place(all.k < READABLE && current ? settle(center(current, 0.7, ...size()), bounds, ...size()) : all);
  });
  React.useLayoutEffect(() => {
    const observer = new ResizeObserver(() => open());
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [bounds.x, bounds.y, bounds.w, bounds.h]);

  const onWheel = React.useEffectEvent((e: WheelEvent) => {
    const v = now();
    if (!v) return;
    const unit = e.deltaMode === 1 ? 16 : 1; // lines in Firefox
    const [dx, dy] = [e.deltaX * unit, e.deltaY * unit];
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const p = at(e);
      // A mouse wheel reports 100 and more a notch, a trackpad pinch a few.
      return move((v) => zoomAt(v, p.x, p.y, Math.exp(-Math.min(30, Math.max(-30, dy)) * 0.01)));
    }
    // Scroll only what doesn't fit, and hand the page its scroll back at the
    // edge. Sideways never: the browser would take it for "back".
    const [w, h] = size();
    const room = { x: bounds.w * v.k > w, y: bounds.h * v.k > h };
    const step = (v: View) => ({ ...v, x: room.x ? v.x - dx : v.x, y: room.y ? v.y - dy : v.y });
    const next = settle(step(v), bounds, w, h);
    if (next.x !== v.x || next.y !== v.y) {
      e.preventDefault();
      move(step);
    } else if (Math.abs(dx) > Math.abs(dy)) e.preventDefault();
  });
  React.useEffect(() => {
    const el = ref.current!;
    const listener = (e: WheelEvent) => onWheel(e);
    el.addEventListener("wheel", listener, { passive: false }); // React's are passive
    return () => el.removeEventListener("wheel", listener);
  }, []);

  /** The last finger is up: glide on at its speed, or back from past an edge. */
  const release = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    const d = drag.current;
    if (!d?.moved || pointers.current.size) return;
    delete ref.current!.dataset.dragging;
    const view = latest.current!.view;
    // A mouse stops where it's let go. So does a finger that rested first, or
    // whose swipe the browser took to scroll the page.
    const flicked = e.type === "pointerup" && e.pointerType !== "mouse" && e.timeStamp - d.t < 50 && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const to = settle(flicked ? thrown(view, d.vx, d.vy) : view, bounds, ...size());
    if (to.x !== view.x || to.y !== view.y) place(to, flicked ? GLIDE_MS : STEP_MS);
  };
  const handlers = {
    // On the way down, so a press on the zoom buttons ends the last drag too.
    onPointerDownCapture() {
      if (!pointers.current.size) drag.current = null;
    },
    onPointerDown(e: React.PointerEvent) {
      const view = now();
      if (e.button || !view) return;
      pointers.current.set(e.pointerId, at(e));
      const caught = !!latest.current!.ms && view.x !== latest.current!.view.x;
      drag.current ??= { view, moved: caught, vx: 0, vy: 0, t: 0 };
      if (caught) place(view); // a finger on a gliding canvas stops it, and isn't a tap
    },
    onPointerMove(e: React.PointerEvent) {
      const was = pointers.current.get(e.pointerId);
      const d = drag.current;
      if (!was || !d) return;
      if (!e.buttons) return release(e); // let go outside the canvas
      const p = at(e);
      if (!d.moved && pointers.current.size === 1 && Math.hypot(p.x - was.x, p.y - was.y) < DRAG) return;
      d.moved = touched.current = true;
      ref.current!.dataset.dragging = "";
      // Only now: a captured press would click the canvas, not the card.
      ref.current!.setPointerCapture(e.pointerId);
      const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
      pointers.current.set(e.pointerId, p);
      if (other) {
        const spread = (q: { x: number; y: number }) => Math.max(1, Math.hypot(q.x - other.x, q.y - other.y));
        const mid = { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 };
        const pulled = { ...d.view, x: d.view.x + (p.x - was.x) / 2, y: d.view.y + (p.y - was.y) / 2 };
        drag.current = { ...d, view: zoomAt(pulled, mid.x, mid.y, spread(p) / spread(was)), vx: 0, vy: 0 };
      } else {
        const ms = Math.max(8, e.timeStamp - d.t);
        drag.current = { moved: true, view: { ...d.view, x: d.view.x + p.x - was.x, y: d.view.y + p.y - was.y }, vx: (p.x - was.x) / ms, vy: (p.y - was.y) / ms, t: e.timeStamp };
      }
      place(band(drag.current.view, bounds, ...size()));
    },
    onPointerUp: release,
    onPointerCancel: release,
    onClickCapture(e: React.MouseEvent) {
      // The click that ends a drag. Keyboard clicks have no detail.
      if (drag.current?.moved && e.detail) e.stopPropagation();
    },
  };

  /** A click glides, so the eye can follow; a key doesn't wait for it. */
  const pace = (e: React.MouseEvent) => (e.detail ? STEP_MS : 0);
  return {
    ref,
    shown,
    handlers,
    zoom: (factor: number, e: React.MouseEvent) => move((v) => zoomAt(v, size()[0] / 2, size()[1] / 2, factor), pace(e)),
    refit: (e: React.MouseEvent) => {
      place(fit(bounds, ...size()), pace(e));
      touched.current = false;
    },
    show: (box: Box) => {
      const v = now();
      if (v) place(reveal(v, box, ...size()));
      touched.current = true;
    },
  };
}

type WorldProps = { nodes: GraphNode[]; edges: GraphEdge[]; plan: Plan; habits: Routine[]; today: string; tone: string; far: boolean; selected: string | null; onSelect: (phaseId: string | null) => void };

function World({ nodes, edges, plan, habits, today, tone, far, selected, onSelect }: WorldProps) {
  const sheet = useItemSheet();
  const arrow = React.useId();
  const copies = useDayPlan(today, today)?.habits;
  const weeks = useHabitMarks(plan, habits, today);
  return (
    <div data-far={far || undefined} className={cn("group/world", tone)}>
      <svg aria-hidden className="text-foreground/30 absolute size-px overflow-visible">
        <defs>
          <marker id={arrow} viewBox="0 0 8 8" refX="4" refY="4" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M0 0L8 4L0 8z" fill="currentColor" />
          </marker>
        </defs>
        {edges.map((e) => (
          <path key={e.id} d={e.d} fill="none" stroke="currentColor" strokeWidth={2} strokeDasharray={e.dashed ? "6 6" : undefined} markerEnd={`url(#${arrow})`} />
        ))}
      </svg>
      {nodes.map((n) => {
        const common = { type: "button" as const, "data-node": n.id, style: { left: n.x, top: n.y, width: n.w, height: n.h } };
        const box = "absolute cursor-pointer rounded-md text-left outline-none transition-[border-color,background-color,scale] duration-150 ease-strong focus-visible:ring-3 focus-visible:ring-ring/60 not-disabled:not-in-data-dragging:active:scale-[0.98]";
        if (n.kind === "habit") {
          const copy = copies?.find((i) => i.routine_id === n.routine.id);
          const marks = weeks.get(n.routine.id) ?? [];
          return (
            <button
              key={n.id}
              {...common}
              disabled={!copy}
              onClick={() => copy && sheet.open(copy.id)}
              aria-label={`${n.routine.title}, every week, done in ${plural(marks.filter((m) => m === "done").length, "week")}`}
              className={cn(box, "bg-card border-foreground/20 hover:border-foreground/50 disabled:hover:border-foreground/20 text-foreground flex items-center gap-4 border px-3.5 disabled:cursor-default")}
            >
              <span className="shrink-0 truncate text-[15px] font-medium group-data-far/world:text-[20px]">{n.routine.title}</span>
              <span className={cn("ml-auto flex min-w-0 gap-1 overflow-clip", tone)}>
                {marks.map((m, i) => (
                  <Square key={i} state={m} />
                ))}
              </span>
            </button>
          );
        }
        if (n.kind === "fork") {
          const passed = n.checkpoint.status === "done";
          return (
            <button key={n.id} {...common} onClick={() => sheet.open(n.checkpoint.id)} aria-label={`Checkpoint before the optional part: ${n.checkpoint.title}, ${label.monthDay(n.checkpoint.ends_on)}, ${blockState(n.checkpoint, today)}`} className={cn(box, "group/fork flex items-center justify-end gap-3")}>
              <span className="text-foreground min-w-0 text-right">
                <span className="line-clamp-2 text-[14px] leading-[1.2] font-medium group-data-far/world:text-[19px]">{n.checkpoint.title}</span>
                <span className="text-muted-foreground block font-mono text-[11px] uppercase group-data-far/world:hidden">{label.monthDay(n.checkpoint.ends_on)}</span>
              </span>
              <span className={cn("bg-card group-hover/fork:border-foreground/60 mr-1 size-5 shrink-0 rotate-45 rounded-[2px] border-2", passed ? "border-current bg-current" : "border-foreground/35")} />
            </button>
          );
        }
        return (
          <button key={n.id} {...common} aria-pressed={selected === n.id} aria-label={phaseLabel(n.entry, today)} onClick={() => onSelect(selected === n.id ? null : n.id)} className={cn(box, cardClass(n.entry, today), selected === n.id ? "bg-[color-mix(in_srgb,var(--brand)_9%,var(--card))]" : "bg-card")}>
            <Card entry={n.entry} today={today} tone={tone} />
          </button>
        );
      })}
    </div>
  );
}

const cardClass = ({ phase, ...entry }: PlanPhase, today: string) =>
  cn(
    "border-foreground/20 hover:border-foreground/50 text-foreground flex flex-col gap-1 border px-3.5 py-3",
    phase.kind === "optional" && "border-foreground/35 border-dashed group-data-far/world:border-2",
    phaseState({ phase, ...entry }, today) === "now" && "border-brand hover:border-brand border-2 px-3.25 py-2.75",
  );

const KIND = { main: null, parallel: "in parallel", optional: "optional" };

function Card({ entry, today, tone }: { entry: PlanPhase; today: string; tone: string }) {
  const { phase, start, end } = entry;
  const state = phaseState(entry, today);
  return (
    <>
      <span className={cn("text-muted-foreground flex justify-between gap-2 font-mono text-[11px] whitespace-nowrap uppercase", FAR_DATE)}>
        {rangeLabel(start, end)}
        <span className={cn(state === "now" && "text-brand-text", (!state || state === "skipped") && "group-data-far/world:hidden")}>{state ?? KIND[phase.kind]}</span>
      </span>
      <span className={cn("line-clamp-2 shrink-0 text-[15px] leading-[1.25] font-medium break-words", FAR_NAME)}>{phase.name}</span>
      <span className="text-muted-foreground line-clamp-2 text-[12px] leading-[1.4] group-data-far/world:hidden">{phase.result}</span>
      <Marks entry={entry} today={today} tone={tone} />
    </>
  );
}

/** A square per block and a diamond per checkpoint; a bar when there are many. */
function Marks({ entry, today, tone }: { entry: PlanPhase; today: string; tone: string }) {
  const { blocks, checkpoints, done, total } = counts(entry);
  return (
    <span className={cn("mt-auto flex items-center gap-1", tone)}>
      {blocks.length > 16 ? (
        <>
          <span className="bg-foreground/[0.09] h-2 flex-1 overflow-clip rounded-[2px]">
            <span className="block h-full bg-current" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
          </span>
          <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
            {done}/{total}
          </span>
        </>
      ) : (
        blocks.map((b) => <Square key={b.id} state={blockState(b, today)} />)
      )}
      {checkpoints.map((b) => (
        <Square key={b.id} state={blockState(b, today)} diamond />
      ))}
    </span>
  );
}

const SQUARE: Record<BlockState, string> = {
  done: "bg-current",
  running: "border-brand bg-brand/20 border-[1.5px]",
  late: "border-brand border-[1.5px] border-dashed",
  skipped: "before:bg-foreground/40 before:absolute before:inset-x-0 before:top-1/2 before:h-[1.5px] before:-translate-y-1/2",
  upcoming: "bg-foreground/[0.09]",
};

function Square({ state, diamond }: { state: BlockState; diamond?: boolean }) {
  return <span className={cn("relative size-3 shrink-0 rounded-[2px]", diamond ? cn("ml-1 scale-[0.8] rotate-45", state === "upcoming" ? "border-foreground/35 border-[1.5px]" : SQUARE[state]) : SQUARE[state])} />;
}

function counts({ blocks: all }: PlanPhase) {
  const blocks = all.filter((b) => !isCheckpoint(b));
  return { blocks, checkpoints: all.filter(isCheckpoint), done: blocks.filter((b) => b.status === "done").length, total: blocks.filter((b) => b.status !== "dropped").length };
}

function phaseLabel(entry: PlanPhase, today: string): string {
  const { blocks, checkpoints, done, total } = counts(entry);
  const late = blocks.filter((b: Block) => blockState(b, today) === "late").length;
  const passed = checkpoints.filter((b) => b.status === "done").length;
  return [
    [entry.phase.name, rangeLabel(entry.start, entry.end), KIND[entry.phase.kind], phaseState(entry, today)].filter(Boolean).join(", "),
    total ? `${done} of ${plural(total, "block")} done${late ? `, ${late} late` : ""}` : null,
    checkpoints.length ? `${passed} of ${plural(checkpoints.length, "checkpoint")} passed` : null,
  ]
    .filter(Boolean)
    .join(". ");
}

/** Each habit's weeks over the plan, as block states. */
function useHabitMarks(plan: Plan, habits: Routine[], today: string): Map<string, BlockState[]> {
  const { weekStart } = usePrefs();
  const done = useHabitWeeks(habits);
  const range = planRange(plan);
  const now = startOfWeek(today, weekStart);
  return new Map(
    habits.map((r) => {
      const first = startOfWeek(r.starts_on ?? toISODate(new Date(r.created_at)), weekStart);
      const weeks = range ? weekStarts(range, weekStart).filter((w) => w >= first) : [];
      return [r.id, weeks.map((w): BlockState => (done?.get(r.id)?.has(w) ? "done" : w === now ? "running" : "upcoming"))];
    }),
  );
}
