import { readFileSync } from "node:fs";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  adminActionEnum,
  adminAuditLogs,
  eventBriefAdminStatusEnum,
  eventBriefs,
  venueHalls,
  venueImportBatches,
} from "./schema.js";

const migration = readFileSync(
  new URL("../../drizzle/0012_venue_mice_foundation.sql", import.meta.url),
  "utf8",
);
const hallArchiveMigration = readFileSync(
  new URL("../../drizzle/0016_venue_hall_archive.sql", import.meta.url),
  "utf8",
);
const eventBriefAdminMigration = readFileSync(
  new URL("../../drizzle/0017_event_brief_admin_register.sql", import.meta.url),
  "utf8",
);
const csvImportMigration = readFileSync(
  new URL("../../drizzle/0018_csv_bulk_import_and_undo.sql", import.meta.url),
  "utf8",
);
const csvCventAuditMigration = readFileSync(
  new URL("../../drizzle/0019_allow_cvent_import_audit.sql", import.meta.url),
  "utf8",
);

describe("VenueIQ migration foundation schema", () => {
  it("hardens V7 CSV batch audit identity and applied-batch history", () => {
    expect(adminActionEnum.enumValues).toEqual(
      expect.arrayContaining([
        "apply_venue_import",
        "undo_venue_import",
        "preview_venue_import",
      ]),
    );
    expect(csvImportMigration).toContain(
      "admin_audit_logs_venue_import_identity_check",
    );
    expect(csvImportMigration).toContain(
      "venue_import_batches_applied_created_idx",
    );
  });

  it("allows applied CSV and Cvent imports to reference their own audit target", () => {
    const audit = getTableConfig(adminAuditLogs);
    const constraint = audit.checks.find(
      ({ name }) => name === "admin_audit_logs_venue_import_identity_check",
    );
    expect(constraint?.value).toBeDefined();
    expect(csvCventAuditMigration).toContain(
      '"venue_import_batch_id" IS NOT NULL',
    );
    expect(csvCventAuditMigration).toContain(
      '"cvent_import_run_id" IS NOT NULL',
    );
  });

  it("defines bounded before and after snapshots for batch undo", () => {
    const batch = getTableConfig(venueImportBatches);
    const columns = batch.columns.map((column) => column.name);
    const checks = batch.checks.map((constraint) => constraint.name);

    expect(columns).toEqual(
      expect.arrayContaining([
        "before_snapshot",
        "after_snapshot",
        "snapshot_schema_version",
        "undone_by_user_id",
      ]),
    );
    expect(checks).toEqual(
      expect.arrayContaining([
        "venue_import_batches_before_snapshot_size_limit",
        "venue_import_batches_after_snapshot_size_limit",
        "venue_import_batches_summary_size_limit",
        "venue_import_batches_state_consistent",
      ]),
    );
    expect(migration).toContain('"after_snapshot" jsonb');
    expect(migration).toContain(
      'CONSTRAINT "venue_import_batches_before_snapshot_size_limit"',
    );
    expect(migration).toContain(
      'CONSTRAINT "venue_import_batches_after_snapshot_size_limit"',
    );
  });

  it("keeps hall source and photo provenance in Drizzle and migration", () => {
    const hall = getTableConfig(venueHalls);
    const columns = hall.columns.map((column) => column.name);

    expect(columns).toEqual(
      expect.arrayContaining([
        "divisibility_note",
        "source_system",
        "cvent_crosscheck_url",
        "photo_url",
        "photo_license_status",
      ]),
    );
    for (const column of [
      "divisibility_note",
      "source_system",
      "cvent_crosscheck_url",
      "photo_url",
      "photo_license_status",
    ]) {
      expect(migration).toContain(`"${column}"`);
    }
    expect(hall.checks.map((constraint) => constraint.name)).toContain(
      "venue_halls_source_url_https",
    );
    expect(migration).toContain('CONSTRAINT "venue_halls_source_url_https"');
  });

  it("supports audited hall archiving without deleting audit targets", () => {
    const hall = getTableConfig(venueHalls);
    expect(hall.columns.map((column) => column.name)).toContain("archived_at");
    expect(adminActionEnum.enumValues).toContain("restore_venue_hall");
    expect(hallArchiveMigration).toContain(
      '"archived_at" timestamp with time zone',
    );
    expect(hallArchiveMigration).toContain("'restore_venue_hall'");
  });

  it("stores admin brief workflow status and before/after audit values", () => {
    const briefColumns = getTableConfig(eventBriefs).columns.map(
      (column) => column.name,
    );
    const auditColumns = getTableConfig(adminAuditLogs).columns.map(
      (column) => column.name,
    );
    expect(eventBriefAdminStatusEnum.enumValues).toEqual([
      "new",
      "in_review",
      "closed",
    ]);
    expect(briefColumns).toContain("admin_status");
    expect(auditColumns).toEqual(
      expect.arrayContaining([
        "event_brief_admin_status_before",
        "event_brief_admin_status_after",
      ]),
    );
    expect(eventBriefAdminMigration).toContain('"admin_status"');
    expect(eventBriefAdminMigration).toContain(
      '"event_brief_admin_status_before"',
    );
    expect(eventBriefAdminMigration).toContain(
      '"event_brief_admin_status_after"',
    );
  });
});
