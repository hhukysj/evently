import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  venueHallSearchQuerySchema,
  venueSearchQuerySchema,
  venueImportCsvHeaders,
  type VenueIqCventDataset,
} from "@evently/shared";
import * as schema from "../../db/schema.js";
import {
  adminAuditLogs,
  cventImportRuns,
  notifications,
  professionalProfiles,
  providerApplications,
  users,
  venueClaims,
  venueHalls,
  venueImportBatches,
  venues,
} from "../../db/schema.js";
import {
  assertIntegrationDatabaseTarget,
  verifyIntegrationDatabase,
} from "../../testing/integration-database.js";
import { PostgresVenueRepository } from "./repository.js";
import { PostgresVenueGovernanceRepository } from "./governance.js";

const databaseUrl = process.env.EVENTLY_INTEGRATION_DATABASE_URL;
const describeIntegration = describe.skipIf(!databaseUrl);
let client: Client | undefined;
let adminId: string | undefined;
let professionalUserId: string | undefined;
let venueId: string | undefined;
let featuredVenueId: string | undefined;
let applicationId: string | undefined;
let profileId: string | undefined;
let claimId: string | undefined;
let importRunId: string | undefined;
let csvBatchId: string | undefined;

describeIntegration("Venue governance PostgreSQL workflow", () => {
  beforeAll(async () => {
    if (!databaseUrl) throw new Error("Integration database URL is required.");
    const password = process.env.PGPASSWORD;
    if (!password) throw new Error("PGPASSWORD is required.");
    assertIntegrationDatabaseTarget(databaseUrl);
    client = new Client({ connectionString: databaseUrl, password });
    await client.connect();
    await verifyIntegrationDatabase(
      databaseUrl,
      client,
      process.env,
      databaseUrl,
    );
    const db = drizzle(client, { schema });
    const [admin] = await db
      .insert(users)
      .values({
        email: `venue-governance-${randomUUID()}@example.test`,
        passwordHash: "integration-only-unusable-password-hash",
        role: "admin",
        emailVerifiedAt: new Date(),
      })
      .returning({ id: users.id });
    if (!admin) throw new Error("Could not create governance test admin.");
    adminId = admin.id;
    const [venue] = await db
      .insert(venues)
      .values({
        name: `Governance test ${randomUUID()}`,
        city: "Pune",
        area: "Test fixture",
        category: "business_hotel",
        legacyVenueIqId: 987654321,
      })
      .returning({ id: venues.id });
    if (!venue) throw new Error("Could not create governance test venue.");
    venueId = venue.id;
    const [featuredVenue] = await db
      .insert(venues)
      .values({
        name: `Featured governance test ${randomUUID()}`,
        city: "Pune",
        area: "Test fixture",
        category: "business_hotel",
        isFeatured: true,
      })
      .returning({ id: venues.id });
    if (!featuredVenue) throw new Error("Could not create featured venue.");
    featuredVenueId = featuredVenue.id;
    const [professional] = await db
      .insert(users)
      .values({
        email: `venue-professional-${randomUUID()}@example.test`,
        passwordHash: "integration-only-unusable-password-hash",
        role: "professional",
        emailVerifiedAt: new Date(),
      })
      .returning({ id: users.id });
    if (!professional) throw new Error("Could not create test professional.");
    professionalUserId = professional.id;
    const [application] = await db
      .insert(providerApplications)
      .values({
        userId: professional.id,
        displayName: "Governance Test Supplier",
        description: "Integration fixture for venue claim review.",
        city: "Pune",
        country: "India",
        status: "approved",
        reviewerUserId: admin.id,
        reviewedAt: new Date(),
      })
      .returning({ id: providerApplications.id });
    if (!application) throw new Error("Could not create test application.");
    applicationId = application.id;
    const [profile] = await db
      .insert(professionalProfiles)
      .values({
        userId: professional.id,
        displayName: "Governance Test Supplier",
        slug: `governance-test-${randomUUID()}`,
        city: "Pune",
        country: "India",
      })
      .returning({ id: professionalProfiles.id });
    if (!profile) throw new Error("Could not create test profile.");
    profileId = profile.id;
    const [claim] = await db
      .insert(venueClaims)
      .values({
        venueId: venue.id,
        professionalProfileId: profile.id,
        businessRole: "Venue operator",
      })
      .returning({ id: venueClaims.id });
    if (!claim) throw new Error("Could not create test claim.");
    claimId = claim.id;
  });

  afterAll(async () => {
    if (client && adminId) {
      const db = drizzle(client, { schema });
      if (csvBatchId) {
        await db
          .delete(adminAuditLogs)
          .where(eq(adminAuditLogs.venueImportBatchId, csvBatchId));
        await db
          .delete(venueImportBatches)
          .where(eq(venueImportBatches.id, csvBatchId));
      }
      if (importRunId) {
        await db
          .delete(adminAuditLogs)
          .where(eq(adminAuditLogs.cventImportRunId, importRunId));
        await db
          .delete(cventImportRuns)
          .where(eq(cventImportRuns.id, importRunId));
      }
      if (claimId) {
        await db
          .delete(adminAuditLogs)
          .where(eq(adminAuditLogs.venueClaimId, claimId));
        await db
          .delete(notifications)
          .where(eq(notifications.venueClaimId, claimId));
        await db.delete(venueClaims).where(eq(venueClaims.id, claimId));
      }
      if (venueId) {
        await db
          .delete(adminAuditLogs)
          .where(eq(adminAuditLogs.venueId, venueId));
        await db.delete(venueHalls).where(eq(venueHalls.venueId, venueId));
        await db.delete(venues).where(eq(venues.id, venueId));
      }
      if (featuredVenueId) {
        await db.delete(venues).where(eq(venues.id, featuredVenueId));
      }
      if (applicationId) {
        await db
          .delete(providerApplications)
          .where(eq(providerApplications.id, applicationId));
      }
      if (profileId) {
        await db
          .delete(professionalProfiles)
          .where(eq(professionalProfiles.id, profileId));
      }
      if (professionalUserId) {
        await db.delete(users).where(eq(users.id, professionalUserId));
      }
      await db.delete(users).where(eq(users.id, adminId));
    }
    await client?.end();
  });

  it("audits governance changes and removes hidden venues from public results", async () => {
    if (!client || !adminId || !venueId || !featuredVenueId)
      throw new Error("Fixtures are missing.");
    const database = drizzle(client, { schema });
    const governance = new PostgresVenueGovernanceRepository(database);
    const result = await governance.updateGovernance(adminId, venueId, {
      governanceStatus: "hidden",
      isFeatured: true,
      governanceNote: "Temporarily withheld for verification.",
    });
    expect(result).toMatchObject({
      governanceStatus: "hidden",
      isFeatured: true,
    });
    const listing = await new PostgresVenueRepository(database).listPublic(
      venueSearchQuerySchema.parse({ city: "Pune", page: 1, pageSize: 50 }),
    );
    expect(listing.items.some((item) => item.id === venueId)).toBe(false);
    expect(listing.items.some((item) => item.id === featuredVenueId)).toBe(
      true,
    );
    const audit = await database
      .select({ id: adminAuditLogs.id })
      .from(adminAuditLogs)
      .where(eq(adminAuditLogs.venueId, venueId));
    expect(audit).toHaveLength(1);
  });

  it("records a Cvent preview and applies it only once", async () => {
    if (!client || !adminId) throw new Error("Fixtures are missing.");
    const governance = new PostgresVenueGovernanceRepository(
      drizzle(client, { schema }),
    );
    if (!professionalUserId)
      throw new Error("Professional fixture is missing.");
    const dataset = {
      "987654321": {
        rooms: 100,
        meetingRooms: 4,
        meetingSpaceSqFt: 12000,
      },
    } satisfies VenueIqCventDataset;
    expect(
      await governance.createCventPreview(professionalUserId, dataset),
    ).toBe("ineligible");
    const preview = await governance.createCventPreview(adminId, dataset);
    if (preview === "ineligible") {
      throw new Error("Expected Cvent preview run");
    }

    importRunId = preview.id;
    expect(preview).toMatchObject({
      status: "previewed",
      sourceVenueCount: 1,
      matchedVenueCount: 1,
    });
    const previewAudit = await drizzle(client, { schema })
      .select({ action: adminAuditLogs.action })
      .from(adminAuditLogs)
      .where(eq(adminAuditLogs.cventImportRunId, preview.id));
    expect(previewAudit).toEqual([{ action: "preview_venue_import" }]);
    expect(
      await governance.applyCventPreview(professionalUserId, preview.id),
    ).toBe("ineligible");
    const applied = await governance.applyCventPreview(adminId, preview.id);
    expect(applied).toMatchObject({
      status: "applied",
      matchedVenueCount: 1,
      updatedVenueCount: 1,
    });
    const importedVenue = await drizzle(client, { schema })
      .select({
        cventRooms: venues.cventRooms,
        cventMeetingRooms: venues.cventMeetingRooms,
        cventMeetingSpaceSqFt: venues.cventMeetingSpaceSqFt,
      })
      .from(venues)
      .where(eq(venues.id, venueId!));
    expect(importedVenue[0]).toEqual({
      cventRooms: 100,
      cventMeetingRooms: 4,
      cventMeetingSpaceSqFt: 12000,
    });
    expect(await governance.applyCventPreview(adminId, preview.id)).toBe(
      "conflict",
    );
  });

  it("archives halls from public search and audits archive and restore", async () => {
    if (!client || !adminId || !venueId)
      throw new Error("Fixtures are missing.");
    const database = drizzle(client, { schema });
    const hallName = `Governance hall ${randomUUID()}`;
    const hallKey = `GOV-${randomUUID().slice(0, 8)}`;
    const [hall] = await database
      .insert(venueHalls)
      .values({ venueId, hallKey, name: hallName })
      .returning({ id: venueHalls.id });
    if (!hall) throw new Error("Could not create governance hall fixture.");
    const governance = new PostgresVenueGovernanceRepository(database);

    const archived = await governance.archiveVenueHall(adminId, hall.id);
    expect(archived).toMatchObject({
      id: hall.id,
      archivedAt: expect.any(String),
    });
    expect(
      await governance.updateVenueHall(adminId, hall.id, { name: hallName }),
    ).toBe("archived");
    const publicHalls = await new PostgresVenueRepository(database).listHalls(
      venueHallSearchQuerySchema.parse({ q: hallName }),
    );
    expect(publicHalls.items.some(({ id }) => id === hall.id)).toBe(false);

    const restored = await governance.restoreVenueHall(adminId, hall.id);
    expect(restored).toMatchObject({ id: hall.id, archivedAt: null });
    const audit = await database
      .select({ action: adminAuditLogs.action })
      .from(adminAuditLogs)
      .where(eq(adminAuditLogs.venueHallId, hall.id));
    expect(audit.map(({ action }) => action)).toEqual([
      "delete_venue_hall",
      "restore_venue_hall",
    ]);
  });

  it("previews, applies, and undoes a 38-column CSV batch", async () => {
    if (!client || !adminId || !venueId)
      throw new Error("Fixtures are missing.");
    const database = drizzle(client, { schema });
    await database
      .update(venues)
      .set({
        name: "CSV before name",
        sourceRecord: {
          manualEdit: {
            actorUserId: adminId,
            changedFields: ["name"],
            updatedAt: new Date().toISOString(),
          },
        },
      })
      .where(eq(venues.id, venueId));
    const row = venueImportCsvHeaders.map((header) => {
      if (header === "Hotel ID") return "987654321";
      if (header === "Hotel Name") return "CSV imported name";
      if (header === "City") return "Pune";
      if (header === "Locality") return "Test fixture";
      if (header === "Property Category") return "business_hotel";
      if (header === "Guest Rooms") return "120";
      if (header === "Max Event Capacity (Pax)") return "500";
      if (header === "Hall / Space") return "CSV Hall";
      if (header === "Theatre") return "300";
      if (header === "Customer Hall Display") return "Visible";
      return "";
    });
    const csv = `${venueImportCsvHeaders.join(",")}\r\n${row.map((value) => `"${value.replace(/"/g, '""')}"`).join(",")}\r\n`;
    const governance = new PostgresVenueGovernanceRepository(database);
    const preview = await governance.previewCsvImport(adminId, {
      fileName: "v7-integration.csv",
      csvText: csv,
    });
    expect(preview).not.toBe("ineligible");
    if (preview === "ineligible" || preview.status === "rejected") {
      throw new Error("Expected CSV preview");
    }
    csvBatchId = preview.id;
    expect(preview.validRowCount).toBe(1);
    expect(preview.manualEditProtectedFieldCount).toBeGreaterThanOrEqual(1);
    const applied = await governance.applyCsvImport(adminId, preview.id);
    expect(applied).not.toBe("ineligible");
    expect(applied).not.toBe("missing");
    expect(applied).not.toBe("conflict");
    if (typeof applied !== "object")
      throw new Error("Expected applied CSV batch");
    expect(applied.status).toBe("applied");
    const [afterImport] = await database
      .select({ name: venues.name, guestRooms: venues.guestRooms })
      .from(venues)
      .where(eq(venues.id, venueId));
    if (!afterImport)
      throw new Error("Imported venue fixture could not be loaded.");
    expect(afterImport.name).toBe("CSV before name");
    expect(afterImport.guestRooms).toBe(120);
    const undone = await governance.undoCsvImport(adminId, preview.id);
    expect(undone).not.toBe("ineligible");
    expect(undone).not.toBe("missing");
    expect(undone).not.toBe("conflict");
    if (typeof undone !== "object")
      throw new Error("Expected undone CSV batch");
    expect(undone.status).toBe("undone");
  });

  it("reviews a claim transactionally and notifies the supplier", async () => {
    if (!client || !adminId || !claimId || !profileId || !venueId) {
      throw new Error("Claim fixtures are missing.");
    }
    const governance = new PostgresVenueGovernanceRepository(
      drizzle(client, { schema }),
    );
    const result = await governance.reviewClaim(adminId, claimId, {
      status: "approved",
      reviewNote: "Business credentials were verified.",
    });
    expect(result.type).toBe("success");
    const database = drizzle(client, { schema });
    const claim = await database
      .select({
        status: venueClaims.status,
        reviewNote: venueClaims.reviewNote,
      })
      .from(venueClaims)
      .where(eq(venueClaims.id, claimId));
    expect(claim[0]).toEqual({
      status: "approved",
      reviewNote: "Business credentials were verified.",
    });
    const notice = await database
      .select({
        type: notifications.type,
        venueClaimId: notifications.venueClaimId,
      })
      .from(notifications)
      .where(eq(notifications.venueClaimId, claimId));
    expect(notice).toEqual([
      { type: "venue_claim_reviewed", venueClaimId: claimId },
    ]);
    const audit = await database
      .select({ id: adminAuditLogs.id })
      .from(adminAuditLogs)
      .where(eq(adminAuditLogs.venueClaimId, claimId));
    expect(audit).toHaveLength(1);
  });
});
