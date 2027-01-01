import { describe, expect, it } from "vitest";
import { asType, draftCounts, indent, moveLine, readLine, readOutline, resize, setAlongside, tidy } from "./outline";

const TODAY = "2027-01-01";
const read = (text: string, start = "2027-01-04") => readOutline(text, start, "Goal", TODAY);
const spans = (text: string, start?: string) => read(text, start).rows.map((r) => (r.start ? `${r.start}..${r.end}` : null));
const errors = (text: string) => read(text).errors.map((e) => `${e.line}: ${e.message}`);

describe("a line", () => {
  const size = (s: string) => {
    const { title, length } = readLine(`\t${s}`);
    return [title, length && `${length.n}${length.unit}`];
  };

  it("ends with a length, in English or Ukrainian", () => {
    for (const [line, title, length] of [
      ["Words 3w", "Words", "3w"],
      ["Words, 2 weeks", "Words", "2w"],
      ["Words (1 week)", "Words", "1w"],
      ["Words – 10 days", "Words", "10d"],
      ["Words: ~2 weeks", "Words", "2w"],
      ["Words for 2 weeks", "Words", "2w"],
      ["Words 1-2 weeks", "Words", "2w"],
      ["Words - 1 month", "Words", "1mo"],
      ["Слова 2 тижні", "Слова", "2w"],
      ["Слова, 5 днів", "Слова", "5d"],
      ["Слова 1 міс", "Слова", "1mo"],
      ["Words 0w", "Words", "1w"],
    ])
      expect(size(line), line).toEqual([title, length]);
  });

  it("keeps a number that isn't a length", () => {
    for (const line of ["Run 5 km", "Swim 100 m", "Week 1", "3w", "Level B2w", "Check in every 2 weeks"]) expect(size(line), line).toEqual([line, null]);
  });

  it("can be a weekly habit", () => {
    for (const line of ["Talk, every week", "Talk weekly", "Talk (each week)", "Talk – щотижня"]) expect(readLine(line), line).toMatchObject({ type: "habit", title: "Talk" });
    for (const line of ["Weekly", "Review bi-weekly", "Plan biweekly"]) expect(readLine(line).type, line).not.toBe("habit");
  });

  it("has a kind only as a phase, before or after its length", () => {
    expect(readLine("Reading (parallel)")).toMatchObject({ title: "Reading", kind: "parallel" });
    expect(readLine("Reading (Optional) 3w")).toMatchObject({ title: "Reading", kind: "optional", length: { n: 3, unit: "w" } });
    expect(readLine("Читання 3 тижні (паралельно)")).toMatchObject({ title: "Читання", kind: "parallel", length: { n: 3, unit: "w" } });
    expect(readLine("Work (week 1)")).toMatchObject({ title: "Work (week 1)", kind: "main" });
    expect(readLine("\tFix it (optional)")).toMatchObject({ title: "Fix it (optional)", kind: "main" });
  });

  it("knows where its title is, for drawing", () => {
    const part = (s: string) => s.slice(readLine(s).from, readLine(s).to);
    expect(part("\tWords 3w")).toBe("Words");
    expect(part("\tCheckpoint: a test")).toBe("a test");
    expect(part("Reading (parallel)")).toBe("Reading");
    expect(part("\t2027-01-04..2027-01-17 Indexes")).toBe("Indexes");
  });
});

