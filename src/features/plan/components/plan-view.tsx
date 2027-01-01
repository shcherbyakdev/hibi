"use client";

import * as React from "react";
import type { Goal } from "@/lib/sync/db";
import { toneClass } from "@/lib/tone";
import { cn } from "@/lib/utils";
import { useLast } from "@/lib/use-last";
import { useMd } from "@/lib/use-media";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { pushed, summary } from "../model";
import { usePlan } from "../use-plan";
import { Graph } from "./graph";
import { OutlineEditor } from "./outline-editor";
import { NowPanel, PhasePanel } from "./plan-panel";
import { PushDialog } from "./push-dialog";
import { Timeline } from "./timeline";

/** Room for the panel beside the view. Same width as the @min-[860px]/plan
    queries in timeline.tsx. */
const WIDE = 860;
const SCROLL = "min-h-0 flex-1 overflow-y-auto overscroll-contain";

/** A goal's plan; until there is one, the place to write it. With room, it fills the window: the view stays put and the
    panel beside it scrolls. Without (a phone, the toolbox docked), the page
    scrolls: today's part is under the view, and a phase opens in a drawer. */
export function PlanView({ goal, layout, today, name }: { goal: Goal; layout: "graph" | "timeline"; today: string; name: React.ReactNode }) {
  const data = usePlan(goal.id);
  const [area, setArea] = React.useState<HTMLElement | null>(null);
  const wide = useWiderThan(area, WIDE);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [pushing, setPushing] = React.useState(false);
  const side = useMd() ? "right" : "bottom";
  const phase = data?.plan.phases.find((p) => p.phase.id === selected); // may be deleted elsewhere
  const shown = useLast(phase);
  const planned = !!data && (data.plan.phases.length > 0 || data.plan.orphans.length > 0);
  // How often a plan was created here, and undone: both move the focus.
  const [created, setCreated] = React.useState(0);
  const [undone, setUndone] = React.useState(0);
  const heading = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!created || !planned) return;
    heading.current?.focus();
    fillIn(area);
  }, [created, planned, area]);
  if (!data) return null;
  const { plan, habits } = data;
  const line = summary(plan, today);
  const view = { plan, habits, today, tone: toneClass(goal), selected, onSelect: setSelected };
  const now = <NowPanel goalId={goal.id} plan={plan} today={today} onSelect={setSelected} />;

  if (!planned)
    return (
      <div ref={setArea} className={cn("flex w-full flex-1 flex-col", wide && "min-h-0")}>
        {wide === null ? null : <OutlineEditor goal={goal} today={today} name={name} wide={wide} focus={undone > 0} onCreated={() => setCreated((n) => n + 1)} onUndone={() => setUndone((n) => n + 1)} />}
      </div>
    );

  return (
    <div ref={setArea} className="@container/plan flex min-h-0 w-full flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div ref={heading} tabIndex={-1} className="flex min-w-0 flex-col gap-1 outline-none">
          {name}
          {line ? <p className="text-muted-foreground text-[13px]">{line}</p> : null}
        </div>
        {pushed(plan, 1, today).length ? (
          <Button variant="outline" size="sm" className="pointer-coarse:h-11" onClick={() => setPushing(true)}>
            Push plan later
          </Button>
        ) : null}
        <PushDialog goalId={goal.id} today={today} open={pushing} onOpenChange={setPushing} />
      </div>
      {wide === null ? null : wide ? (
        <div className="flex min-h-96 flex-1 gap-6">
          <div className="flex min-w-0 flex-1 flex-col">{layout === "graph" ? <Graph {...view} /> : <Timeline {...view} />}</div>
          <aside aria-label="Plan details" className="-mr-3 flex w-80 shrink-0 flex-col">
            {/* Only hidden: on the way back it's there at once, where it was. */}
            <div hidden={!!phase} className={SCROLL}>
              {now}
            </div>
            {phase ? (
              <div key={phase.phase.id} className={SCROLL}>
                <PhasePanel plan={plan} entry={phase} today={today} onBack={() => setSelected(null)} />
              </div>
            ) : null}
          </aside>
        </div>
      ) : (
        <>
          <div className={layout === "graph" ? "flex h-[62dvh] shrink-0 flex-col" : "shrink-0"}>{layout === "graph" ? <Graph {...view} /> : <Timeline {...view} />}</div>
          <div className="pb-6">{now}</div>
          <Sheet side={side} open={!!phase} onOpenChange={(o) => !o && setSelected(null)}>
            <SheetContent className={side === "right" ? "w-full sm:max-w-lg" : undefined}>
              <SheetTitle className="sr-only">Phase details</SheetTitle>
              <div className="px-2 pt-4 pb-6">{shown ? <PhasePanel key={shown.phase.id} plan={plan} entry={shown} today={today} /> : null}</div>
            </SheetContent>
          </Sheet>
        </>
      )}
    </div>
  );
}

/** Once, when a plan is created: the timeline's bars fill in row by row. */
function fillIn(area: HTMLElement | null) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  area?.querySelectorAll("[data-track]").forEach((track, i) =>
    // Past the left edge, where a diamond can stick out.
    track.animate([{ clipPath: "inset(0 100% 0 -12px)" }, { clipPath: "inset(0 -12px)" }], { duration: 280, delay: Math.min(i, 12) * 25, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "backwards" }),
  );
}

/** Null until measured. */
function useWiderThan(el: HTMLElement | null, px: number): boolean | null {
  const [wide, setWide] = React.useState<boolean | null>(null);
  React.useLayoutEffect(() => {
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= px));
    observer.observe(el);
    return () => observer.disconnect();
  }, [el, px]);
  return wide;
}
