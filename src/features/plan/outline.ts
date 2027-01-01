import type { PhaseKind } from "@/db/enums";
import { addDays, addMonths } from "@/features/planner/periods";
import { dateLimits, datesError, plural, type Dates } from "./model";
import { parseSources } from "./sources";

/* A plan written as an indented list: a phase, its blocks under it, their
   links and notes under those. Lengths ("2w") turn into dates here, one thing
   after another. The format is in docs/superpowers/specs/2027-01-01-plan-outline-design.md. */

export type DraftBlock = Dates & { title: string; notes: string; sources: string };
export type Draft = {
  phases: Array<{ name: string; kind: PhaseKind; result: string; blocks: DraftBlock[] }>;
  habits: Array<{ title: string; starts_on: string; sources: string }>;
};

export type Length = { n: number; unit: "d" | "w" | "mo" };
export type LineType = "phase" | "block" | "checkpoint" | "habit" | "result";

/** One line on its own. */
export type Line = {
  type: LineType;
  title: string;
  depth: number;
  kind: PhaseKind;
  length: Length | null;
  /** Written out in the line: a block's start and end, or a single day. */
  dates: { from: string; to: string | null } | null;
  /** Where the title is in the line; the rest (marks, lengths) is drawn grey. */
  from: number;
  to: number;
};

/** A line in its plan. Notes belong to the block or habit above them. */
export type Row = Omit<Line, "type"> & {
  type: LineType | "note" | "blank";
  start: string | null;
  end: string | null;
  /** In a parallel phase. */
  side: boolean;
  /** A phase with nothing under it: it becomes its own only block. */
  alone: boolean;
};

export type Outline = {
  /** One for every line of the text. */
  rows: Row[];
  start: string;
  end: string | null;
  /** `line` counts from 0. */
  errors: Array<{ line: number; message: string }>;
  /** Three or more phases and nothing else: a list without indents. */
  flat: boolean;
  draft: Draft;
};

const WEEK: Length = { n: 1, unit: "w" };
const LIMITS = { name: 120, title: 500, result: 2000, notes: 20000, sources: 20000 };

