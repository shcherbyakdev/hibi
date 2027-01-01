"use client";

import { ArrowLeft } from "lucide-react";
import { PHASE_KINDS, type PhaseKind } from "@/db/enums";
import { AddNamed, InlineName } from "@/components/shared/inline-name";
import { DraftTextarea } from "@/components/shared/draft-textarea";
import { Button } from "@/components/ui/button";
import { DialogSelect } from "@/components/ui/dialog";
import { GroupHeader } from "@/features/planner/components/planner-board";
import { blockState, comingUp, isCheckpoint, rangeLabel, whenLabel, type Block, type Plan, type PlanPhase } from "../model";
import { useDayPlan, usePlanActions } from "../use-plan";
import { BlockRow, HabitRow, PlanRow } from "./block-row";

const KIND_LABELS: Record<PhaseKind, string> = { main: "Main", parallel: "In parallel", optional: "Optional" };

/** Beside the graph or timeline: today's part of this plan and what's next,
    or the phase that was clicked. */
export function PlanPanel({ goalId, plan, today, selected, onSelect }: { goalId: string; plan: Plan; today: string; selected: string | null; onSelect: (phaseId: string | null) => void }) {
  const phase = plan.phases.find((p) => p.phase.id === selected); // may be deleted elsewhere
  return phase ? <PhasePanel key={phase.phase.id} entry={phase} today={today} onClose={() => onSelect(null)} /> : <NowPanel goalId={goalId} plan={plan} today={today} onSelect={onSelect} />;
}

function NowPanel({ goalId, plan, today, onSelect }: { goalId: string; plan: Plan; today: string; onSelect: (phaseId: string) => void }) {
  const actions = usePlanActions();
  const day = useDayPlan(today, today);
  if (!day) return null;
  const blocks = day.blocks.filter((e) => e.goal.id === goalId);
  const habits = day.habits.filter((i) => i.goal_id === goalId);
  const next = comingUp(plan, today);
  const nameOf = new Map(plan.phases.map((p) => [p.phase.id, p.phase.name]));
  return (
    <div className="flex flex-col gap-5">
      <section>
        <GroupHeader className="px-3">Today</GroupHeader>
        {blocks.map((e) => (
          <BlockRow key={e.block.id} entry={e} date={today} today={today} />
        ))}
        {habits.map((i) => (
          <HabitRow key={i.id} item={i} today={today} />
        ))}
        {blocks.length || habits.length ? null : <p className="text-subtle px-3 py-2 text-[13px]">Nothing from this plan today</p>}
      </section>
      {next.length ? <BlockList title="Coming up" count={0} blocks={next} today={today} meta={(b) => `${nameOf.get(b.phase_id)}, ${whenLabel(b, today)}`} /> : null}
      {/* Their phase was deleted on another device: move them, or delete them. */}
      {plan.orphans.length ? <BlockList title="No phase" blocks={plan.orphans} today={today} /> : null}
      <AddNamed label="Add a phase" maxLength={120} className="px-3" onAdd={(name) => void actions.addPhase(goalId, name).then((id) => id && onSelect(id))} />
    </div>
  );
}

function PhasePanel({ entry, today, onClose }: { entry: PlanPhase; today: string; onClose: () => void }) {
  const actions = usePlanActions();
  const { phase, blocks } = entry;
  const checkpoints = blocks.filter(isCheckpoint);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 px-3">
        <Button variant="ghost" size="sm" onClick={onClose} className="text-muted-foreground -ml-2 self-start">
          <ArrowLeft /> Today
        </Button>
        <h3 className="text-[16px] leading-6">
          <InlineName value={phase.name} label="phase" maxLength={120} onSave={(name) => void actions.editPhase(phase, { name })} className="w-full whitespace-normal" />
        </h3>
        <p className="text-subtle text-xs">{rangeLabel(entry.start, entry.end)}</p>
        <div className="flex">
          <DialogSelect aria-label="Kind" value={phase.kind} onChange={(e) => void actions.editPhase(phase, { kind: e.target.value as PhaseKind })} className="h-8 w-36 text-[13px]">
            {PHASE_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABELS[k]}
              </option>
            ))}
          </DialogSelect>
        </div>
        <DraftTextarea
          value={phase.result}
          onSave={(result) => void actions.editPhase(phase, { result })}
          label="Result"
          maxLength={2000}
          rows={2}
          placeholder="What you can do after it"
          className="w-full text-[13px] leading-5"
        />
      </div>
      <div>
        {checkpoints.length ? <BlockList title="Checkpoints" blocks={checkpoints} today={today} /> : null}
        <AddNamed label="Add a checkpoint" maxLength={500} className="px-3" onAdd={(title) => void actions.addBlock(entry, title, today, true)} />
      </div>
      <div>
        <BlockList title="Blocks" blocks={blocks.filter((b) => !isCheckpoint(b))} today={today} />
        <AddNamed label="Add a block" maxLength={500} className="px-3" onAdd={(title) => void actions.addBlock(entry, title, today)} />
      </div>
    </div>
  );
}

/** Dates, and where a block stands now if that isn't obvious from them. */
function standing(b: Block, today: string): string {
  const state = blockState(b, today);
  if (state === "skipped") return "skipped";
  return state === "late" || state === "running" ? whenLabel(b, today) : rangeLabel(b.starts_on, b.ends_on);
}

function BlockList({ title, blocks, count = blocks.length, today, meta = (b) => standing(b, today) }: { title: string; blocks: Block[]; count?: number; today: string; meta?: (b: Block) => string }) {
  return (
    <section>
      <GroupHeader count={count} className="px-3">
        {title}
      </GroupHeader>
      {blocks.map((b) => (
        <PlanRow key={b.id} item={b} today={today} diamond={isCheckpoint(b)} meta={meta(b)} sources={b.sources} />
      ))}
    </section>
  );
}
