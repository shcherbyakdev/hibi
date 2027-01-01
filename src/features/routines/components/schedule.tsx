"use client";

import type { RoutineCadence } from "@/db/enums";
import type { Routine } from "@/lib/sync/db";
import { DialogSelect } from "@/components/ui/dialog";
import { useRoutineActions } from "../use-routines";
import { DayPicker } from "./day-picker";

/** How often a routine comes back: on chosen weekdays, or once a week on any
    day. With `onNever` it also offers "Never", and works without a routine
    yet (a plain task's Repeat field). */
export function Schedule({ routine, label, onPick, onNever }: { routine: Routine | null; label: string; onPick: (cadence: RoutineCadence) => void; onNever?: () => void }) {
  const actions = useRoutineActions();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <DialogSelect
        aria-label={label}
        value={routine?.cadence ?? ""}
        onChange={(e) => (e.target.value ? onPick(e.target.value as RoutineCadence) : onNever?.())}
        className="h-8 w-32 text-[13px]"
      >
        {onNever ? <option value="">Never</option> : null}
        <option value="day">On days</option>
        <option value="week">Once a week</option>
      </DialogSelect>
      {routine?.cadence === "day" ? <DayPicker days={routine.days} onChange={(d) => actions.setDays(routine, d)} label={`Days: ${label}`} /> : null}
    </div>
  );
}
