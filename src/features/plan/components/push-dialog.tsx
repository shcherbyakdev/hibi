"use client";

import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { label } from "@/features/planner/periods";
import { defaultWeeks, MAX_PUSH_WEEKS, plural, pushPreview, type Plan } from "../model";
import { usePlan, usePlanActions } from "../use-plan";

/** "Push plan later": says what will move before it does, and can be undone. */
export function PushDialog({ goalId, today, open, onOpenChange }: { goalId: string; today: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const plan = usePlan(goalId)?.plan;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>{plan ? <PushForm plan={plan} today={today} onClose={() => onOpenChange(false)} /> : null}</DialogContent>
    </Dialog>
  );
}

function PushForm({ plan, today, onClose }: { plan: Plan; today: string; onClose: () => void }) {
  const actions = usePlanActions();
  const [text, setText] = React.useState(() => String(defaultWeeks(plan, today)));
  const weeks = Number(text);
  const ok = Number.isInteger(weeks) && weeks >= 1 && weeks <= MAX_PUSH_WEEKS;
  const { blocks, checkpoints, end } = pushPreview(plan, ok ? weeks : 0, today);
  const what = [blocks && plural(blocks, "block"), checkpoints && plural(checkpoints, "checkpoint")].filter(Boolean).join(" and ");

  const push = async () => {
    onClose();
    try {
      const undo = await actions.push(plan, weeks, today);
      toast(`Plan pushed by ${plural(weeks, "week")}`, { action: { label: "Undo", onClick: () => void undo() } });
    } catch {
      toast.error("Couldn't push the plan"); // one transaction: nothing moved
    }
  };

  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok && what) void push();
      }}
    >
      <DialogHeader>
        <DialogTitle>Push plan later</DialogTitle>
        <DialogDescription>A block that has started gets more time; everything after it moves. Finished blocks and parallel phases stay.</DialogDescription>
      </DialogHeader>
      <label className="flex items-center gap-2 text-[13px]">
        By
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_PUSH_WEEKS}
          value={text}
          autoFocus
          onFocus={(e) => e.target.select()}
          onChange={(e) => setText(e.target.value)}
          aria-label="Weeks"
          className="bg-card focus-visible:ring-ring/40 h-8 w-16 rounded-lg border px-2 tabular-nums outline-none pointer-coarse:h-11 pointer-coarse:text-base focus-visible:ring-2"
        />
        {weeks === 1 ? "week" : "weeks"}
      </label>
      <p role="status" className="text-muted-foreground text-[13px]">
        {!ok ? `Pick 1 to ${MAX_PUSH_WEEKS} weeks.` : what ? `Moves ${what}. The plan then ends on ${label.monthDay(end!)}.` : "Nothing left to move."}
      </p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!ok || !what}>
          Push
        </Button>
      </DialogFooter>
    </form>
  );
}
