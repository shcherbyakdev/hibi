import * as React from "react";

/** The value, or the last one there was: what a sheet shows while it slides
    out, after the thing it was about is no longer picked. */
export function useLast<T>(value: T | null | undefined): T | null {
  const [last, setLast] = React.useState<T | null>(value ?? null);
  if (value != null && value !== last) setLast(value); // state adjusted during render
  return value ?? last;
}