describe("dates", () => {
  it("follow each other, across phases", () => {
    expect(spans("A\n\tx 1w\n\ty 3w\nB\n\tz 2w\n\tw")).toEqual(["2027-01-04..2027-01-31", "2027-01-04..2027-01-10", "2027-01-11..2027-01-31", "2027-02-01..2027-02-21", "2027-02-01..2027-02-14", "2027-02-15..2027-02-21"]);
  });

  it("start a parallel phase with the one above it, and push nothing", () => {
    const p = read("A\n\tx 2w\nB\n\ty 2w\nS (parallel)\n\tz 8w\nC\n\tw");
    expect([p.rows[4].start, p.rows[6].start, p.end]).toEqual(["2027-01-18", "2027-02-01", "2027-03-14"]);
    expect(p.rows[5].side).toBe(true);
  });

  it("put a checkpoint on the last day of the block before it", () => {
    expect(spans("A\n\tx 1w\n\tCheckpoint: done\nB")).toEqual(["2027-01-04..2027-01-10", "2027-01-04..2027-01-10", "2027-01-10..2027-01-10", "2027-01-11..2027-01-17"]);
    expect(spans("A\n\tCheckpoint: first\n\tx")[1]).toBe("2027-01-04..2027-01-04");
  });

  it("take months by the calendar", () => {
    expect(read("A\n\tx 1 month", "2027-01-31").end).toBe("2027-02-27");
    expect(read("A\n\tx 1 month\n\ty 1 month", "2027-02-01").end).toBe("2027-03-31");
    expect(read("A\n\tx 1w", "2028-02-26").end).toBe("2028-03-03");
  });

  it("can be exact; what follows starts after them", () => {
    expect(spans("A\n\t2027-03-01..2027-03-10 x\n\ty\n\t2027-04-20 test\n\t2027-05-03 z 2w")).toEqual([
      "2027-03-01..2027-05-16",
      "2027-03-01..2027-03-10",
      "2027-03-11..2027-03-17",
      "2027-04-20..2027-04-20",
      "2027-05-03..2027-05-16",
    ]);
    for (const dash of ["–", "—", " – ", " - ", " .. ", "...", "…", " → ", "->", " to "]) expect(spans(`A\n\t2027-03-01${dash}2027-03-10 x`)[1], dash).toBe("2027-03-01..2027-03-10");
  });
});

describe("an outline", () => {
  it("becomes a plan", () => {
    const { draft } = read("Basics\n\tResult: a short trip\n\tKnots 2w\n\t\tGuide https://example.com\n\t\tslowly\n\tCheckpoint: tie five knots\nReading (parallel)\nRow, every week\n\teasy pace");
    expect(draft).toEqual({
      phases: [
        {
          name: "Basics",
          kind: "main",
          result: "a short trip",
          blocks: [
            { starts_on: "2027-01-04", ends_on: "2027-01-17", title: "Knots", notes: "slowly", sources: "Guide https://example.com" },
            { starts_on: null, ends_on: "2027-01-17", title: "Tie five knots", notes: "", sources: "" },
          ],
        },
        { name: "Reading", kind: "parallel", result: "", blocks: [{ starts_on: "2027-01-04", ends_on: "2027-01-10", title: "Reading", notes: "", sources: "" }] },
      ],
      habits: [{ title: "Row", starts_on: "2027-01-04", sources: "easy pace" }],
    });
    expect(draftCounts(draft)).toBe("2 phases, 2 blocks, 1 checkpoint, 1 weekly habit");
  });

  it("starts a phase named after the goal when the first line is indented", () => {
    expect(read("\tx 1w\n\ty").draft.phases).toMatchObject([{ name: "Goal", blocks: [{ title: "x" }, { title: "y" }] }]);
    expect(readOutline("\tx", "2027-01-04", "g".repeat(120), TODAY).errors).toEqual([]);
  });

  it("has one row for every line", () => {
    const text = "\nA\n\n\tx\n\t\nB 2w\n\tCheckpoint:\n";
    expect(read(text).rows.map((r) => r.type)).toEqual(["blank", "phase", "blank", "block", "blank", "phase", "blank", "blank"]);
  });

  it("knows a list without indents", () => {
    expect(read("a\nb\nc").flat).toBe(true);
    expect(read("a\nb\n\tc\nd").flat).toBe(false);
    expect(read("a\nb").flat).toBe(false);
  });

  it("is nothing when empty", () => {
    expect(read(" \n")).toMatchObject({ draft: { phases: [], habits: [] }, errors: [], end: null });
  });

  it("says which line is wrong, once", () => {
    expect(errors("A\n\tx 1w")).toEqual([]);
    expect(errors("A\n\t2027-02-30 x")).toEqual(["1: No such date: 2027-02-30"]);
    expect(errors("A\n\t2027-02-02..2027-02-01 x")).toEqual(["1: Ends before it starts"]);
    expect(errors("A\n\t2060-01-01 x")).toEqual(["1: Pick a date within 10 years"]);
    expect(errors("A\n\t2027-01-04..2027-1-17 x")).toEqual(["1: Write both dates like 2027-01-04..2027-01-17"]);
    expect(errors("A\n\t2027-01-04")).toEqual(["1: Needs a title"]);
    expect(errors("Row 2027, every week\n2027-02-30 Swim, every week")).toEqual(["1: No such date: 2027-02-30"]);
  });

  it("stops text the server would refuse", () => {
    const x = (n: number) => "x".repeat(n);
    expect(errors(`${x(120)}\n\t${x(500)}\n\t\t${x(20000)}`)).toEqual([]);
    expect(errors(`${x(121)}\n\tResult: ${x(2001)}\n\t${x(501)}\n\t\t${x(20001)}\n${x(501)}, every week`)).toEqual([
      "0: Too long (120 characters at most)",
      "1: Too long (2000 characters at most)",
      "2: Too long (500 characters at most)",
      "3: Too long (20000 characters at most)",
      "4: Too long (500 characters at most)",
    ]);
  });

  it("stops at ten years from today", () => {
    const p = read("A\n\tx 1w\n\ty 200 months\nB\n\tz 999 months");
    expect(p.errors.map((e) => e.line)).toEqual([2, 4]);
    expect(p.errors[0].message).toBe("Runs past 10 years. Make it shorter");
    expect(p.end).toBe("2037-01-01");
  });
});

