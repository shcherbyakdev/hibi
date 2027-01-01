// An outline that isn't a plan yet, on this device. The key starts with
// "todo:", so signing out clears it (lib/sync/provider.tsx).
export type SavedOutline = { text: string; /** Null: not picked. */ start: string | null };

const key = (goalId: string) => `todo:outline:${goalId}`;

export function loadOutline(goalId: string): SavedOutline {
  try {
    const saved = JSON.parse(localStorage.getItem(key(goalId)) ?? "null");
    if (typeof saved?.text === "string") return { text: saved.text, start: typeof saved.start === "string" ? saved.start : null };
  } catch {
    // Storage blocked, or not ours: start empty.
  }
  return { text: "", start: null };
}

/** Without text there is nothing to keep. */
export function saveOutline(goalId: string, saved: SavedOutline) {
  try {
    if (saved.text.trim()) localStorage.setItem(key(goalId), JSON.stringify(saved));
    else localStorage.removeItem(key(goalId));
  } catch {
    // Storage blocked: it lasts as long as the page is open.
  }
}
