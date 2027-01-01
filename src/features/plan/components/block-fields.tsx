"use client";

import * as React from "react";
import { AddNamed } from "@/components/shared/inline-name";
import { DraftTextarea } from "@/components/shared/draft-textarea";
import { DialogSelect } from "@/components/ui/dialog";
import { Field } from "@/features/items/components/field";
import { ItemRow } from "@/features/items/components/item-row";
import { dateLimits, datesError, isCheckpoint, type Block, type Dates } from "../model";
import { usePlan, usePlanActions, useSteps } from "../use-plan";
import { SourceList } from "./source-list";

/** The details sheet's fields for a block of a plan, in place of Plan, Goal
    and Repeat. */
export function BlockFields({ block, today }: { block: Block; today: string }) {
  const actions = usePlanActions();
  return (
    <>
      <PhaseField block={block} />
      <DatesField block={block} today={today} />
      <SourcesField value={block.sources} onSave={(text) => void actions.setSources(block, text)} />
      {isCheckpoint(block) ? null : <StepsField block={block} today={today} />}
    </>
  );
}

function PhaseField({ block }: { block: Block }) {
  const actions = usePlanActions();
  const phases = usePlan(block.goal_id ?? "")?.plan.phases;
  if (!phases) return null;
  const known = phases.some((p) => p.phase.id === block.phase_id);
  return (
    <Field label="Phase">
      <DialogSelect aria-label="Phase" value={known ? block.phase_id : ""} onChange={(e) => e.target.value && void actions.setPhase(block, e.target.value)} className="h-8 w-56 text-[13px]">
        {/* Its phase was deleted on another device. */}
        {known ? null : <option value="">No phase</option>}
        {phases.map(({ phase }) => (
          <option key={phase.id} value={phase.id}>
            {phase.name}
          </option>
        ))}
      </DialogSelect>
    </Field>
  );
}

/** Typing a date passes through values like the year 0002, and moving both
    dates passes through "ends before it starts": a draft holds them until
    they make sense, and is dropped on leaving the field. */
function DatesField({ block, today }: { block: Block; today: string }) {
  const actions = usePlanActions();
  const [draft, setDraft] = React.useState<Dates | null>(null);
  const { starts_on, ends_on } = draft ?? block;
  const error = draft && datesError(draft, today);
  const errorId = React.useId();
  const input = (key: keyof Dates, label: string, value: string) => (
    <input
      type="date"
      aria-label={label}
      aria-invalid={!!error}
      aria-describedby={error ? errorId : undefined}
      value={value}
      {...dateLimits(today)}
      onChange={(e) => {
        const next = { starts_on, ends_on, [key]: e.target.value };
        setDraft(next);
        void actions.setDates(block, next, today);
      }}
      className="bg-card aria-invalid:border-destructive h-8 min-w-0 flex-1 rounded-lg border px-2 text-[13px] outline-none pointer-coarse:h-11 pointer-coarse:min-w-36 pointer-coarse:text-base focus-visible:ring-2 focus-visible:ring-ring/40"
    />
  );
  return (
    <Field label={starts_on === null ? "Date" : "Dates"}>
      <div className="flex min-w-0 flex-1 flex-col gap-1" onBlur={(e) => e.currentTarget.contains(e.relatedTarget) || setDraft(null)}>
        <div className="flex flex-wrap items-center gap-2">
          {starts_on === null ? null : (
            <>
              {input("starts_on", "Starts", starts_on)}
              <span aria-hidden className="text-subtle">
                –
              </span>
            </>
          )}
          {input("ends_on", starts_on === null ? "Date" : "Ends", ends_on)}
        </div>
        {error ? (
          <p id={errorId} role="status" className="text-destructive text-xs">
            {error}
          </p>
        ) : null}
      </div>
    </Field>
  );
}

export function SourcesField({ value, onSave }: { value: string; onSave: (text: string) => void }) {
  return (
    <Field label="Sources">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <DraftTextarea value={value} onSave={onSave} label="Sources" maxLength={20000} rows={2} placeholder="Links and notes, one per line" className="bg-card focus-visible:ring-ring/40 w-full rounded-lg border px-2 py-1.5 text-[13px] focus-visible:ring-2" />
        <SourceList text={value} />
      </div>
    </Field>
  );
}

function StepsField({ block, today }: { block: Block; today: string }) {
  const actions = usePlanActions();
  const steps = useSteps(block.id);
  if (!steps) return null;
  return (
    <Field label="Steps">
      <div className="flex min-w-0 flex-1 flex-col">
        {steps.map((s) => (
          <ItemRow key={s.id} item={s} today={today} showPlace />
        ))}
        <AddNamed label="Add a step for today" maxLength={500} onAdd={(title) => void actions.addStep(block, title, today)} />
      </div>
    </Field>
  );
}
