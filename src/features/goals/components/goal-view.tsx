"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { Check, X } from "lucide-react";
import type { Goal, Item } from "@/lib/sync/db";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shared/empty-state";
import { PageActions } from "@/components/shell/page-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { TONES, toneClass, type ToneKey } from "@/lib/tone";
import { AddNamed, InlineName } from "@/components/shared/inline-name";
import { DraftTextarea } from "@/components/shared/draft-textarea";
import { Schedule } from "@/features/routines/components/schedule";
import { useGoalRoutines, useRoutineActions } from "@/features/routines/use-routines";
import { GroupHeader } from "@/features/planner/components/planner-board";
import { ItemCard, ItemRow } from "@/features/items/components/item-row";
import { Board } from "@/components/board";
import { SEGMENTED_NAV_CLASS, segmentedItemClass } from "@/components/ui/segmented";
import { useSync } from "@/lib/sync/provider";
import { INBOX, keyBetween } from "@/features/items/model";
import type { GoalLayout } from "@/db/enums";
import { QuickAdd } from "@/features/items/components/quick-add";
import { dayCounts, laneMove, lanes, LANES, openSteps, weekCount, type Lane } from "../model";
import { usePrefs } from "@/lib/prefs";
import { isCheckpoint, plural } from "@/features/plan/model";
import { usePlan } from "@/features/plan/use-plan";
import { PlanView } from "@/features/plan/components/plan-view";
import { loadOutline, saveOutline } from "@/features/plan/outline-store";
import { useGoal, useGoalActions, useGoalItems } from "../use-goals";
import { ContributionGrid } from "./contribution-grid";
import { GoalStats } from "./goals-page";

const RECENT = 10;

export function GoalView({ id }: { id: string }) {
  const goal = useGoal(id);
  const items = useGoalItems(id);
  const plan = usePlan(id)?.plan;
  const today = useToday();
  const { weekStart } = usePrefs();
  const actions = useGoalActions();
  if (goal === undefined || !items || !today) return null;
  if (goal === null) return <EmptyState title="Goal not found">It may have been deleted, or it hasn&apos;t synced to this device yet.</EmptyState>;

  const counts = dayCounts(items, goal.id);
  const open = openSteps(items, today);
  const done = items.filter((i) => i.done_at).sort((a, b) => (a.done_at! < b.done_at! ? 1 : -1)).slice(0, RECENT);

  const board = goal.layout === "board";
  const header = (
    <PageActions>
      <LayoutSwitch goal={goal} />
      <GoalMenu goal={goal} taskCount={items.filter((i) => !i.phase_id).length} />
    </PageActions>
  );
  const name = (
    <h2 className="flex items-center gap-2 text-[22px] font-normal tracking-[-0.03em]">
      <span aria-hidden className={cn("size-2.5 shrink-0 rounded-[1px] bg-current", toneClass(goal))} />
      <InlineName value={goal.name} label="goal" maxLength={120} onSave={(n) => actions.edit(goal, { name: n })} />
    </h2>
  );

  if (goal.layout === "graph" || goal.layout === "timeline")
    return (
      <>
        {header}
        <PlanView key={goal.id} goal={goal} layout={goal.layout} today={today} name={name} />
      </>
    );

  return (
    <div className="flex w-full flex-col gap-5">
      {header}
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
        <div className="flex flex-col gap-1 px-3">
          <div className="flex items-start justify-between gap-3">
            {name}
            {plan && !plan.phases.length ? <PlanIt key={goal.id} goal={goal} fresh={!items.length} /> : null}
          </div>
          <GoalStats goal={goal} counts={counts} today={today} />
        </div>

        <WeeklyAim goal={goal} done={weekCount(counts, today, weekStart)} />

        <div className="px-3">
          <ContributionGrid counts={counts} today={today} weeks={53} tone={toneClass(goal)} />
        </div>

        <DraftTextarea
          key={goal.id}
          value={goal.notes}
          onSave={(notes) => void actions.edit(goal, { notes })}
          label="Goal notes"
          maxLength={20000}
          rows={2}
          placeholder="Why this matters"
          className="px-3 text-[14px]"
        />

        <QuickAdd place={{ plan_scope: "day", plan_date: today }} goalId={goal.id} placeholder="Add a step for today" className="h-11 gap-3 px-3 text-[14px]" />

        <Routines goalId={goal.id} />
        {board ? null : <TaskList title="Open" items={open} today={today} />}
        {!board && done.length ? <TaskList title="Done recently" items={done} today={today} /> : null}
      </div>
      {board ? <GoalBoard goalId={goal.id} items={items} today={today} /> : null}
    </div>
  );
}

