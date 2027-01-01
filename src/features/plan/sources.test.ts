import { describe, expect, it } from "vitest";
import { escapePercent, parseSources } from "./sources";

const one = (s: string) => parseSources(s)[0];

describe("parseSources", () => {
  it("links the address and titles it with the rest of the line", () => {
    expect(one("Docker guide https://docs.docker.com/get-started/")).toEqual({ href: "https://docs.docker.com/get-started/", title: "Docker guide" });
    expect(one("https://example.com/a - the long version")).toEqual({ href: "https://example.com/a", title: "the long version" });
    expect(one("Docker guide: https://docs.docker.com/")).toEqual({ href: "https://docs.docker.com/", title: "Docker guide" });
  });

  it("names a bare address after its site", () => {
    expect(one("https://www.example.com/a/b")).toEqual({ href: "https://www.example.com/a/b", title: "example.com" });
  });

  it("keeps a line without an address as text", () => {
    expect(one("chapter 3 of the blue book")).toEqual({ href: null, title: "chapter 3 of the blue book" });
  });

  it("leaves brackets and punctuation around an address out of it", () => {
    expect(one("Docs (https://example.com/a).")).toEqual({ href: "https://example.com/a", title: "Docs" });
    expect(one("See https://example.com/a, part two")).toEqual({ href: "https://example.com/a", title: "See, part two" });
    expect(one("<https://example.com/a>").href).toBe("https://example.com/a");
    expect(one("https://en.wikipedia.org/wiki/Index_(database)").href).toBe("https://en.wikipedia.org/wiki/Index_(database)");
    expect(one("(https://en.wikipedia.org/wiki/Index_(database))").href).toBe("https://en.wikipedia.org/wiki/Index_(database)");
  });

  it("never links anything but http and https", () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "https://", "ftp://example.com"]) expect(one(bad)).toEqual({ href: null, title: bad });
  });

  it("skips blank lines, whatever the line ends", () => {
    expect(parseSources("\n a \r\n\n b \n").map((s) => s.title)).toEqual(["a", "b"]);
    expect(parseSources("")).toEqual([]);
  });
});

describe("escapePercent", () => {
  it("escapes only a % that starts no code", () => {
    expect(escapePercent("https://example.com/100%")).toBe("https://example.com/100%25");
    expect(escapePercent("https://example.com/5%zz/%d0%B0?q=%2")).toBe("https://example.com/5%25zz/%d0%B0?q=%252");
  });
});
