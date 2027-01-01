"use client";

import * as React from "react";
import type { Goal } from "@/lib/sync/db";
import { toneClass } from "@/lib/tone";
import { useLast } from "@/lib/use-last";
import { useMd } from "@/lib/use-media";
import { AddNamed } from "@/components/shared/inline-name";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { pushed, summary } from "../model";
import { usePlan, usePlanActions } from "../use-plan";
import { Graph } from "./graph";
import { PasteDialog } from "./paste-dialog";
import { NowPanel, PhasePanel } from "./plan-panel";
import { PushDialog } from "./push-dialog";
import { Timeline } from "./timeline";

/** Room for the panel beside the view. Same width as the @min-[860px]/plan
    queries in timeline.tsx. */
const WIDE = 860;
const SCROLL = "min-h-0 flex-1 overflow-y-auto overscroll-contain";

/** A goal's plan. With room, it fills the window: the view stays put and the
    panel beside it scrolls. Without (a phone, the toolbox docked), the page
    scrolls: today's part is under the view, and a phase opens in a drawer. */
export function PlanView({ goal, layout, today, name }: { goal: Goal; layout: "graph" | "timeline"; today: string; name: React.ReactNode }) {
  const actions = usePlanActions();
  const data = usePlan(goal.id);
  const [area, setArea] = React.useState<HTMLElement | null>(null);
  const wide = useWiderThan(area, WIDE);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [pushing, setPushing] = React.useState(false);
  const side = useMd() ? "right" : "bottom";
  const phase = data?.plan.phases.find((p) => p.phase.id === selected); // may be deleted elsewhere
  const shown = useLast(phase);
  if (!data) return null;
  const { plan, habits } = data;
  const line = summary(plan, today);
  const view = { plan, habits, today, tone: toneClass(goal), selected, onSelect: setSelected };
  const now = <NowPanel goalId={goal.id} plan={plan} today={today} onSelect={setSelected} />;

  return (
    <div ref={setArea} className="@container/plan flex min-h-0 w-full flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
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
      {plan.phases.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-muted-foreground max-w-prose text-[14px]">No plan yet. Split the goal into phases, then give each one blocks with dates. What is running shows up in Today.</p>
          <div className="flex flex-wrap items-center gap-2">
            <PasteDialog goalId={goal.id} today={today} />
            <AddNamed label="Add a phase" maxLength={120} onAdd={(n) => void actions.addPhase(goal.id, n).then(setSelected)} />
          </div>
        </div>
      ) : null}
      {wide === null || (!plan.phases.length && !plan.orphans.length) ? null : wide ? (
        <div className="flex min-h-96 flex-1 gap-6">
          <div className="flex min-w-0 flex-1 flex-col">{layout === "graph" ? <Graph {...view} /> : <Timeline {...view} />}</div>
          <aside aria-label="Plan details" className="-mr-3 flex w-80 shrink-0 flex-col">
            {/* Only hidden: on the way back it's there at once, where it was. */}
            <div hidden={!!phase} className={SCROLL}>
              {now}
            </div>
            {phase ? (
              <div key={phase.phase.id} className={SCROLL}>
                <PhasePanel entry={phase} today={today} onBack={() => setSelected(null)} />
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
              <div className="px-2 pt-4 pb-6">{shown ? <PhasePanel key={shown.phase.id} entry={shown} today={today} /> : null}</div>
            </SheetContent>
          </Sheet>
        </>
      )}
    </div>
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
