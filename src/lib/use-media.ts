"use client";

import * as React from "react";

const subscribers = (query: string) => (cb: () => void) => {
  const q = window.matchMedia(query);
  q.addEventListener("change", cb);
  return () => q.removeEventListener("change", cb);
};

// md breakpoint (48rem).
const MD = "(min-width: 48rem)";
const onMd = subscribers(MD);
/** False on a phone-sized window. */
export const useMd = () => React.useSyncExternalStore(onMd, () => window.matchMedia(MD).matches, () => true);

// Same as the pointer-coarse: classes.
const COARSE = "(pointer: coarse)";
const onCoarse = subscribers(COARSE);
/** True where a finger does the pointing. */
export const useCoarse = () => React.useSyncExternalStore(onCoarse, () => window.matchMedia(COARSE).matches, () => false);
