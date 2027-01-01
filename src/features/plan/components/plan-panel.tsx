"use client";

import * as React from "react";
import { ArrowLeft, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { PHASE_KINDS, type PhaseKind } from "@/db/enums";
import { AddNamed, InlineName } from "@/components/shared/inline-name";
import { DraftTextarea } from "@/components/shared/draft-textarea";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogSelect, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { isOpen } from "@/features/items/model";
import { GroupHeader } from "@/features/planner/components/planner-board";
import { blockState, comingUp, isCheckpoint, plural, rangeLabel, whenLabel, type Block, type Plan, type PlanPhase } from "../model";
import { useDayPlan, usePlanActions } from "../use-plan";
import { BlockRow, HabitRow, PlanRow } from "./block-row";

const KIND_LABELS: Record<PhaseKind, string> = { main: "Main", parallel: "In parallel", optional: "Optional" };

/** Today's part of this plan, and what's next. */
export function NowPanel({ goalId, plan, today, onSelect }: { goalId: string; plan: Plan; today: string; onSelect: (phaseId: string) => void }) {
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

/** One phase, to read and edit. `onBack` where it takes NowPanel's place. */
export function PhasePanel({ plan, entry, today, onBack }: { plan: Plan; entry: PlanPhase; today: string; onBack?: () => void }) {
  const actions = usePlanActions();
  const { phase, blocks } = entry;
  const checkpoints = blocks.filter(isCheckpoint);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 px-3">
        {onBack ? (
          <Button variant="ghost" size="sm" onClick={onBack} className="text-muted-foreground -ml-2 self-start">
            <ArrowLeft /> Today
          </Button>
        ) : null}
        <h3 className="text-[16px] leading-6">
          <InlineName value={phase.name} label="phase" maxLength={120} onSave={(name) => void actions.editPhase(phase, { name })} className="w-full whitespace-normal" />
        </h3>
        <p className="text-subtle text-xs">{rangeLabel(entry.start, entry.end)}</p>
        <div className="flex items-center gap-1">
          <DialogSelect aria-label="Kind" value={phase.kind} onChange={(e) => void actions.editPhase(phase, { kind: e.target.value as PhaseKind })} className="h-8 w-36 text-[13px] pointer-coarse:h-11 pointer-coarse:text-base">
            {PHASE_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABELS[k]}
              </option>
            ))}
          </DialogSelect>
          <PhaseMenu entry={entry} />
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
        <AddNamed label="Add a checkpoint" maxLength={500} className="px-3" onAdd={(title) => void actions.addBlock(plan, entry, title, today, true)} />
      </div>
      <div>
        <BlockList title="Blocks" blocks={blocks.filter((b) => !isCheckpoint(b))} today={today} />
        <AddNamed label="Add a block" maxLength={500} className="px-3" onAdd={(title) => void actions.addBlock(plan, entry, title, today)} />
      </div>
    </div>
  );
}

/** Skip what's left of a phase, or delete it. */
function PhaseMenu({ entry: { phase, blocks } }: { entry: PlanPhase }) {
  const actions = usePlanActions();
  const [confirming, setConfirming] = React.useState(false);
  const open = blocks.filter(isOpen).length;
  const finished = blocks.filter((b) => b.status === "done").length;
  const skip = async () => {
    try {
      const undo = await actions.skipPhase(phase);
      toast(`Skipped “${phase.name}”`, { action: { label: "Undo", onClick: () => void undo() } });
    } catch {
      toast.error("Couldn't skip the phase");
    }
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label="Phase options" render={<Button variant="ghost" size="icon-sm" />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-44">
          <DropdownMenuItem disabled={!open} onClick={() => void skip()}>
            Skip phase
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
            Delete phase
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Delete “{phase.name}”?</DialogTitle>
            <DialogDescription>
              {blocks.length ? `Everything in it is deleted too (${plural(blocks.length, "block or checkpoint", "blocks and checkpoints")}). Steps stay as ordinary tasks.` : "It has no blocks yet."}
              {finished ? ` ${finished} finished ${finished === 1 ? "one leaves" : "ones leave"} your progress grid. To keep them, skip the phase instead.` : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void actions.removePhase(phase)}>
              Delete phase
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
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
