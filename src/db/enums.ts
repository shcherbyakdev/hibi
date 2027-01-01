// Allowed values for the text+CHECK columns. Dependency-free so the client
// bundle can import it without pulling in drizzle.
export const ITEM_STATUSES = ["todo", "doing", "done", "dropped"] as const;
export const PLAN_SCOPES = ["day", "week", "month"] as const;
export const GOAL_LAYOUTS = ["list", "board", "graph", "timeline"] as const;
export const PHASE_KINDS = ["main", "parallel", "optional"] as const;
export const ROUTINE_CADENCES = ["day", "week"] as const;

export type ItemStatus = (typeof ITEM_STATUSES)[number];
export type PlanScope = (typeof PLAN_SCOPES)[number];
export type GoalLayout = (typeof GOAL_LAYOUTS)[number];
export type PhaseKind = (typeof PHASE_KINDS)[number];
export type RoutineCadence = (typeof ROUTINE_CADENCES)[number];
