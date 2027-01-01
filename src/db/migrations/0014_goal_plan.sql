-- Goal plans: phases, and tasks that are blocks of a phase. Columns are only
-- added, with defaults, so clients from before this keep working.
--
-- Hand-edited from drizzle-kit's output, as in 0013: SET NULL names the link
-- column, or deleting a block would try to null its steps' user_id too.
CREATE TABLE "phases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"goal_id" uuid NOT NULL,
	"name" text NOT NULL,
	"result" text DEFAULT '' NOT NULL,
	"kind" text DEFAULT 'main' NOT NULL,
	CONSTRAINT "phases_id_owner_key" UNIQUE("id","user_id"),
	CONSTRAINT "phases_name_len" CHECK (char_length("phases"."name") between 1 and 120),
	CONSTRAINT "phases_result_len" CHECK (char_length("phases"."result") <= 2000),
	CONSTRAINT "phases_kind_valid" CHECK ("phases"."kind" in ('main', 'parallel', 'optional'))
);
--> statement-breakpoint
ALTER TABLE "goals" DROP CONSTRAINT "goals_layout_valid";--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "cadence" text DEFAULT 'day' NOT NULL;--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "starts_on" date;--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "sources" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "phase_id" uuid;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "starts_on" date;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "ends_on" date;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "sources" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "phases" ADD CONSTRAINT "phases_goal_owner_fk" FOREIGN KEY ("goal_id","user_id") REFERENCES "public"."goals"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "phases_user_synced_idx" ON "phases" USING btree ("user_id","synced_at");--> statement-breakpoint
CREATE INDEX "phases_goal_id_idx" ON "phases" USING btree ("goal_id");--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_phase_owner_fk" FOREIGN KEY ("phase_id","user_id") REFERENCES "public"."phases"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_parent_owner_fk" FOREIGN KEY ("parent_id","user_id") REFERENCES "public"."items"("id","user_id") ON DELETE SET NULL ("parent_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "items_phase_id_idx" ON "items" USING btree ("phase_id");--> statement-breakpoint
CREATE INDEX "items_parent_id_idx" ON "items" USING btree ("parent_id");--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_layout_valid" CHECK ("goals"."layout" in ('list', 'board', 'graph', 'timeline'));--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "routines_cadence_valid" CHECK ("routines"."cadence" in ('day', 'week'));--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "routines_sources_len" CHECK (char_length("routines"."sources") <= 20000);--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_block_dates" CHECK (("items"."phase_id" is null) = ("items"."ends_on" is null));--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_dates_order" CHECK ("items"."starts_on" is null or ("items"."ends_on" is not null and "items"."starts_on" <= "items"."ends_on"));--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_block_unplanned" CHECK ("items"."phase_id" is null or ("items"."plan_scope" is null and "items"."parent_id" is null));--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_sources_len" CHECK (char_length("items"."sources") <= 20000);