describe("tidying a pasted list", () => {
  it("reads markdown", () => {
    expect(tidy("Hi:\n# T\n## One\n- **a** (1 week)\n  - https://x.y\n## Two\n1. b")).toBe("One\n\ta (1 week)\n\t\thttps://x.y\nTwo\n\tb");
    expect(tidy("**One**\n- a\n- [ ] b\n**Two:**\n- c")).toBe("One\n\ta\n\tb\nTwo\n\tc");
    expect(tidy("1. One\n   - a\n2. Two\n   - b")).toBe("One\n\ta\nTwo\n\tb");
  });

  it("keeps mixed lists under a heading on one level", () => {
    expect(tidy("## One\nWhat it is about\n1. a\n2. b\n- c\n  - https://x.y")).toBe("One\n\tWhat it is about\n\ta\n\tb\n\tc\n\t\thttps://x.y");
  });

  it("takes only the code block if there is one", () => {
    expect(tidy("Sure!\n```text\nA\n  b 1w\n    n\n```\nEnjoy")).toBe("A\n\tb 1w\n\t\tn");
  });

  it("reads tabs, Windows line ends and non-breaking spaces", () => {
    expect(tidy("\uFEFFOne\r\n\ta\u00a0b\r\n\t\tn\r\nTwo")).toBe("One\n\ta b\n\t\tn\nTwo");
  });

  it("leaves a flat list flat, and its own result alone", () => {
    expect(tidy("- a\n- b")).toBe("a\nb");
    const text = "A\n\tb 1w\n\t\tn\nC";
    expect(tidy(text)).toBe(text);
  });

  it("reads a plan with a date on every line", () => {
    const text = "# 1. Basics\nResult: a trip\n2027-03-08..2027-03-14 Knots\n  slowly\n2027-03-20 Test\n\n# Reading (parallel)\n\n* 2027-03-15 Long run\n  easy pace\n* Row";
    const { draft, errors } = read(tidy(text));
    expect(errors).toEqual([]);
    expect(draft.phases).toMatchObject([
      { name: "Basics", result: "a trip", blocks: [{ title: "Knots", starts_on: "2027-03-08", ends_on: "2027-03-14", notes: "slowly" }, { title: "Test", starts_on: null, ends_on: "2027-03-20" }] },
      { name: "Reading", kind: "parallel" },
    ]);
    expect(draft.habits).toMatchObject([{ title: "Long run", starts_on: "2027-03-15", sources: "easy pace" }, { title: "Row" }]);
  });
});

