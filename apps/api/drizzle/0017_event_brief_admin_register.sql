CREATE TYPE "event_brief_admin_status" AS ENUM ('new', 'in_review', 'closed');--> statement-breakpoint

ALTER TABLE "event_briefs" ADD COLUMN "admin_status" "event_brief_admin_status" DEFAULT 'new' NOT NULL;--> statement-breakpoint
CREATE INDEX "event_briefs_admin_status_created_idx" ON "event_briefs" USING btree ("admin_status", "created_at", "id");--> statement-breakpoint

ALTER TABLE "admin_audit_logs" ADD COLUMN "event_brief_admin_status_before" "event_brief_admin_status";--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD COLUMN "event_brief_admin_status_after" "event_brief_admin_status";