const LAYOUTS: Array<[GoalLayout, string]> = [
  ["list", "List"],
  ["board", "Board"],
  ["graph", "Graph"],
  ["timeline", "Timeline"],
];

/** List, board, or its plan as a graph or timeline; saved on the goal (every device opens it the same way). */
function LayoutSwitch({ goal }: { goal: Goal }) {
  const actions = useGoalActions();
  // On a phone the switch scrolls: keep the chosen one in sight.
  const nav = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    void nav.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [goal.layout]);
  return (
    <div ref={nav} role="group" aria-label="Layout" className={SEGMENTED_NAV_CLASS}>
      {LAYOUTS.map(([value, name]) => (
        <button key={value} type="button" aria-pressed={goal.layout === value} onClick={() => actions.edit(goal, { layout: value })} className={segmentedItemClass(goal.layout === value, "max-sm:px-2")}>
          {name}
        </button>
      ))}
    </div>
  );
}

/** Opens the outline, in the view that will show its plan. */
function PlanIt({ goal, fresh }: { goal: Goal; fresh: boolean }) {
  const actions = useGoalActions();
  const [begun] = React.useState(() => !!loadOutline(goal.id).text);
  return (
    <Button size="sm" variant={fresh || begun ? "default" : "outline"} className="pointer-coarse:h-11" onClick={() => void actions.edit(goal, { layout: "timeline" })}>
      {begun ? "Continue the plan" : "Plan it"}
    </Button>
  );
}

const LANE_LABELS: Record<Lane, string> = { todo: "To do", doing: "Doing", done: "Done" };

/** The goal's tasks as To do / Doing / Done. Dragging a card to another lane
    changes its status (done_at follows, so the grid does too); each lane's
    quick add makes an unplanned task with that status. */
function GoalBoard({ goalId, items, today }: { goalId: string; items: Item[]; today: string }) {
  const { mutations: m } = useSync();
  const byLane = lanes(items, today);
  return (
    <Board
      groups={LANES.map((id) => ({ id, items: byLane[id] }))}
      itemLabel={(i) => i.title}
      onMove={(item, lane, prev, next) => void m.update("items", item.id, { ...laneMove(item, lane as Lane), sort_key: keyBetween(prev, next) })}
      renderItem={(item, { overlay }) => <ItemCard item={item} today={today} showPlace overlay={overlay} />}
    >
      {(list) => (
        <div className="mx-auto flex w-full max-w-5xl items-start gap-3 overflow-x-auto pb-2">
          {LANES.map((lane) => (
            <section key={lane} className="bg-muted/60 flex w-72 shrink-0 flex-col rounded-xl p-1 md:w-auto md:min-w-56 md:flex-1">
              <GroupHeader count={byLane[lane].length} className="px-[11px]">
                {LANE_LABELS[lane]}
              </GroupHeader>
              <div className="px-0.5">{list(lane)}</div>
              <QuickAdd place={INBOX} goalId={goalId} status={lane} placeholder="Add" />
            </section>
          ))}
        </div>
      )}
    </Board>
  );
}

const DAYS = [1, 2, 3, 4, 5, 6, 7] as const;
const daysLabel = (n: number) => (n === 7 ? "Every day" : `${n} ${n === 1 ? "day" : "days"} a week`);

/** The weekly aim as seven day squares: click one to aim for that many
    days. Aimed days are tinted in the goal's colour and fill solid as this
    week's days get done, so the control is also the week's progress.
    Native radios underneath: arrow keys and screen readers work as usual. */