const SEP = String.raw`[\s,:;(–—-]+`;
const CHECK_RE = /^(?:(?:checkpoint|milestone|чекпоінт|чекпойнт)\s*[:–—-]\s*|◇\s*)/i;
const RESULT_RE = /^(?:result|результат)\s*:\s*/i;
const KIND_RE = /\s*\((main|parallel|alongside|optional|паралельно|необов['’ʼ]язково)\)$/i;
const EVERY_RE = new RegExp(`${SEP}(?:every week|each week|weekly|щотижня|кожного тижня)\\)?$`, "i");
const LENGTH_RE = new RegExp(`${SEP}(?:for\\s+)?~?(\\d{1,3})(?:\\s*[-–—]\\s*(\\d{1,3}))?\\s*(d|days?|дн|день|дні|днів|w|wks?|weeks?|тиж|тиждень|тижні|тижнів|mo|months?|міс|місяць|місяці|місяців)\\.?\\)?$`, "i");

const DATE = String.raw`(\d{4}-\d{2}-\d{2})(?!\d)`;
const TO = String.raw`(?:\.{2,}|->|[…→–—-]|to\b)`;
const DATED_RE = new RegExp(`^${DATE}(?:\\s*${TO}\\s*${DATE})?\\s*`);
/** What a second date that couldn't be read leaves at the start of the title:
    an error, or a two-week block would quietly become a one-day checkpoint. */
const HALF_RANGE_RE = new RegExp(String.raw`^(?:${TO}\s*\d|\.{2,}|->|[…→]|\d{1,4}[-./]\d{1,2}[-./]\d)`);

const KINDS: Record<string, PhaseKind> = { main: "main", optional: "optional", "необов'язково": "optional" };
const unitOf = (word: string): Length["unit"] => (/^[dд]/i.test(word) ? "d" : /^[wт]/i.test(word) ? "w" : "mo");

/** A tab counts as two spaces. */
const depthOf = (line: string) => /^\s*/.exec(line)![0].replace(/\t/g, "  ").length;

export function readLine(raw: string): Line {
  const line: Line = { type: "block", title: raw.trim(), depth: depthOf(raw), kind: "main", length: null, dates: null, from: raw.length - raw.trimStart().length, to: raw.trimEnd().length };
  const start = (re: RegExp) => {
    const m = re.exec(line.title);
    if (m) line.title = line.title.slice(m[0].length);
    if (m) line.from += m[0].length;
    return m;
  };
  const end = (re: RegExp, unless?: RegExp) => {
    const m = re.exec(line.title);
    if (!m || unless?.test(line.title.slice(0, m.index))) return null;
    line.title = line.title.slice(0, m.index);
    line.to = line.from + line.title.length;
    return m;
  };
  const kind = () => {
    const m = line.depth ? null : end(KIND_RE);
    if (m) line.kind = KINDS[m[1].toLowerCase().replace(/[’ʼ]/, "'")] ?? "parallel";
    return m;
  };

  if (start(RESULT_RE)) return { ...line, type: "result" };
  const check = start(CHECK_RE);
  const dated = start(DATED_RE);
  if (dated) line.dates = { from: dated[1], to: dated[2] ?? null };
  if (check) return { ...line, type: "checkpoint", title: line.title.charAt(0).toUpperCase() + line.title.slice(1) };
  if (end(EVERY_RE, /(^|\s)bi$/i)) return { ...line, type: "habit" };
  const first = kind();
  const m = dated?.[2] ? null : end(LENGTH_RE, /(^|\s)(every|each|кожні)$/i);
  if (m) line.length = { n: Math.max(Number(m[1]), Number(m[2] ?? 0), 1), unit: unitOf(m[3]) };
  if (!first) kind();
  if (dated) line.type = dated[2] || m ? "block" : "checkpoint";
  else if (!line.depth) line.type = "phase";
  return line;
}

/** The day after something that starts on `start` and lasts `length`. */
function dayAfter(start: string, { n, unit }: Length): string {
  if (unit !== "mo") return addDays(start, unit === "w" ? n * 7 : n);
  const month = addMonths(start, n);
  const same = month.slice(0, 8) + start.slice(8);
  const last = addDays(addMonths(month, 1), -1);
  return same < last ? same : last; // from the 31st to a shorter month
}

const min = (a: string, b: string) => (a < b ? a : b);

/** The whole text with its dates. `goal` names the phase of blocks written
    before any phase. */
export function readOutline(text: string, start: string, goal: string, today: string): Outline {
  type Texts = { notes: string; sources: string };
  const rows: Row[] = [];
  const errors: Outline["errors"] = [];
  const phases: Array<{ row: Row | null; name: string; kind: PhaseKind; result: string; items: Array<Texts & { row: Row }> }> = [];
  const habits: Array<Texts & { row: Row }> = [];
  /** What deeper lines go to. */
  let under: (Texts & { depth: number; habit: boolean }) | null = null;

  const open = (name: string, row: Row | null) => {
    under = null;
    phases.push({ row, name, kind: row?.kind ?? "main", result: "", items: [] });
    return phases.at(-1)!;
  };
  const tooLong = (field: keyof typeof LIMITS, value: string) => (value.length > LIMITS[field] ? `Too long (${LIMITS[field]} characters at most)` : null);

  const add = (row: Row, raw: string): string | null => {
    if (!raw.trim()) {
      row.type = "blank";
      return null;
    }
    if (under && row.depth > under.depth) {
      const line = raw.trim();
      Object.assign(row, { type: "note", title: line, from: 0, to: raw.length });
      const field = under.habit || parseSources(line)[0].href ? "sources" : "notes";
      const before = under[field];
      under[field] = before ? `${before}\n${line}` : line;
      return tooLong(field, before) ? null : tooLong(field, under[field]); // once per field
    }
    const { type, title, dates } = row;
    if (!title && !dates) {
      row.type = "blank"; // "Checkpoint:", still being typed
      return null;
    }
    if (type === "phase") {
      open(title, row);
      return tooLong("name", title);
    }
    if (type === "result") {
      (phases.at(-1) ?? open(goal, null)).result = title;
      return tooLong("result", title);
    }
    // A checkpoint or a date at the very left still belongs to the phase above.
    const item = { row, notes: "", sources: "", depth: type === "habit" ? row.depth : Math.max(row.depth, 2), habit: type === "habit" };
    (type === "habit" ? habits : (phases.at(-1) ?? open(goal, null)).items).push(item);
    under = item;
    if (!dates) return tooLong("title", title);
    const error =
      (!dates.to && HALF_RANGE_RE.test(title) ? "Write both dates like 2027-01-04..2027-01-17" : null) ??
      datesError({ starts_on: dates.to && dates.from, ends_on: dates.to ?? dates.from }, today) ??
      (title ? tooLong("title", title) : "Needs a title");
    if (error) row.dates = null; // bad dates would spoil the ones after them
    return error;
  };

  text.split("\n").forEach((raw, line) => {
    const row: Row = { ...readLine(raw), start: null, end: null, side: false, alone: false };
    rows.push(row);
    const message = add(row, raw);
    if (message) errors.push({ line, message });
  });

  // One thing after another; a parallel phase starts with the phase above it.
  const { max } = dateLimits(today);
  let next = start;
  let above = start;
  for (const p of phases) {
    const side = p.kind === "parallel";
    if (!p.items.length && p.row) {
      p.row.alone = true;
      p.items.push({ row: p.row, notes: "", sources: "" });
    }
    let at = side ? above : next;
    let begun = false; // a checkpoint before any block is on the phase's first day
    for (const { row } of p.items) {
      row.side = side;
      if (row.type === "checkpoint") {
        row.start = row.end = row.dates ? (row.dates.to ?? row.dates.from) : begun ? addDays(at, -1) : at;
        continue;
      }
      begun = true;
      const from = row.dates?.from ?? at;
      at = row.dates?.to ? addDays(row.dates.to, 1) : dayAfter(from, row.length ?? WEEK);
      const end = addDays(at, -1);
      if (end > max) {
        errors.push({ line: rows.indexOf(row), message: "Runs past 10 years. Make it shorter" });
        at = max;
      }
      row.start = min(from, max);
      row.end = min(end, max);
    }
    const days = p.items.flatMap(({ row }) => [row.start!, row.end!]).sort();
    if (!days.length) days.push(at);
    if (p.row) Object.assign(p.row, { side, start: days[0], end: days.at(-1)! });
    if (side) continue;
    above = days[0];
    next = at;
  }
  errors.sort((a, b) => a.line - b.line);

  const days = phases.flatMap((p) => p.items.flatMap(({ row }) => [row.start!, row.end!])).sort();
  const first = days[0] ?? start;
  const end = days.at(-1) ?? null;
  for (const { row } of habits) Object.assign(row, { start: row.dates?.from ?? first, end });

  return {
    rows,
    start: first,
    end,
    errors,
    flat: phases.length > 2 && phases.every((p) => p.row?.alone),
    draft: {
      phases: phases.map((p) => ({
        name: p.name,
        kind: p.kind,
        result: p.result,
        blocks: p.items.map(({ row, notes, sources }) => ({ starts_on: row.type === "checkpoint" ? null : row.start, ends_on: row.end!, title: row.title, notes, sources })),
      })),
      habits: habits.map(({ row, sources }) => ({ title: row.title, starts_on: row.start!, sources })),
    },
  };
}

/** "7 phases, 34 blocks, 7 checkpoints, 2 weekly habits", without the zeros. */
export function draftCounts({ phases, habits }: Draft): string {
  const all = phases.flatMap((p) => p.blocks);
  const checkpoints = all.filter((b) => b.starts_on === null).length;
  const counts: Array<[number, string]> = [[phases.length, "phase"], [all.length - checkpoints, "block"], [checkpoints, "checkpoint"], [habits.length, "weekly habit"]];
  return counts.flatMap(([n, one]) => (n ? [plural(n, one)] : [])).join(", ");
}

/* Changing lines. One tab is one level. */

const short = (l: Length | null) => (l ? ` ${l.n}${l.unit}` : "");
const suffix = (kind: PhaseKind) => (kind === "main" ? "" : ` (${kind})`);

/** The line as something else. `caret` where it isn't the end. */
export function asType(raw: string, type: "phase" | "block" | "checkpoint" | "habit"): { text: string; caret?: number } {
  const { title, length } = readLine(raw);
  if (type === "phase") return { text: title + short(length) };
  if (type === "block") return { text: `\t${title}${short(length)}` };
  if (type === "checkpoint") return { text: `\tCheckpoint: ${title}` };
  return { text: `\t${title}, every week`, caret: title.length + 1 };
}

const DAYS = { d: 1, w: 7, mo: 28 };
const SIZES = [1, 2, 3, 5, ...Array.from({ length: 520 }, (_, i) => (i + 1) * 7)];

/** One step longer or shorter: single days, then whole weeks. */
export function resize(raw: string, dir: 1 | -1): string {
  const { title, length, kind, from } = readLine(raw);
  const { n, unit } = length ?? WEEK;
  const days = n * DAYS[unit];
  const to = (dir > 0 ? SIZES.find((d) => d > days) : SIZES.findLast((d) => d < days)) ?? days;
  return raw.slice(0, from) + title + short(to % 7 ? { n: to, unit: "d" } : { n: to / 7, unit: "w" }) + suffix(kind);
}

export function setAlongside(raw: string, on: boolean): string {
  const { title, length } = readLine(raw);
  return title + short(length) + suffix(on ? "parallel" : "main");
}

export const indent = (text: string, out: boolean) =>
  text
    .split("\n")
    .map((l) => (out ? l.replace(/^(\t| {1,2})/, "") : `\t${l}`))
    .join("\n");

/** Line `i` one place up or down, with what's indented under it. A block at
    the edge of its phase moves into the next one. Null where there's no room. */
export function moveLine(lines: string[], i: number, dir: 1 | -1): { lines: string[]; line: number } | null {
  if (!lines[i]?.trim()) return null;
  const depth = (k: number) => (lines[k].trim() ? depthOf(lines[k]) : Infinity); // a blank line stays with what's above it
  const after = (k: number) => {
    let end = k + 1;
    while (end < lines.length && depth(end) > depth(k)) end++;
    return end;
  };
  const own = depth(i);
  const end = after(i);
  let [a, b, c] = [i, end, end]; // lines a to b and b to c change places
  if (dir < 0) {
    a = i - 1;
    while (a >= 0 && depth(a) > own) a--;
    if (a < 0 || (own && !depth(a) && !a)) return null;
    b = i;
  } else {
    if (end >= lines.length) return null;
    c = own && depth(end) < own ? end + 1 : after(end);
  }
  return { lines: [...lines.slice(0, a), ...lines.slice(b, c), ...lines.slice(a, b), ...lines.slice(c)], line: dir < 0 ? a : a + c - b };
}

/** A pasted list (markdown, tabs, a chat's answer) as an outline. */
export function tidy(pasted: string): string {
  const clean = pasted.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ");
  const text = /```[^\n]*\n([\s\S]*?)```/.exec(clean)?.[1] ?? clean;
  const dated = /^\d{4}-\d{2}-\d{2}/m.test(text); // there, "* " is a weekly habit
  const headed = /^\s*#{1,6}\s/m.test(text);
  let lines = text
    .split("\n")
    .filter((l) => l.trim() && !/^\s*([-*_])\1{2,}\s*$/.test(l))
    .map((l) => {
      const heading = /^\s*(#{1,6})\s+(.*)$/.exec(l);
      const body = heading ? heading[2] : l.trim();
      const mark = /^(?:([-*•▪◦–])|\d{1,2}[.)])\s+/.exec(body);
      const habit = dated && l.startsWith("* ");
      const title = body.slice(mark?.[0].length ?? 0).replace(/^\[[ xX]\]\s+/, "").replace(/\*\*|__/g, "").replace(/:$/, "").trim();
      // Without headings, a name or a number can be the phase of the bullets
      // right under it, at the same indent.
      const at = depthOf(l) * 3 + (!mark || habit || headed ? 0 : mark[1] ? 2 : 1);
      return { level: heading?.[1].length ?? 0, at, title: habit ? `${title}, every week` : title };
    });
  const headings = lines.filter((l) => l.level);
  const top = Math.min(...headings.map((l) => l.level));
  // A single biggest heading over smaller ones is the document's title.
  if (headings.some((l) => l.level > top) && headings.filter((l) => l.level === top).length === 1) lines = lines.filter((l) => l.level !== top);
  // Above the first phase there's only an introduction.
  if (headed) lines = lines.slice(lines.findIndex((l) => l.level));
  let open: number[] = [];
  return lines
    .map((l) => {
      if (l.level) {
        open = [];
        return l.title;
      }
      while (open.length && open.at(-1)! > l.at) open.pop();
      if (open.at(-1) !== l.at) open.push(l.at);
      return "\t".repeat(Math.min(open.length - (headed ? 0 : 1), 2)) + l.title;
    })
    .join("\n");
}
