"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/** A textarea that saves as you pause typing, on blur and on leaving the
    page. While not being edited it shows the synced value, so an edit from
    another device appears (and isn't overwritten by a blur). Key it by the
    row's id. */
export function DraftTextarea({ value, onSave, label, className, ...props }: { value: string; onSave: (text: string) => void; label: string; maxLength: number; placeholder?: string; rows?: number; className?: string }) {
  const [draft, setDraft] = React.useState<string | null>(null); // null = not editing
  const latest = React.useRef({ value, draft, onSave });
  React.useEffect(() => {
    latest.current = { value, draft, onSave };
    if (draft === null || draft === value) return;
    const t = setTimeout(() => onSave(draft), 600);
    return () => clearTimeout(t);
  }, [draft, value, onSave]);
  // Unmount: flush the last keystrokes.
  React.useEffect(
    () => () => {
      const { value, draft, onSave } = latest.current;
      if (draft !== null && draft !== value) onSave(draft);
    },
    [],
  );
  return (
    <textarea
      {...props}
      value={draft ?? value}
      aria-label={label}
      onFocus={() => setDraft(value)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null && draft !== value) onSave(draft);
        setDraft(null);
      }}
      // 16px on touch: under it, iOS zooms the page on focus and stays there.
      className={cn("placeholder:text-subtle field-sizing-content resize-none bg-transparent outline-none", className, "pointer-coarse:text-base")}
    />
  );
}
