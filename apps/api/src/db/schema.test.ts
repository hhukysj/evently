import { readFileSync } from "node:fs";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { adminActionEnum, venueHalls, venueImportBatches } from "./schema.js";

const migration = readFileSync(
  new URL("../../drizzle/0012_venue_mice_foundation.sql", import.meta.url),
  "utf8",
);
const hallArchiveMigration = readFileSync(
  new URL("../../drizzle/0016_venue_hall_archive.sql", import.meta.url),
  "utf8",
);

describe("VenueIQ migration foundation schema", () => {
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
});
