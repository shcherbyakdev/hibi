"use client";

import { Check } from "lucide-react";
import type { Item } from "@/lib/sync/db";
import { cn } from "@/lib/utils";
import { useItemActions } from "../use-items";

/** The round checkbox of a task, or the diamond of a checkpoint. Not a tab
    stop: its row is, and X ticks it. */
export function DoneCheck({ item, diamond = false, className }: { item: Item; diamond?: boolean; className?: string }) {
  const actions = useItemActions();
  const done = item.status === "done";
  return (
    <button
      type="button"
      data-no-dnd
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `Mark "${item.title}" not done` : `Mark "${item.title}" done`}
      tabIndex={-1}
      onClick={() => actions.toggleDone(item)}
      className={cn(
        "relative flex size-4 shrink-0 items-center justify-center border transition-colors duration-150 outline-none pointer-coarse:after:absolute pointer-coarse:after:-inset-3.5",
        diamond ? "scale-[0.8] rotate-45 rounded-[3px]" : "rounded-full",
        className,
        done && "border-primary bg-primary text-primary-foreground hover:border-primary",
      )}
    >
      {done ? <Check className={cn("size-2.5", diamond && "-rotate-45")} strokeWidth={3} /> : null}
    </button>
  );
}
