"use client";

import * as React from "react";

// md breakpoint (48rem).
const MD = "(min-width: 48rem)";
const subscribe = (cb: () => void) => {
  const q = window.matchMedia(MD);
  q.addEventListener("change", cb);
  return () => q.removeEventListener("change", cb);
};

/** False on a phone-sized window. */
export const useMd = () => React.useSyncExternalStore(subscribe, () => window.matchMedia(MD).matches, () => true);
