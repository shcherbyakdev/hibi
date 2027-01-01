import { describe, expect, it } from "vitest";
import { draftCounts, parsePlan } from "./paste";

const TODAY = "2027-01-01";
const EXAMPLE = `# 1. Databases
Result: a slow query fixed, with numbers before and after
2027-01-04..2027-01-17 Indexes
  8 hours over 2 weeks
  Use The Index, Luke https://use-the-index-luke.com/
2027-02-21 Explain someone else's query plan in 5 minutes

# Reading (parallel)
# Fine-tuning (optional)

* 2027-02-08 System design
  One problem out loud
`;
const errors = (text: string) => parsePlan(text, TODAY).errors;
const first = (line: string) => errors(`# Work\n${line}`)[0];

describe("parsePlan", () => {
  it("reads the example", () => {
    const d = parsePlan(EXAMPLE, TODAY);
    expect(d).toEqual({
      phases: [
        {
          name: "1. Databases",
          kind: "main",
          result: "a slow query fixed, with numbers before and after",
          blocks: [
            { starts_on: "2027-01-04", ends_on: "2027-01-17", title: "Indexes", notes: "8 hours over 2 weeks", sources: "Use The Index, Luke https://use-the-index-luke.com/" },
            { starts_on: null, ends_on: "2027-02-21", title: "Explain someone else's query plan in 5 minutes", notes: "", sources: "" },
          ],
        },
        { name: "Reading", kind: "parallel", result: "", blocks: [] },
        { name: "Fine-tuning", kind: "optional", result: "", blocks: [] },
      ],
      habits: [{ title: "System design", starts_on: "2027-02-08", sources: "One problem out loud" }],
      errors: [],
    });
    expect(draftCounts(d)).toBe("3 phases, 1 block, 1 checkpoint, 1 weekly habit");
  });

  it("reads text that went through an editor the same way", () => {
    const plain = parsePlan(EXAMPLE, TODAY);
    expect(parsePlan(EXAMPLE.replaceAll("\n", "\r\n"), TODAY)).toEqual(plain);
    expect(parsePlan(EXAMPLE.replaceAll("\n  ", "\n\t"), TODAY)).toEqual(plain);
    expect(parsePlan(EXAMPLE.replaceAll(" ", "\u00a0"), TODAY)).toEqual(plain);
    expect(parsePlan(`\uFEFF${EXAMPLE}`, TODAY)).toEqual(plain);
    for (const dash of ["–", "—", " – ", " - ", " .. ", "...", "…", " → ", "->", " to "]) expect(parsePlan(EXAMPLE.replace("..", dash), TODAY), dash).toEqual(plain);
  });

  it("takes the kind only from the three words", () => {
    expect(parsePlan("# Work (Parallel)\n# Work (week 1)\n# Work (main)", TODAY).phases.map((p) => [p.name, p.kind])).toEqual([["Work", "parallel"], ["Work (week 1)", "main"], ["Work", "main"]]);
  });

  it("joins several notes and sources", () => {
    const [b] = parsePlan("# Work\n2027-01-04 X\n  a\n  https://example.com/1\n  b\n  https://example.com/2", TODAY).phases[0].blocks;
    expect([b.notes, b.sources]).toEqual(["a\nb", "https://example.com/1\nhttps://example.com/2"]);
  });

  it("says what is wrong with a line", () => {
    expect(first("2027-02-30 X")).toEqual({ line: 2, message: "No such date: 2027-02-30" });
    expect(first("2027-02-02..2027-02-01 X").message).toBe("Ends before it starts");
    expect(first("2060-01-01 X").message).toBe("Pick a date within 10 years");
    expect(first("* 2027-02-30 X").message).toBe("No such date: 2027-02-30");
    for (const line of ["2027-01-04", "2027-01-04..2027-01-05", "*", "* 2027-01-04", "#", "# (parallel)"]) expect(first(line).message, line).toBe("Needs a title");
    for (const line of ["hello", "2027-1-4 X", "2027-01-041 X"]) expect(first(line).message, line).toBe("Can't read this line");
    expect(errors("2027-01-04 X")[0].message).toBe('Add a phase above it first, like "# Name"');
    expect(errors("Result: x")[0].message).toBe('Add a phase above it first, like "# Name"');
    expect(errors("  x")[0].message).toBe("Nothing above to attach this to");
    expect(errors("# Work\n  x")[0].message).toBe("Nothing above to attach this to");
  });

  it("doesn't take a range it can't read for a checkpoint", () => {
    const both = "Write both dates like 2027-01-04..2027-01-17";
    for (const end of ["..2027-1-17", " to 2027-1-17", " 2027-01-17", " – 17.01.2027", " to 17 Jan", " - 17 Jan", "..", "… ", "..next week"]) expect(first(`2027-01-04${end} Indexes`)?.message, end).toBe(both);
    for (const title of ["- Indexes", "to do: indexes", "24/7 rota", "3 mock talks", "2027 goals"]) expect(parsePlan(`# Work\n2027-01-04 ${title}`, TODAY).phases[0].blocks[0]?.title, title).toBe(title);
  });

  it("reports a bad line once, not the lines under it", () => {
    expect(errors("# Work\n\n2027-02-30 X\n  a note\n  https://example.com\n\nhello")).toEqual([
      { line: 3, message: "No such date: 2027-02-30" },
      { line: 7, message: "Can't read this line" },
    ]);
  });

  it("stops text the server would refuse, on the line that crosses the limit", () => {
    expect(first(`2027-01-04 ${"x".repeat(501)}`).message).toBe("Too long (500 characters at most)");
    expect(errors(`# ${"x".repeat(121)}`)).toEqual([{ line: 1, message: "Too long (120 characters at most)" }]);
    expect(first(`Result: ${"x".repeat(2001)}`).message).toBe("Too long (2000 characters at most)");
    expect(first(`* ${"x".repeat(501)}`).message).toBe("Too long (500 characters at most)");
    const half = `  ${"x".repeat(10000)}`;
    expect(errors(`# Work\n2027-01-04 X\n${half}\n${half}\n${half}`)).toEqual([{ line: 4, message: "Too long (20000 characters at most)" }]);
    expect(errors(`# Work\n2027-01-04 ${"x".repeat(500)}\n  ${"x".repeat(20000)}`)).toEqual([]);
  });

  it("reads nothing from nothing", () => {
    const d = parsePlan(" \n\n", TODAY);
    expect(d).toEqual({ phases: [], habits: [], errors: [] });
    expect(draftCounts(d)).toBe("");
  });
});
