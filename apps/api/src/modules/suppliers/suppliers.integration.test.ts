import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "../../db/schema.js";
import {
  eventBriefVenues,
  eventBriefs,
  notifications,
  professionalProfiles,
  providerApplications,
  users,
  venueClaims,
  venues,
} from "../../db/schema.js";
import {
  assertIntegrationDatabaseTarget,
  requireIntegrationDatabaseUrl,
  verifyIntegrationDatabase,
} from "../../testing/integration-database.js";
import { PostgresSupplierRepository } from "./repository.js";

const databaseUrl = requireIntegrationDatabaseUrl();
const integrationMode = assertIntegrationDatabaseTarget(
  databaseUrl,
  process.env,
);
if (
  integrationMode === "local" &&
  databaseUrl !==
    "postgresql://evently_verifier@127.0.0.1:5432/evently_verify_clean"
) {
  throw new Error(
    "Supplier integration tests permit only evently_verify_clean locally.",
  );
}

const pool = new Pool({ connectionString: databaseUrl, max: 2 });
const db = drizzle(pool, { schema });
const runPrefix = `supplier-it-${randomUUID()}`;
const userIds: string[] = [];
const applicationIds: string[] = [];
const profileIds: string[] = [];
const venueIds: string[] = [];
const briefIds: string[] = [];
let professionalId = "";
let customerId = "";
let reviewerId = "";
let safeDatabaseConfirmed = false;
let supplierRepository: PostgresSupplierRepository;

async function createUser(
  name: string,
  role: "admin" | "professional" | "customer",
) {
  const [user] = await db
    .insert(users)
    .values({
      email: `${runPrefix}-${name}@example.test`,
      passwordHash: "integration-test-hash-not-used-for-login",
      role,
      emailVerifiedAt: new Date(),
    })
    .returning({ id: users.id });
  if (!user)
    throw new Error("Supplier integration user insert returned no row.");
  userIds.push(user.id);
  return user.id;
}

