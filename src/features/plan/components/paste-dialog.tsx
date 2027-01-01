"use client";

import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { draftCounts, parsePlan } from "../paste";
import { usePlanActions } from "../use-plan";

const EXAMPLE = `# 1. Basics
Result: what you can do after it
2027-01-04..2027-01-17 A block
  A link https://example.com, or a note
2027-01-17 A checkpoint

# Reading (parallel)
# Extras (optional)

* 2027-02-08 A weekly habit`;

/** "Paste a plan": text in, counts or the lines it can't read, then the
    whole plan at once. */
export function PasteDialog({ goalId, today }: { goalId: string; today: string }) {
  const actions = usePlanActions();
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const draft = parsePlan(text, today);
  const counts = draftCounts(draft);

  const add = async () => {
    setSaving(true);
    try {
      if (await actions.paste(goalId, draft)) setOpen(false);
      else toast.error("This goal already has a plan");
    } catch {
      toast.error("Couldn't add the plan"); // nothing was written; the text is still here
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Paste a plan
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Paste a plan</DialogTitle>
            <DialogDescription>A # starts a phase, two dates make a block, one date a checkpoint, and * a weekly habit. Indent links and notes under them.</DialogDescription>
          </DialogHeader>
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Plan"
            placeholder={EXAMPLE}
            spellCheck={false}
            className="bg-card placeholder:text-subtle focus-visible:ring-ring/40 h-72 w-full resize-none rounded-lg border px-3 py-2 font-mono text-[12px] leading-5 outline-none pointer-coarse:text-base focus-visible:ring-2"
          />
          <div role="status" className="max-h-32 overflow-y-auto text-[13px]">
            {draft.errors.length ? (
              <ul className="text-destructive">
                {draft.errors.map((e) => (
                  <li key={e.line}>
                    Line {e.line}: {e.message}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">{counts || "Nothing to add yet"}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={saving || !counts || draft.errors.length > 0} onClick={() => void add()}>
              Add plan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