function WeeklyAim({ goal, done }: { goal: Goal; done: number }) {
  const actions = useGoalActions();
  const [hover, setHover] = React.useState<number | null>(null);
  const shown = hover ?? goal.weekly_target;
  return (
    <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3" onMouseLeave={() => setHover(null)}>
      <legend className="sr-only">Weekly aim</legend>
      <span aria-hidden className="text-subtle w-full font-mono text-[11px] tracking-[0.06em] uppercase">
        Weekly aim
      </span>
      <div className={cn("flex gap-1", toneClass(goal))}>
        {DAYS.map((n) => (
          <label key={n} className="cursor-pointer" onMouseEnter={() => setHover(n)}>
            <input
              type="radio"
              name={`aim-${goal.id}`}
              value={n}
              checked={n === goal.weekly_target}
              onChange={() => actions.edit(goal, { weekly_target: n })}
              aria-label={daysLabel(n)}
              className="peer sr-only"
            />
            <span
              aria-hidden
              className={cn(
                "peer-focus-visible:ring-ring/60 block size-6 rounded-[2px] transition-colors duration-100 peer-focus-visible:ring-2",
                n <= done ? "bg-current" : n <= shown ? "bg-current/25" : "bg-foreground/[0.07] hover:bg-foreground/[0.12]",
              )}
            />
          </label>
        ))}
      </div>
      <span className={cn("text-[13px] tabular-nums", hover === null ? "text-muted-foreground" : "text-foreground")}>{daysLabel(shown)}</span>
    </fieldset>
  );
}

/** Steps that come back on their own; each copy lands in Today. */
function Routines({ goalId }: { goalId: string }) {
  const routines = useGoalRoutines(goalId);
  const actions = useRoutineActions();
  if (!routines) return null;
  return (
    <section>
      <GroupHeader count={routines.length} className="px-3">
        Routines
      </GroupHeader>
      {routines.map((r) => (
        <div key={r.id} className="group/routine flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-1.5 text-[14px]">
          <InlineName value={r.title} label="routine" maxLength={500} onSave={(t) => actions.rename(r, t)} className="min-w-0 flex-1" />
          <Schedule routine={r} label={`How often: ${r.title}`} onPick={(c) => actions.setCadence(r, c)} />
          <Button variant="ghost" size="icon-sm" aria-label={`Delete routine ${r.title}`} onClick={() => actions.remove(r)} className="text-subtle">
            <X />
          </Button>
        </div>
      ))}
      <AddNamed label="Add a routine" maxLength={500} className="px-3" onAdd={(title) => void actions.create({ title, goal_id: goalId })} />
    </section>
  );
}

function TaskList({ title, items, today }: { title: string; items: Item[]; today: string }) {
  return (
    <section>
      <GroupHeader count={items.length} className="px-3">
        {title}
      </GroupHeader>
      {items.map((i) => (
        <ItemRow key={i.id} item={i} today={today} showPlace density="minimal" />
      ))}
    </section>
  );
}

function GoalMenu({ goal, taskCount }: { goal: Goal; taskCount: number }) {
  const actions = useGoalActions();
  const router = useRouter();
  const plan = usePlan(goal.id)?.plan;
  const [confirming, setConfirming] = React.useState(false);
  const blocks = plan?.phases.flatMap((p) => p.blocks).filter((b) => !isCheckpoint(b)).length ?? 0;
  const gone = plan?.phases.length ? ` Its plan (${plural(plan.phases.length, "phase")}, ${plural(blocks, "block")}) is deleted too.` : "";
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label="Goal options" render={<Button variant="ghost" size="icon-sm" />}>
          <HugeiconsIcon icon={MoreHorizontalIcon} size={16} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Colour</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-40">
              {(Object.keys(TONES) as ToneKey[]).map((tone) => (
                <DropdownMenuItem key={tone} onClick={() => actions.edit(goal, { icon: tone })}>
                  <span aria-hidden className={cn("size-2 rounded-[1px] bg-current", TONES[tone].cls)} />
                  {TONES[tone].label}
                  {toneClass(goal) === TONES[tone].cls ? <Check className="ml-auto size-3.5" /> : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
            Delete goal
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Delete “{goal.name}”?</DialogTitle>
            <DialogDescription>
              {taskCount ? `Its ${plural(taskCount, "task")} will stay, no longer linked to a goal. Its routines stop and its progress grid is lost.` : "The goal and its routines will be deleted."}
              {gone}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirming(false);
                void actions.remove(goal);
                saveOutline(goal.id, { text: "", start: null });
                router.push("/goals");
              }}
            >
              Delete goal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
