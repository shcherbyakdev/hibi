-- Custom SQL migration: phases get the same treatment as the other synced
-- tables (0001_rls_sync.sql, 0003, 0004, 0010): owner FK, sync_stamp (LWW + pull
-- cursor), least-privilege grants, owner-only RLS, Realtime.
ALTER TABLE "phases" ADD CONSTRAINT "phases_user_id_fk" FOREIGN KEY ("user_id") REFERENCES auth.users("id") ON DELETE cascade;--> statement-breakpoint
CREATE TRIGGER phases_sync_stamp BEFORE INSERT OR UPDATE ON "phases" FOR EACH ROW EXECUTE FUNCTION public.sync_stamp();--> statement-breakpoint
REVOKE ALL ON "phases" FROM anon, authenticated;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "phases" TO authenticated;--> statement-breakpoint
ALTER TABLE "phases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "phases_owner" ON "phases" FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);--> statement-breakpoint
ALTER PUBLICATION supabase_realtime ADD TABLE "phases";
