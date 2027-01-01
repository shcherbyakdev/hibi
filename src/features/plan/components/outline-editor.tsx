"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import type { Goal } from "@/lib/sync/db";
import { usePrefs } from "@/lib/prefs";
import { toneClass } from "@/lib/tone";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SEGMENTED_NAV_CLASS, segmentedItemClass } from "@/components/ui/segmented";
import { addDays, daysBetween, label, startOfWeek } from "@/features/planner/periods";
import { dateLimits, datesError, plural, rangeLabel } from "../model";
import { asType, draftCounts, indent, moveLine, readLine, readOutline, resize, setAlongside, tidy, type Length, type Outline, type Row } from "../outline";
import { loadOutline, saveOutline } from "../outline-store";
import { at, fewTicks, monthsAround, type Range } from "../scale";
import { usePlanActions } from "../use-plan";

const EXAMPLE = `Basics
	Sounds and spelling 1w
	First 500 words 3w
	Checkpoint: introduce myself for two minutes
Conversation
	Small talk 2w
	Order, ask, complain 4w
	Checkpoint: order dinner without English
Listening (parallel)
	Slow news podcast 3w
	One film without subtitles 2w
Talk to a tutor, every week`;
const PLACEHOLDER = `Basics
	Sounds and spelling 1w
	First 500 words 3w
Conversation
	Small talk 2w`;

const TYPES = [["phase", "Phase"], ["block", "Block"], ["checkpoint", "Checkpoint"], ["habit", "Every week"]] as const;
const TYPE_NAMES = { phase: "Phase", block: "Block", checkpoint: "Checkpoint", habit: "Weekly habit", result: "Result", note: "Note", blank: "" };
const lengthLabel = ({ n, unit }: Length) => plural(n, { d: "day", w: "week", mo: "month" }[unit]);

/** The text and its drawn copy must wrap in the same places: one set of type
    styles for both. Bold would change the widths, so phases get a stroke. */
const TYPE = "text-[15px] leading-(--row) whitespace-pre-wrap break-words [tab-size:24px] pointer-coarse:text-base";
/** Wide, the dates and bars are a column beside the text. The lines themselves
    are flex: as a grid, WebKit keeps their old heights when the window grows. */
const COLUMNS = "grid grid-cols-[42%_1fr]";
const DATES = "w-34 shrink-0 pl-4";

/** What a goal without a plan shows in Graph and Timeline: write the steps as
    an indented list (outline.ts), and the dates and bars draw themselves
    beside each line. */
