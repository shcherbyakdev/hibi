import { check, foreignKey, index, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { syncColumns } from "./sync";
import { goals } from "./goals";
import { PHASE_KINDS } from "../enums";

// A named part of a goal's plan. Its dates aren't stored: they are the first
// start and last end of its blocks (items.phase_id), and give its order too.
export const phases = pgTable(
  "phases",
  {
    ...syncColumns(),
    goalId: uuid("goal_id").notNull(),
    name: text("name").notNull(),
    // What the phase should produce.
    result: text("result").notNull().default(""),
    kind: text("kind", { enum: PHASE_KINDS }).notNull().default("main"),
  },
  (t) => [
    index("phases_user_synced_idx").on(t.userId, t.syncedAt),
    unique("phases_id_owner_key").on(t.id, t.userId),
    // Owner-scoped (see routines.ts). A phase means nothing without its goal.
    foreignKey({ name: "phases_goal_owner_fk", columns: [t.goalId, t.userId], foreignColumns: [goals.id, goals.userId] }).onDelete("cascade"),
    index("phases_goal_id_idx").on(t.goalId),
    check("phases_name_len", sql`char_length(${t.name}) between 1 and 120`),
    check("phases_result_len", sql`char_length(${t.result}) <= 2000`),
    check("phases_kind_valid", sql`${t.kind} in ('main', 'parallel', 'optional')`),
  ],
);
