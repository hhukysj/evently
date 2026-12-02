ALTER TABLE "admin_audit_logs"
  DROP CONSTRAINT "admin_audit_logs_venue_import_identity_check";--> statement-breakpoint

ALTER TABLE "admin_audit_logs"
  ADD CONSTRAINT "admin_audit_logs_venue_import_identity_check"
  CHECK (
    "action" NOT IN ('apply_venue_import', 'undo_venue_import')
    OR "venue_import_batch_id" IS NOT NULL
    OR "cvent_import_run_id" IS NOT NULL
  );--> statement-breakpoint
