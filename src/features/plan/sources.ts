export type Source = { href: string | null; title: string };

const URL_RE = /https?:\/\/[^\s<>]+/i;
const count = (s: string, c: string) => s.split(c).length - 1;

/** Cut what belongs to the sentence, not the address: closing punctuation,
    and a bracket that was opened before it ("Docs (https://…)."). */
function trimAddress(raw: string): string {
  let s = raw;
  for (;;) {
    const last = s.at(-1)!;
    if (/[.,;:!?'"»”]/.test(last) || (last === ")" && count(s, ")") > count(s, "(")) || (last === "]" && count(s, "]") > count(s, "["))) s = s.slice(0, -1);
    else return s;
  }
}

/** One source per line: the first http(s) address becomes the link and the
    rest of the line its title. Nothing else is ever clickable. */
export function parseSources(text: string): Source[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const match = URL_RE.exec(line);
      const href = match && trimAddress(match[0]);
      if (!href || !URL.canParse(href)) return { href: null, title: line };
      const title = (line.slice(0, match.index) + line.slice(match.index + href.length))
        .replace(/[(<[]\s*[)>\]]/g, "") // brackets left empty
        .replace(/\s+([,.;:!?])/g, "$1")
        .replace(/^[\s\-–—:|,.;<]+|[\s\-–—:|,.;>]+$/g, "");
      return { href, title: title || new URL(href).hostname.replace(/^www\./, "") };
    });
}

/** The address with every stray % written as %25. Browsers take "100%" as it
    is; the Mac app's service (Go) refuses it. */
export const escapePercent = (href: string) => href.replace(/%(?![\da-f]{2})/gi, "%25");
