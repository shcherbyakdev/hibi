"use client";

import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useSync, useSyncStatus } from "@/lib/sync/provider";
import { useToday } from "@/lib/use-today";
import { usePrefs } from "@/lib/prefs";
import { ensureCopies } from "./generate";

/** Makes the routine copies due today or this week: on open, at midnight
    (useToday ticks), and when routines change. Waits for this session's first sync to finish
    (or for the device to be offline), so it doesn't race a pull that
    would bring copies other devices already made — and ticked. After that,
    not on every sync: a copy the server refuses is taken back, and would be
    made again at once, without end. */
export function RoutineRunner() {
  const { db, mutations } = useSync();
  const { phase } = useSyncStatus();
  const today = useToday();
  const { weekStart } = usePrefs();
  // Changes whenever any routine is written (created, edited, deleted).
  const routinesVersion = useLiveQuery(async () => (await db.routines.toArray()).map((r) => r.updated_at).join(), [db]);
  const [synced, setSynced] = useState(false);
  if (phase === "syncing" && !synced) setSynced(true); // state adjusted during render
  const [ready, setReady] = useState(false);
  if (!ready && (phase === "offline" || (synced && phase === "idle"))) setReady(true);

  useEffect(() => {
    if (!ready || !today || routinesVersion === undefined) return;
    void ensureCopies(db, mutations, today, weekStart); // create-if-missing, so two at once are fine
  }, [ready, today, weekStart, routinesVersion, db, mutations]);

  return null;
}
