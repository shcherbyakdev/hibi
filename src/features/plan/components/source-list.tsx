"use client";

import { ArrowUpRight } from "lucide-react";
import { toast } from "sonner";
import { IS_DESKTOP } from "@/lib/edition";
import { cn } from "@/lib/utils";
import { escapePercent, parseSources } from "../sources";

/** The Mac app's window has no browser around it: its service opens the
    address in the default one (desktop/update, /app/open). */
async function openInBrowser(url: string) {
  const res = await fetch("/app/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: escapePercent(url) }) }).catch(() => null);
  if (!res?.ok) toast.error("Couldn't open the link");
}

/** A block's sources (sources.ts): links open outside hibi, the rest is text. */
export function SourceList({ text, className }: { text: string; className?: string }) {
  const sources = parseSources(text);
  if (!sources.length) return null;
  return (
    <ul className={cn("flex flex-col gap-0.5 text-[13px]", className)}>
      {sources.map(({ href, title }, i) => (
        <li key={i} className="text-muted-foreground flex min-w-0">
          {href ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              title={href}
              onClick={(e) => {
                if (!IS_DESKTOP) return;
                e.preventDefault();
                void openInBrowser(href);
              }}
              className="text-brand-text focus-visible:ring-ring/40 flex min-w-0 items-start gap-0.5 rounded-sm outline-none hover:underline pointer-coarse:py-2 focus-visible:ring-2"
            >
              <span className="line-clamp-2 [overflow-wrap:anywhere]">{title}</span>
              <ArrowUpRight aria-hidden className="mt-0.75 size-3.5 shrink-0" />
            </a>
          ) : (
            <span className="break-words">{title}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