export function OutlineEditor({ goal, today, name, wide, focus, onCreated, onUndone }: { goal: Goal; today: string; name: React.ReactNode; wide: boolean; focus: boolean; onCreated: () => void; onUndone: () => void }) {
  const { weekStart } = usePrefs();
  const actions = usePlanActions();
  const [saved] = React.useState(() => loadOutline(goal.id));
  const [text, setText] = React.useState(saved.text);
  const [picked, setPicked] = React.useState(saved.start);
  const [caretLine, setCaretLine] = React.useState(0);
  const [saving, setSaving] = React.useState(false);
  const [prompt, setPrompt] = React.useState<string | null>(null);
  const area = React.useRef<HTMLTextAreaElement>(null);
  const sheet = React.useRef<HTMLDivElement>(null);
  const types = React.useRef<HTMLDivElement>(null);
  const id = React.useId();

  const start = picked ?? startOfWeek(addDays(today, 6), weekStart);
  const plan = React.useMemo(() => readOutline(text, start, goal.name, today), [text, start, goal.name, today]);
  const lines = text.split("\n");
  const line = Math.min(caretLine, lines.length - 1); // ⌘Z can shorten the text
  const empty = !text.trim();

  const follow = React.useCallback(() => {
    const el = area.current!;
    setCaretLine(el.value.slice(0, el.selectionStart).split("\n").length - 1);
  }, []);
  // Not onSelect: React's misses a caret moved without a key or a mouse, as
  // phones do it.
  React.useEffect(() => {
    const moved = () => document.activeElement === area.current && follow();
    document.addEventListener("selectionchange", moved);
    return () => document.removeEventListener("selectionchange", moved);
  }, [follow]);
  React.useEffect(() => saveOutline(goal.id, { text, start: picked }), [goal.id, text, picked]);
  // After "Plan it" the button that had the focus is gone; on a tab, it isn't.
  React.useEffect(() => {
    if (focus || document.activeElement === document.body) area.current?.focus();
  }, [focus]);
  // Under the sticky bars is out of sight too: the rows' scroll margins say so.
  React.useEffect(() => {
    if (document.activeElement === area.current) sheet.current?.querySelector(`[data-line="${line}"]`)?.scrollIntoView({ block: "nearest" });
  }, [line]);

  /** Types into the text the way a person would, so ⌘Z takes it back. */
  const put = (from: number, to: number, s: string, caret = from + s.length) => {
    const el = area.current!;
    el.focus();
    el.setSelectionRange(from, to);
    if ((from !== to || s) && !document.execCommand(s ? "insertText" : "delete", false, s)) {
      el.setRangeText(s, from, to, "end");
      setText(el.value);
    }
    el.setSelectionRange(caret, caret);
    follow();
  };
  /** Where the line with the caret starts and ends. */
  const bounds = () => {
    const el = area.current!;
    const from = el.value.slice(0, el.selectionStart).lastIndexOf("\n") + 1;
    const end = el.value.indexOf("\n", from);
    return [from, end < 0 ? el.value.length : end] as const;
  };
  const change = (to: (raw: string) => { text: string; caret?: number }) => {
    const [from, end] = bounds();
    const next = to(area.current!.value.slice(from, end));
    put(from, end, next.text, from + (next.caret ?? next.text.length));
  };
  const goTo = (n: number) => {
    const caret = lines.slice(0, n + 1).join("\n").length;
    area.current!.focus();
    area.current!.setSelectionRange(caret, caret);
    follow();
  };
  const move = (dir: 1 | -1) => {
    const moved = moveLine(lines, line, dir);
    if (!moved) return;
    const offset = (n: number) => moved.lines.slice(0, n).join("\n").length + (n ? 1 : 0);
    put(0, text.length, moved.lines.join("\n"), offset(moved.line) + area.current!.selectionStart - bounds()[0]);
  };
  const insert = (pasted: string) => {
    const [from, end] = bounds();
    const { value, selectionStart: a, selectionEnd: b } = area.current!;
    if (!value.slice(from, end).trim()) put(from, Math.max(b, end), tidy(pasted));
    else put(a, b, (a === b && a === end ? "\n" : "") + tidy(pasted)); // a list starts on its own line
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    const { value, selectionStart: a, selectionEnd: b } = e.currentTarget;
    const [from, end] = bounds();
    const raw = value.slice(from, end);
    const space = /^\s*/.exec(raw)![0];
    if (e.key === "Escape") {
      const find = (s: string) => types.current?.querySelector<HTMLElement>(s);
      (find("[aria-pressed=true]") ?? find("button"))?.focus();
    } else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) move(e.key === "ArrowUp" ? -1 : 1);
    else if (e.key === "Tab" && !empty) {
      const after = value.indexOf("\n", b);
      const last = after < 0 ? value.length : after;
      const was = value.slice(from, last);
      const now = indent(was, e.shiftKey);
      if (now !== was) put(from, last, now, last > end ? from + now.length : Math.max(from, a + now.length - was.length));
    } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void create();
    else if (e.key === "Enter" && !e.shiftKey) {
      // On an empty line it steps back out; after a phase, in.
      if (!raw.trim() && space) put(from, end, indent(space, true));
      else put(a, b, "\n" + (a < from + space.length ? "" : a === end && plan.rows[line].type === "phase" ? "\t" : space));
    } else return;
    e.preventDefault();
  };

  const create = async () => {
    if (saving) return;
    if (plan.errors.length) return goTo(plan.errors[0].line);
    if (!plan.draft.phases.length) {
      area.current!.focus();
      return void toast("Write at least one phase first");
    }
    setSaving(true);
    try {
      const undo = await actions.create(goal.id, plan.draft);
      if (undo) {
        saveOutline(goal.id, { text: "", start: null });
        onCreated();
        const back = async () => {
          saveOutline(goal.id, { text, start: picked }); // before the plan goes: this screen reads it
          try {
            await undo();
            onUndone();
          } catch {
            toast.error("Couldn't undo it");
          }
        };
        return void toast("Plan created", { action: { label: "Undo", onClick: () => void back() } });
      }
      toast.error("This goal already has a plan");
    } catch {
      toast.error("Couldn't create the plan"); // nothing was written; the text is still here
    }
    setSaving(false);
  };

  const ask = async () => {
    const words = aiPrompt(goal.name, start);
    try {
      await navigator.clipboard.writeText(words);
      toast("Prompt copied. Paste it into an AI chat, then paste the answer here.");
    } catch {
      setPrompt(words);
    }
  };
  const startOver = () => {
    put(0, text.length, "");
    toast("Outline cleared", { action: { label: "Undo", onClick: () => (area.current ? put(0, area.current.value.length, text) : saveOutline(goal.id, { text, start: picked })) } });
  };

  const row = plan.rows[line];
  const type = row.type === "blank" ? readLine(lines[line]).type : row.type;
  const length = (row.type === "block" && !row.dates?.to) || row.alone ? (row.length ?? { n: 1, unit: "w" as const }) : null;
  const under = plan.rows.slice(0, line).some((r) => r.type !== "blank" && r.type !== "habit" && r.type !== "note");
  const [error, ...more] = plan.errors;
  const wrong = new Set(plan.errors.map((e) => e.line));
  const range = plan.end ? monthsAround(plan.start, plan.end) : null;
  const ticks = range && wide ? fewTicks(range) : [];
  const said = plan.errors.find((e) => e.line === line)?.message ?? [TYPE_NAMES[row.type], length && lengthLabel(length), row.start && when(row)].filter(Boolean).join(", ");

  return (
    <div className={cn("-mx-6 -mb-6 flex flex-1 flex-col", wide ? "min-h-0 [--row:32px]" : "[--row:44px]")}>
      <div className={cn("flex justify-between gap-4 px-6 pb-4", wide ? "items-end" : "items-start")}>
        <div className="flex min-w-0 flex-col gap-1.5">
          {name}
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
            <StartDate value={start} today={today} onPick={setPicked} />
            {plan.end && !error ? <span>{endLabel(plan)}</span> : null}
          </div>
        </div>
        <Button disabled={saving} onClick={() => void create()} className="pointer-coarse:h-11">
          Create plan
        </Button>
      </div>

      <div
        // Pressing a button here keeps the caret, and a phone's keyboard.
        onPointerDown={(e) => (e.target as Element).closest("button") && e.preventDefault()}
        className={cn("bg-background flex flex-wrap items-center gap-x-4 gap-y-2 border-y py-2 text-[13px]", wide ? "px-6" : "sticky -top-6 z-3 px-4")} // -top-6: past the page's padding
      >
        {wide ? <span className="text-subtle">This line</span> : null}
        <div ref={types} role="group" aria-label="This line is a" className={cn(SEGMENTED_NAV_CLASS, !wide && "w-full")}>
          {TYPES.map(([value, words]) => (
            <button
              key={value}
              type="button"
              aria-pressed={type === value}
              onClick={() => (type === value ? area.current!.focus() : change((raw) => asType(raw, value)))}
              className={segmentedItemClass(type === value, cn("whitespace-nowrap pointer-coarse:h-11", !wide && "flex-1 justify-center px-1"))}
            >
              {words}
            </button>
          ))}
        </div>
        <div className={cn("flex min-h-7 items-center gap-x-4 pointer-coarse:min-h-11", !wide && "w-full flex-wrap gap-x-2")}>
          {length ? (
            <div role="group" aria-label="Length" className="flex items-center">
              <BarButton label="Shorter" disabled={length.n === 1 && length.unit === "d"} onClick={() => change((raw) => ({ text: resize(raw, -1) }))}>
                <Minus />
              </BarButton>
              <span className={cn("text-center tabular-nums", wide ? "min-w-18" : "min-w-9")}>{wide ? lengthLabel(length) : `${length.n}${length.unit}`}</span>
              <BarButton label="Longer" onClick={() => change((raw) => ({ text: resize(raw, 1) }))}>
                <Plus />
              </BarButton>
            </div>
          ) : null}
          <div role="group" aria-label="Move this line" className="flex items-center gap-1">
            <BarButton label="Move up" hint="Alt+↑" disabled={!moveLine(lines, line, -1)} onClick={() => move(-1)}>
              <ArrowUp />
            </BarButton>
            <BarButton label="Move down" hint="Alt+↓" disabled={!moveLine(lines, line, 1)} onClick={() => move(1)}>
              <ArrowDown />
            </BarButton>
          </div>
          {row.type === "phase" && under ? (
            <label className="flex items-center gap-2 pointer-coarse:min-h-11">
              <Checkbox checked={row.kind === "parallel"} onCheckedChange={(on) => change((raw) => ({ text: setAlongside(raw, on) }))} />
              Alongside the phase above
            </label>
          ) : null}
          {wide || !row.start || (row.type === "phase" && under) ? null : <span className="text-subtle ml-auto text-xs tabular-nums">{when(row)}</span>}
        </div>
      </div>

      <div className={cn("relative flex flex-1 flex-col", wide && "min-h-72 overflow-y-auto")}>
        {wide ? (
          <div className={cn(COLUMNS, "bg-background text-subtle sticky top-0 z-2 h-8 shrink-0 items-center border-b text-xs")}>
            <span id={`${id}-help`} className="truncate pl-6">
              {HELP}
            </span>
            <div aria-hidden className="flex h-full">
              <span className={DATES} />
              <div className="relative mr-3.5 flex-1 font-mono text-[11px] uppercase">
                {ticks.map((t) => (
                  <span key={t.date} className="absolute bottom-1.5 pl-1.5 whitespace-nowrap" style={{ left: `${at(range!, t.date) * 100}%` }}>
                    {t.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <span id={`${id}-help`} className="sr-only">
            {HELP}
          </span>
        )}

        <div ref={sheet} className={cn("group/sheet relative shrink-0", empty ? "min-h-[calc(var(--row)*5+12px)]" : cn("flex-1 pb-12", !wide && "min-h-[45dvh]"))}>
          {wide ? (
            <div aria-hidden className={cn(COLUMNS, "absolute inset-0")}>
              <span />
              <div className="flex border-l">
                <span className={DATES} />
                <div className="relative mr-3.5 flex-1">
                  {ticks.map((t) => (
                    <i key={t.date} className="bg-border absolute inset-y-0 w-px" style={{ left: `${at(range!, t.date) * 100}%` }} />
                  ))}
                </div>
              </div>
            </div>
          ) : null}
          {plan.rows.map((r, i) => (
            <div
              key={i}
              aria-hidden
              data-line={i}
              className={cn(
                "relative",
                wide ? "flex scroll-mt-8" : "scroll-mt-36",
                i === line && "bg-brand/7 dark:bg-brand/14 shadow-[inset_3px_0_var(--subtle)] group-has-[textarea:focus]/sheet:shadow-[inset_3px_0_var(--brand)]",
              )}
            >
              <div
                className={cn(
                  TYPE,
                  "text-muted-foreground min-h-(--row) min-w-0 pl-6",
                  wide ? "w-[42%] shrink-0 pr-3" : "pr-6",
                  r.type === "phase" && "text-foreground [-webkit-text-stroke:0.35px_currentColor]",
                  r.type === "note" && "text-subtle",
                  wrong.has(i) && "decoration-destructive underline decoration-wavy underline-offset-4",
                )}
              >
                <Grey>{lines[i].slice(0, r.from)}</Grey>
                {lines[i].slice(r.from, r.to)}
                <Grey>{lines[i].slice(r.to)}</Grey>
              </div>
              {empty ? null : (
                <div onClick={() => goTo(i)} className={wide ? "flex min-w-0 flex-1 items-center" : "pointer-events-none absolute inset-x-6 bottom-0"}>
                  {wide ? <span className={cn(DATES, "text-subtle text-xs whitespace-nowrap tabular-nums")}>{when(r)}</span> : null}
                  <div className={cn("relative forced-color-adjust-none", toneClass(goal), wide ? "mr-3.5 flex-1 self-stretch" : "h-2.5")}>{range && r.start && r.end ? <Mark row={r} range={range} wide={wide} /> : null}</div>
                </div>
              )}
            </div>
          ))}
          <textarea
            ref={area}
            value={text}
            placeholder={PLACEHOLDER}
            aria-label="Plan outline"
            aria-describedby={`${id}-help ${id}-error`}
            aria-invalid={!!error}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => {
              setText(e.target.value);
              follow();
            }}
            onKeyDown={onKeyDown}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData("text/plain");
              if (!pasted.trim().includes("\n")) return;
              e.preventDefault();
              insert(pasted);
            }}
            className={cn(TYPE, "caret-foreground placeholder:text-subtle absolute inset-y-0 left-0 h-full resize-none overflow-hidden bg-transparent pl-6 text-transparent outline-none", wide ? "w-[42%] pr-3" : "w-full pr-6")}
          />
        </div>

        {empty ? (
          <div className="text-muted-foreground flex max-w-lg flex-col gap-3 px-6 pt-2 pb-8 text-[14px]">
            <p>Type your phases and what you&apos;ll do in each, or paste a list you already have. Not sure where to start? Ask an AI, then paste its answer here.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="text-foreground pointer-coarse:h-11" onClick={() => void ask()}>
                Copy a prompt for AI
              </Button>
              <Button variant="outline" className="text-foreground pointer-coarse:h-11" onClick={() => insert(EXAMPLE)}>
                Use the example
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {empty ? null : (
        <div className={cn("text-muted-foreground flex items-center justify-between gap-x-4 gap-y-2 border-t px-6 py-2 text-[13px]", plan.flat && "flex-wrap")}>
          {error ? (
            <button type="button" id={`${id}-error`} onClick={() => goTo(error.line)} className="text-destructive focus-visible:ring-ring/40 rounded-md text-left underline underline-offset-3 outline-none pointer-coarse:min-h-11 focus-visible:ring-2">
              Line {error.line + 1}: {error.message}
              {more.length ? `, and ${plural(more.length, "more line")}` : ""}
            </button>
          ) : (
            <span>{plan.flat ? "Every line is its own phase." : draftCounts(plan.draft)}</span>
          )}
          <div className="ml-auto flex shrink-0 gap-2">
            {plan.flat ? (
              <Button variant="outline" size="sm" className="text-foreground pointer-coarse:h-11" onClick={() => put(0, text.length, `Steps\n${indent(lines.filter((l) => l.trim()).join("\n"), false)}`)}>
                Put them all in one phase
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" className="pointer-coarse:h-11" onClick={startOver}>
              Start over
            </Button>
          </div>
        </div>
      )}

      <p role="status" className="sr-only">
        {useLater(said)}
      </p>
      <Dialog open={prompt !== null} onOpenChange={(open) => !open && setPrompt(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>A prompt for AI</DialogTitle>
            <DialogDescription>Copy this into an AI chat, then paste the answer into the outline.</DialogDescription>
          </DialogHeader>
          <textarea readOnly autoFocus value={prompt ?? ""} aria-label="Prompt" onFocus={(e) => e.target.select()} className="bg-card focus-visible:ring-ring/40 h-72 w-full resize-none rounded-lg border px-3 py-2 text-[13px] leading-5 outline-none focus-visible:ring-2" />
          <DialogFooter>
            <Button onClick={() => setPrompt(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const HELP = "Enter adds a line, Tab indents it, Esc leaves the text";
const Grey = ({ children }: { children: string }) => <span className="text-subtle [-webkit-text-stroke:0]">{children}</span>;

function BarButton({ label: words, hint, ...props }: { label: string; hint?: string } & React.ComponentProps<typeof Button>) {
  return <Button variant="outline" size="icon-sm" aria-label={words} title={hint ? `${words} (${hint})` : words} className="pointer-coarse:size-11" {...props} />;
}

/** Keeps the last whole date: typing one passes through others that aren't. */
function StartDate({ value, today, onPick }: { value: string; today: string; onPick: (date: string) => void }) {
  const [typed, setTyped] = React.useState<string | null>(null);
  return (
    <label className="flex items-center gap-2">
      Starts
      <input
        type="date"
        value={typed ?? value}
        {...dateLimits(today)}
        onChange={(e) => {
          setTyped(e.target.value);
          if (!datesError({ starts_on: null, ends_on: e.target.value }, today)) onPick(e.target.value);
        }}
        onBlur={() => setTyped(null)}
        className="bg-card text-foreground focus-visible:ring-ring/40 h-7 rounded-lg border px-2 text-[13px] outline-none pointer-coarse:h-11 pointer-coarse:text-base focus-visible:ring-2"
      />
    </label>
  );
}

/** A line's bar, diamond or dots, the same marks as on the timeline. */
function Mark({ row, range, wide }: { row: Row; range: Range; wide: boolean }) {
  const place = wide ? "absolute top-1/2 -translate-y-1/2" : "absolute bottom-1";
  const left = at(range, row.start!);
  const end = at(range, addDays(row.end!, 1));
  if (row.type === "habit") {
    const step = 7 * Math.ceil(daysBetween(row.start!, row.end!) / 7 / 60); // enough to read as "every week"
    const weeks = Array.from({ length: Math.ceil(((end - left) * range.days) / (step || 7)) }, (_, i) => left + (i * (step || 7)) / range.days);
    return weeks.map((x) => <i key={x} className={cn(place, "bg-foreground/50 size-1 rounded-full")} style={{ left: `${x * 100}%` }} />);
  }
  if (row.type === "checkpoint") return <i className={cn(place, "border-brand bg-background size-2.5 -translate-x-1/2 rotate-45 border-2", !wide && "bottom-0.5")} style={{ left: `${end * 100}%` }} />;
  const style = { left: `${left * 100}%`, width: `${(end - left) * 100}%` };
  if (row.type === "phase" && !row.alone) return <i className={cn(place, row.side ? "border-foreground/50 border-t-2 border-dashed" : cn("bg-foreground/50", wide ? "h-1" : "h-0.5"))} style={style} />;
  return <i className={cn(place, "min-w-1 rounded-[2px]", wide ? "h-3.5" : "h-1.5", row.side ? "border-[1.5px] border-current bg-current/20" : "bg-current")} style={style} />;
}

function when({ type, start, end }: Row): string {
  if (type === "habit") return "every week";
  if (type === "note" || type === "result") return type;
  if (!start || !end) return "";
  // Almost a year or more, a day and month could be either year's.
  return daysBetween(start, end) > 330 ? `${label.monthShort(start)} ${label.year(start)} – ${label.monthShort(end)} ${label.year(end)}` : rangeLabel(start, end);
}

function endLabel({ start, end }: Outline): string {
  const days = daysBetween(start, end!) + 1;
  const year = label.year(start) === label.year(end!) ? "" : ` ${label.year(end!)}`;
  return `Ends ${label.dayShort(end!)}${year} (${days < 7 ? plural(days, "day") : plural(Math.round(days / 7), "week")})`;
}

/** The text once it has stood still: a screen reader hears about the line when
    typing pauses, not at every key. */
function useLater(text: string): string {
  const [later, setLater] = React.useState("");
  React.useEffect(() => {
    const t = setTimeout(() => setLater(text), 800);
    return () => clearTimeout(t);
  }, [text]);
  return later;
}

const aiPrompt = (goal: string, start: string) => `Help me plan this goal: ${goal}
I start on ${label.dayMonth(start)} ${label.year(start)}.

First ask me up to 3 short questions: where I am now, how much time I have each week, and any deadline. When I've answered, write the plan in a code block, in exactly this format:

Phase name
  First thing to do 1w
  Next thing to do 3w
    https://a-link-that-helps
  Checkpoint: how I'll know this phase is done
Side phase, done at the same time as the one above (parallel)
  Thing to do 4w
Small thing to repeat, every week

Rules:
- Indent with 2 spaces, as above.
- 3 to 7 phases. One line per task, up to 8 words.
- End each task with a length in days (d) or weeks (w).
- Write names in the language I answer in, but keep "Checkpoint:", "(parallel)" and "every week" in English.
- Put nothing but the plan in the code block.`;
