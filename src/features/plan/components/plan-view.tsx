"use client";

import * as React from "react";
import type { Goal } from "@/lib/sync/db";
import { cn } from "@/lib/utils";
import { AddNamed } from "@/components/shared/inline-name";
import { rangeLabel, summary } from "../model";
import { usePlan, usePlanActions } from "../use-plan";
import { PasteDialog } from "./paste-dialog";
import { PlanPanel } from "./plan-panel";

/** A goal's plan at full width: one line on where it stands, the graph or
    timeline, and a panel: beside it where there's room, else below. */
export function PlanView({ goal, layout, today, name }: { goal: Goal; layout: "graph" | "timeline"; today: string; name: React.ReactNode }) {
  const actions = usePlanActions();
  const plan = usePlan(goal.id)?.plan;
  const [selected, setSelected] = React.useState<string | null>(null);
  if (!plan) return null;
  const line = summary(plan, today);

  return (
    <div className="@container flex w-full flex-1 flex-col gap-4">
      <div className="flex flex-col gap-1">
        {name}
        {line ? <p className="text-muted-foreground text-[13px]">{line}</p> : null}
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
      {plan.phases.length || plan.orphans.length ? (
        <div className="flex min-h-0 flex-1 flex-col gap-6 @min-[860px]:flex-row">
          <div className="min-w-0 flex-1" data-layout={layout}>
            {plan.phases.map(({ phase, start, end }) => (
              <button
                key={phase.id}
                type="button"
                onClick={() => setSelected(phase.id)}
                aria-pressed={selected === phase.id}
                className={cn("hover:bg-muted focus-visible:ring-ring/40 flex h-11 w-full items-center gap-3 border-b px-3 text-left text-[14px] outline-none focus-visible:ring-2", selected === phase.id && "bg-muted")}
              >
                <span className="min-w-0 flex-1 truncate">{phase.name}</span>
                <span className="text-subtle text-xs">{rangeLabel(start, end)}</span>
              </button>
            ))}
          </div>
          <aside aria-label="Plan details" className="@min-[860px]:w-80 @min-[860px]:shrink-0">
            <PlanPanel goalId={goal.id} plan={plan} today={today} selected={selected} onSelect={setSelected} />
          </aside>
        </div>
      ) : null}
    </div>
  );
}