describe("supplier venue claims and quote workflow PostgreSQL integration", () => {
  beforeAll(async () => {
    const password = process.env.PGPASSWORD;
    if (!password)
      throw new Error("PGPASSWORD is required for supplier integration tests.");
    await verifyIntegrationDatabase(
      databaseUrl,
      pool,
      process.env,
      databaseUrl,
    );
    safeDatabaseConfirmed = true;
    supplierRepository = new PostgresSupplierRepository(db);

    reviewerId = await createUser("reviewer", "admin");
    professionalId = await createUser("professional", "professional");
    customerId = await createUser("customer", "customer");
    const [application] = await db
      .insert(providerApplications)
      .values({
        userId: professionalId,
        displayName: "Supplier integration fixture",
        description: "A test supplier profile for quote workflow verification.",
        city: "Pune",
        region: "Maharashtra",
        country: "India",
        status: "approved",
        reviewerUserId: reviewerId,
        reviewedAt: new Date(),
      })
      .returning({ id: providerApplications.id });
    if (!application)
      throw new Error(
        "Supplier integration application insert returned no row.",
      );
    applicationIds.push(application.id);

    const [profile] = await db
      .insert(professionalProfiles)
      .values({
        userId: professionalId,
        displayName: "Supplier integration fixture",
        slug: `${runPrefix}-profile`,
        city: "Pune",
        region: "Maharashtra",
        country: "India",
      })
      .returning({ id: professionalProfiles.id });
    if (!profile)
      throw new Error("Supplier integration profile insert returned no row.");
    profileIds.push(profile.id);

    const [venue] = await db
      .insert(venues)
      .values({
        name: `${runPrefix} demo venue`,
        city: "Pune",
        area: "Fixture area",
        category: "business_hotel",
        isSample: true,
        sampleSetKey: runPrefix,
      })
      .returning({ id: venues.id });
    if (!venue)
      throw new Error("Supplier integration venue insert returned no row.");
    venueIds.push(venue.id);

    const [claimedVenue] = await db
      .insert(venues)
      .values({
        name: `${runPrefix} non-sample venue`,
        city: "Pune",
        area: "Fixture area",
        category: "business_hotel",
      })
      .returning({ id: venues.id });
    if (!claimedVenue)
      throw new Error("Supplier integration venue insert returned no row.");
    venueIds.push(claimedVenue.id);

    const [brief] = await db
      .insert(eventBriefs)
      .values({
        customerId,
        segment: "corporate",
        eventName: `${runPrefix} brief`,
        eventType: "Conference",
        city: "Pune",
        eventDate: "2099-03-20",
        timezone: "Asia/Kolkata",
        expectedGuests: 80,
        notes: "Private customer note must not enter the supplier DTO.",
        status: "submitted",
        submittedAt: new Date(),
        idempotencyKey: randomUUID(),
      })
      .returning({ id: eventBriefs.id });
    if (!brief)
      throw new Error("Supplier integration brief insert returned no row.");
    briefIds.push(brief.id);
    await db.insert(eventBriefVenues).values({
      eventBriefId: brief.id,
      venueId: venue.id,
      sortOrder: 1,
      status: "shortlisted",
    });
  }, 30_000);

  afterAll(async () => {
    try {
      if (safeDatabaseConfirmed) {
        if (briefIds.length > 0) {
          await db
            .delete(notifications)
            .where(inArray(notifications.eventBriefId, briefIds));
          await db
            .delete(eventBriefVenues)
            .where(inArray(eventBriefVenues.eventBriefId, briefIds));
          await db.delete(eventBriefs).where(inArray(eventBriefs.id, briefIds));
        }
        if (venueIds.length > 0) {
          await db
            .delete(venueClaims)
            .where(inArray(venueClaims.venueId, venueIds));
          await db.delete(venues).where(inArray(venues.id, venueIds));
        }
        if (profileIds.length > 0) {
          await db
            .delete(venueClaims)
            .where(inArray(venueClaims.professionalProfileId, profileIds));
          await db
            .delete(professionalProfiles)
            .where(inArray(professionalProfiles.id, profileIds));
        }
        if (applicationIds.length > 0) {
          await db
            .delete(providerApplications)
            .where(inArray(providerApplications.id, applicationIds));
        }
        if (userIds.length > 0)
          await db.delete(users).where(inArray(users.id, userIds));
      }
    } finally {
      await pool.end();
    }
  }, 30_000);

  it("auto-approves only an explicit sample venue claim and dispatches sanitized brief data", async () => {
    const venueId = venueIds[0];
    const briefId = briefIds[0];
    if (!venueId || !briefId)
      throw new Error("Supplier fixtures were not initialized.");

    const claim = await supplierRepository.claimVenue(professionalId, venueId, {
      businessRole: "Venue manager",
      verificationNote: "Sample fixture claim.",
    });
    expect(claim.type).toBe("success");
    if (claim.type !== "success") return;
    expect(claim.claim.status).toBe("approved");

    const page = await supplierRepository.listBriefs(professionalId, {
      page: 1,
      pageSize: 10,
    });
    expect(page.total).toBe(1);
    expect(page.items[0]).toMatchObject({
      eventBriefId: briefId,
      venueId,
      status: "sent",
      brief: { title: `${runPrefix} brief` },
    });
    expect(page.items[0]).not.toHaveProperty("brief.notes");
    expect(page.items[0]).not.toHaveProperty("brief.customerEmail");

    expect(
      await supplierRepository.respondToBrief(
        professionalId,
        briefId,
        venueId,
        {
          status: "quoted",
          quoteAmountInr: 125_000,
          responseNote: "Room hire and basic setup are included.",
        },
      ),
    ).toBe("success");

    const [response] = await db
      .select({
        status: eventBriefVenues.status,
        amount: eventBriefVenues.quoteAmountInr,
      })
      .from(eventBriefVenues)
      .where(
        and(
          eq(eventBriefVenues.eventBriefId, briefId),
          eq(eventBriefVenues.venueId, venueId),
        ),
      );
    expect(response).toEqual({ status: "quoted", amount: 125_000 });
    const [notification] = await db
      .select({
        recipientUserId: notifications.recipientUserId,
        type: notifications.type,
      })
      .from(notifications)
      .where(
        and(
          eq(notifications.eventBriefId, briefId),
          eq(notifications.eventBriefVenueId, venueId),
          eq(notifications.recipientUserId, customerId),
        ),
      );
    expect(notification).toEqual({
      recipientUserId: customerId,
      type: "event_brief_quote_received",
    });

    await db
      .update(venues)
      .set({ governanceStatus: "hidden" })
      .where(eq(venues.id, venueId));
    try {
      const hiddenPage = await supplierRepository.listBriefs(professionalId, {
        page: 1,
        pageSize: 10,
      });
      expect(hiddenPage.total).toBe(0);
      expect(
        await supplierRepository.respondToBrief(
          professionalId,
          briefId,
          venueId,
          {
            status: "declined",
            quoteAmountInr: null,
            responseNote: "This venue is currently unavailable.",
          },
        ),
      ).toBe("missing");
    } finally {
      await db
        .update(venues)
        .set({ governanceStatus: "active" })
        .where(eq(venues.id, venueId));
    }
  });

  it("keeps non-sample venue claims pending and rejects a duplicate claim", async () => {
    const venueId = venueIds[1];
    if (!venueId)
      throw new Error("Non-sample venue fixture was not initialized.");

    await db
      .update(venues)
      .set({ governanceStatus: "hidden" })
      .where(eq(venues.id, venueId));
    expect(
      await supplierRepository.claimVenue(professionalId, venueId, {
        businessRole: "Venue manager",
      }),
    ).toEqual({ type: "missing" });
    await db
      .update(venues)
      .set({ governanceStatus: "active" })
      .where(eq(venues.id, venueId));

    const first = await supplierRepository.claimVenue(professionalId, venueId, {
      businessRole: "Venue manager",
    });
    expect(first.type).toBe("success");
    if (first.type !== "success") return;
    expect(first.claim.status).toBe("pending");

    expect(
      await supplierRepository.claimVenue(professionalId, venueId, {
        businessRole: "Venue manager",
      }),
    ).toEqual({ type: "already_claimed" });
    const page = await supplierRepository.listBriefs(professionalId, {
      page: 1,
      pageSize: 10,
    });
    expect(page.items.some((item) => item.venueId === venueId)).toBe(false);
  });
});