describe("moving a line", () => {
  const T = "A\n\tx\n\t\tnote\n\ty\nB\n\tz";
  const move = (text: string, i: number, dir: 1 | -1) => {
    const m = moveLine(text.split("\n"), i, dir);
    return m && [m.lines.join("\n"), m.line];
  };

  it("takes what is under it along", () => {
    expect(move(T, 1, 1)).toEqual(["A\n\ty\n\tx\n\t\tnote\nB\n\tz", 2]);
    expect(move(T, 3, -1)).toEqual(["A\n\ty\n\tx\n\t\tnote\nB\n\tz", 1]);
    expect(move(T, 0, 1)).toEqual(["B\n\tz\nA\n\tx\n\t\tnote\n\ty", 2]);
    expect(move(T, 4, -1)).toEqual(["B\n\tz\nA\n\tx\n\t\tnote\n\ty", 0]);
  });

  it("goes into the next phase, and back", () => {
    expect(move(T, 3, 1)).toEqual(["A\n\tx\n\t\tnote\nB\n\ty\n\tz", 4]);
    expect(move(T, 5, -1)).toEqual(["A\n\tx\n\t\tnote\n\ty\n\tz\nB", 4]);
    for (const [i, dir] of [[0, 1], [1, 1], [3, 1], [3, -1], [5, -1]] as const) {
      const m = moveLine(T.split("\n"), i, dir)!;
      expect(moveLine(m.lines, m.line, -dir as 1 | -1)!.lines.join("\n"), `${i} ${dir}`).toBe(T);
    }
  });

  it("stops at the ends, and steps over blank lines", () => {
    for (const [text, i, dir] of [[T, 0, -1], [T, 1, -1], [T, 4, 1], [T, 5, 1], ["", 0, 1], ["A\n", 1, 1]] as const) expect(move(text, i, dir), `${i} ${dir}`).toBeNull();
    expect(move("A\n\tx\n\nB", 0, 1)).toEqual(["B\nA\n\tx\n", 1]);
  });
});

describe("changing a line with a button", () => {
  it("keeps the title and the length", () => {
    expect(asType("Words 3w", "block").text).toBe("\tWords 3w");
    expect(asType("\tWords 3w", "phase").text).toBe("Words 3w");
    expect(asType("\tWords 3w", "checkpoint").text).toBe("\tCheckpoint: Words");
    expect(asType("\tCheckpoint: Words", "block").text).toBe("\tWords");
    expect(asType("\tWords 3w", "habit")).toEqual({ text: "\tWords, every week", caret: 6 });
    expect(asType("Talk, every week", "phase").text).toBe("Talk");
  });

  it("works on an empty line, before its title is typed", () => {
    for (const type of ["checkpoint", "habit"] as const) {
      const { text } = asType("", type);
      expect(readLine(text)).toMatchObject({ type, title: "" });
      expect(read(`A\n${text}`).rows[1].type).toBe("blank");
    }
    expect(asType("", "habit").caret).toBe(1);
  });

  it("makes it longer and shorter: days, then whole weeks", () => {
    const steps = (line: string, dir: 1 | -1, n: number) => Array.from({ length: n }, () => (line = resize(line, dir)));
    expect(steps("\tx 5d", 1, 4)).toEqual(["\tx 1w", "\tx 2w", "\tx 3w", "\tx 4w"]);
    expect(steps("\tx", -1, 5)).toEqual(["\tx 5d", "\tx 3d", "\tx 2d", "\tx 1d", "\tx 1d"]);
    expect(resize("\tx 1 month", 1)).toBe("\tx 5w");
    expect(resize("Reading 3w (parallel)", 1)).toBe("Reading 4w (parallel)");
  });

  it("puts a phase alongside the one above, and back", () => {
    expect(setAlongside("Reading 3w", true)).toBe("Reading 3w (parallel)");
    expect(setAlongside("Reading 3w (optional)", true)).toBe("Reading 3w (parallel)");
    expect(setAlongside("Reading 3w (parallel)", false)).toBe("Reading 3w");
  });

  it("indents and outdents one level", () => {
    expect(indent("a\n\tb", false)).toBe("\ta\n\t\tb");
    expect(indent("a\n\tb\n  c\n d", true)).toBe("a\nb\nc\nd");
  });
});
