CREATE TYPE "venue_governance_status" AS ENUM ('active', 'hidden', 'flagged');--> statement-breakpoint
CREATE TYPE "cvent_import_status" AS ENUM ('previewed', 'applied', 'failed');--> statement-breakpoint
ALTER TYPE "notification_type" ADD VALUE 'venue_claim_reviewed';--> statement-breakpoint
ALTER TYPE "admin_action" ADD VALUE 'review_venue_claim';--> statement-breakpoint
ALTER TYPE "admin_action" ADD VALUE 'preview_venue_import';--> statement-breakpoint

ALTER TABLE "venues" ADD COLUMN "is_featured" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "governance_status" "venue_governance_status" DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "governance_note" varchar(1000);--> statement-breakpoint
CREATE INDEX "venues_public_governance_featured_idx" ON "venues" USING btree ("governance_status", "is_featured", "city", "name");--> statement-breakpoint
ALTER TABLE "venue_claims" ADD COLUMN "review_note" varchar(1000);--> statement-breakpoint

ALTER TABLE "notifications" ADD COLUMN "venue_claim_id" uuid;--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_parent_context_consistent";--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_venue_claim_id_venue_claims_id_fk" FOREIGN KEY ("venue_claim_id") REFERENCES "venue_claims"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_parent_context_consistent" CHECK (
  ("booking_request_id" IS NOT NULL AND "event_brief_id" IS NULL AND "event_brief_venue_id" IS NULL AND "venue_claim_id" IS NULL)
  OR ("booking_request_id" IS NULL AND "event_brief_id" IS NOT NULL AND "venue_claim_id" IS NULL AND ("type"::text <> 'event_brief_quote_received' OR "event_brief_venue_id" IS NOT NULL))
  OR ("booking_request_id" IS NULL AND "event_brief_id" IS NULL AND "event_brief_venue_id" IS NULL AND "venue_claim_id" IS NOT NULL AND "type"::text = 'venue_claim_reviewed')
);--> statement-breakpoint
CREATE TABLE "cvent_import_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "triggered_by_user_id" uuid NOT NULL,
  "status" "cvent_import_status" DEFAULT 'previewed' NOT NULL,
  "source_venue_count" integer NOT NULL,
  "matched_venue_count" integer NOT NULL,
  "updated_venue_count" integer DEFAULT 0 NOT NULL,
  "matched_hall_count" integer DEFAULT 0 NOT NULL,
  "discrepancy_summary" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "cvent_import_runs_triggered_by_user_id_users_id_fk" FOREIGN KEY ("triggered_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT,
  CONSTRAINT "cvent_import_runs_counts_nonnegative" CHECK ("source_venue_count" >= 0 AND "matched_venue_count" >= 0 AND "updated_venue_count" >= 0 AND "matched_hall_count" >= 0),
  CONSTRAINT "cvent_import_runs_summary_array" CHECK (jsonb_typeof("discrepancy_summary") = 'array' AND jsonb_array_length("discrepancy_summary") <= 1000)
);--> statement-breakpoint
CREATE INDEX "cvent_import_runs_created_idx" ON "cvent_import_runs" USING btree ("created_at", "id");--> statement-breakpoint
CREATE INDEX "cvent_import_runs_actor_created_idx" ON "cvent_import_runs" USING btree ("triggered_by_user_id", "created_at");
--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD COLUMN "venue_claim_id" uuid;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD COLUMN "cvent_import_run_id" uuid;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_venue_claim_id_venue_claims_id_fk" FOREIGN KEY ("venue_claim_id") REFERENCES "venue_claims"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_cvent_import_run_id_cvent_import_runs_id_fk" FOREIGN KEY ("cvent_import_run_id") REFERENCES "cvent_import_runs"("id") ON DELETE RESTRICT;--> statement-breakpoint
CREATE INDEX "admin_audit_logs_venue_claim_created_idx" ON "admin_audit_logs" USING btree ("venue_claim_id", "created_at");--> statement-breakpoint
CREATE INDEX "admin_audit_logs_cvent_run_created_idx" ON "admin_audit_logs" USING btree ("cvent_import_run_id", "created_at");
