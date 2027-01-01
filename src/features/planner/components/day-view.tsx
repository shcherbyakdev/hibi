"use client";

import { useState } from "react";
import type { Item } from "@/lib/sync/db";
import { useGoalBacklog, useInbox, useItemActions, usePlanned, useOverdue } from "@/features/items/use-items";
import { INBOX, placeId, type Place } from "@/features/items/model";
import { QuickAdd } from "@/features/items/components/quick-add";
import { ItemRow } from "@/features/items/components/item-row";
import { usePrefs } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import { useDayPlan } from "@/features/plan/use-plan";
import { FromPlan } from "@/features/plan/components/from-plan";
import { addDays, label, periodOf } from "../periods";
import { PICK_LABELS, pickSources, type PickSource } from "../pick";
import { DateNav } from "./date-nav";
import { GroupHeader, PlannerBoard } from "./planner-board";

export function DayView({ date, today, go }: { date: string; today: string; go: (d: string) => void }) {
  const place: Place = { plan_scope: "day", plan_date: date };
  const isToday = date === today;
  const planned = usePlanned("day", date);
  const plan = useDayPlan(date, today);
  // Overdue and "Pick for today" show on today only: it's where you plan from.
  const overdue = useOverdue(isToday ? today : null);
  const { weekStart } = usePrefs();
  const week = usePlanned("week", periodOf("week", today, weekStart));
  const month = usePlanned("month", periodOf("month", today));
  const goals = useGoalBacklog();
  const inbox = useInbox();
  const actions = useItemActions();
  const [chosen, setChosen] = useState<PickSource | null>(null);
  if (!planned || !plan || !overdue || !week || !month || !goals || !inbox) return null;

  // Steps show under their block, in "From your plan"; weekly habits too.
  const inPlan = new Set(plan.blocks.map((e) => e.block.id));
  const items = planned.filter((i) => !i.parent_id || !inPlan.has(i.parent_id));
  const sources = isToday ? pickSources({ week: week.filter((i) => !i.routine_id), month, goals, inbox }) : [];
  // The chosen source while it has tasks; otherwise the nearest one that does.
  const pick = sources.find((s) => s.source === chosen) ?? sources[0];
  const pickIds = new Set(pick?.items.map((i) => i.id));
  const toToday = (item: Item) => void actions.plan(item, place);
  // Dropping into the pick list moves the task to that source's place;
  // Goals isn't one place, so it only gives.
  const pickPlace: Record<PickSource, Place | null> = {
    inbox: INBOX,
    week: { plan_scope: "week", plan_date: periodOf("week", today, weekStart) },
    month: { plan_scope: "month", plan_date: periodOf("month", today) },
    goals: null,
  };
  const pickTo = pick && pickPlace[pick.source];
  const pickId = pickTo ? placeId(pickTo) : "pick";

  const groups = [
    ...(overdue.length ? [{ id: "overdue", items: overdue, noDrop: true }] : []),
    { id: placeId(place), items },
    ...(pick ? [{ id: pickId, items: pick.items, noDrop: !pickTo, unordered: true }] : []),
  ];
  const open = items.filter((i) => i.status !== "done" && i.status !== "dropped").length;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      {/* px-3: the heading lines up with the rows' checkboxes and labels. */}
      <div className="px-3">
        <DateNav title={isToday ? "Today" : label.weekdayLong(date)} sub={isToday ? `${label.weekdayLong(date)}, ${label.dayMonth(date)}` : label.dayMonth(date)} onPrev={() => go(addDays(date, -1))} onNext={() => go(addDays(date, 1))} onToday={() => go(today)} isCurrent={isToday} />
      </div>
      <PlannerBoard
        groups={groups}
        today={today}
        renderItem={(item, { overlay }) => {
          const picking = pickIds.has(item.id);
          return (
            <ItemRow
              item={item}
              today={today}
              overlay={overlay}
              density="minimal"
              onToday={picking ? () => toToday(item) : undefined}
              showPlace={!picking && (item.plan_scope !== "day" || item.plan_date !== date)}
            />
          );
        }}
      >
        {(list) => (
          <>
            {overdue.length ? (
              <section>
                <GroupHeader accent count={overdue.length} className="px-3">
                  Overdue
                </GroupHeader>
                {list("overdue")}
              </section>
            ) : null}
            <FromPlan plan={plan} date={date} today={today} />
            <section>
              <GroupHeader count={open} className="px-3">{open ? "To do" : items.length ? "All done" : inPlan.size ? "To do" : "Nothing planned"}</GroupHeader>
              {list(placeId(place))}
              <QuickAdd place={place} className="h-11 gap-3 px-3 text-[14px]" />
            </section>
            {pick ? (
              <section>
                {/* The sources sit in the header itself, styled as labels: no extra row, no popup. */}
                <div role="tablist" aria-label="Pick for today from" className="flex h-8 flex-wrap items-center gap-x-4 px-3 font-mono text-[11px] tracking-[0.06em] uppercase">
                  <span className="text-muted-foreground">Pick for today</span>
                  {sources.map((s) => (
                    <button
                      key={s.source}
                      type="button"
                      role="tab"
                      aria-selected={s === pick}
                      onClick={() => setChosen(s.source)}
                      className={cn("flex items-center gap-1.5 outline-none focus-visible:underline", s === pick ? "text-foreground" : "text-subtle hover:text-muted-foreground")}
                    >
                      {PICK_LABELS[s.source]}
                      <span className="text-subtle tabular-nums">{s.items.length}</span>
                    </button>
                  ))}
                </div>
                {list(pickId)}
              </section>
            ) : null}
          </>
        )}
      </PlannerBoard>
    </div>
  );
}
