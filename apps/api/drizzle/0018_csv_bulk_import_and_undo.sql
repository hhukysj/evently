ALTER TABLE "admin_audit_logs"
  ADD CONSTRAINT "admin_audit_logs_venue_import_identity_check"
  CHECK (
    ("action" NOT IN ('apply_venue_import', 'undo_venue_import'))
    OR (
      "venue_import_batch_id" IS NOT NULL
    )
  );--> statement-breakpoint

CREATE INDEX "venue_import_batches_applied_created_idx"
  ON "venue_import_batches" ("applied_at", "created_at")
  WHERE "status" = 'applied';--> statement-breakpoint
