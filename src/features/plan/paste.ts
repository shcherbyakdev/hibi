import { PHASE_KINDS, type PhaseKind } from "@/db/enums";
import { datesError, plural, type Dates } from "./model";
import { parseSources } from "./sources";

export type DraftBlock = Dates & { title: string; notes: string; sources: string };
export type Draft = {
  phases: Array<{ name: string; kind: PhaseKind; result: string; blocks: DraftBlock[] }>;
  habits: Array<{ title: string; starts_on: string | null; sources: string }>;
  errors: Array<{ line: number; message: string }>;
};

const KIND_RE = new RegExp(`^(.*?)\\s*\\((${PHASE_KINDS.join("|")})\\)$`, "i");
const DATE = String.raw`(\d{4}-\d{2}-\d{2})(?!\d)`;
const TO = String.raw`(?:\.{2,}|->|[…→–—-]|to\b)`;
const DATED_RE = new RegExp(`^${DATE}(?:\\s*${TO}\\s*${DATE})?\\s*(.*)$`);
/** What a second date that couldn't be read leaves at the start of the title:
    an error, or a two-week block would quietly become a one-day checkpoint. */
const HALF_RANGE_RE = new RegExp(String.raw`^(?:${TO}\s*\d|\.{2,}|->|[…→]|\d{1,4}[-./]\d{1,2}[-./]\d)`);
const LIMITS = { name: 120, title: 500, result: 2000, notes: 20000, sources: 20000 };
const NO_PHASE = 'Add a phase above it first, like "# Name"';

/** Reads a plan written as text (the format is in the paste dialog and the
    spec). Lines it can't use are listed by number, with why; the lines
    indented under one are skipped rather than reported too. */
export function parsePlan(text: string, today: string): Draft {
  const draft: Draft = { phases: [], habits: [], errors: [] };
  /** What indented lines go to: a block, a habit, or a bad line. */
  let under: { notes?: string; sources?: string } | null = null;

  const read = (raw: string): string | null => {
    const line = raw.trim();
    const tooLong = (field: keyof typeof LIMITS, value: string) => (value.length > LIMITS[field] ? `Too long (${LIMITS[field]} characters at most)` : null);

    if (/^\s/.test(raw)) {
      if (!under) return "Nothing above to attach this to";
      const field = under.notes === undefined || parseSources(line)[0].href ? "sources" : "notes";
      if (under[field] === undefined) return null; // under a bad line
      const before = under[field]!;
      under[field] = before ? `${before}\n${line}` : line;
      return tooLong(field, before) ? null : tooLong(field, under[field]!); // once per field
    }

    under = {}; // until the line proves good
    const phase = draft.phases.at(-1);
    if (line.startsWith("#")) {
      const full = line.replace(/^#+\s*/, "");
      const [, name, kind] = KIND_RE.exec(full) ?? [null, full, "main"];
      under = null;
      draft.phases.push({ name, kind: kind.toLowerCase() as PhaseKind, result: "", blocks: [] });
      return name ? tooLong("name", name) : "Needs a title";
    }
    if (/^result:/i.test(line)) {
      if (!phase) return NO_PHASE;
      under = null;
      phase.result = line.slice("result:".length).trim();
      return tooLong("result", phase.result);
    }

    const habit = line.startsWith("*");
    const rest = habit ? line.slice(1).trim() : line;
    const dated = DATED_RE.exec(rest);
    if (!dated && !habit) return "Can't read this line";
    const [, from, to, title] = dated ?? [null, undefined, undefined, rest];
    const dates: Dates = to ? { starts_on: from!, ends_on: to } : { starts_on: null, ends_on: from ?? today };
    const error = (habit || phase ? null : NO_PHASE) ?? (from && !to && HALF_RANGE_RE.test(title!) ? "Write both dates like 2027-01-04..2027-01-17" : null) ?? datesError(dates, today) ?? (title ? tooLong("title", title) : "Needs a title");
    if (error) return error;
    if (habit) draft.habits.push({ title, starts_on: from ?? null, sources: "" });
    else phase!.blocks.push({ ...dates, title, notes: "", sources: "" });
    under = habit ? draft.habits.at(-1)! : phase!.blocks.at(-1)!;
    return null;
  };

  // Some editors start a file with an invisible byte-order mark.
  text.replace(/^\uFEFF/, "").split(/\r?\n/).forEach((raw, i) => {
    const message = raw.trim() ? read(raw.replace(/\s/g, " ")) : null;
    if (message) draft.errors.push({ line: i + 1, message });
  });
  return draft;
}

/** "7 phases, 34 blocks, 7 checkpoints, 2 weekly habits", without the zeros. */
export function draftCounts({ phases, habits }: Draft): string {
  const all = phases.flatMap((p) => p.blocks);
  const checkpoints = all.filter((b) => b.starts_on === null).length;
  const counts: Array<[number, string]> = [[phases.length, "phase"], [all.length - checkpoints, "block"], [checkpoints, "checkpoint"], [habits.length, "weekly habit"]];
  return counts.flatMap(([n, one]) => (n ? [plural(n, one)] : [])).join(", ");
}
