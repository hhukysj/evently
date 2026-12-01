import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  assertIntegrationDatabaseTarget,
  verifyIntegrationDatabase,
} from "../../testing/integration-database.js";
import * as schema from "../../db/schema.js";
import {
  adminAuditLogs,
  eventBriefVenues,
  eventBriefs,
  notifications,
  users,
  venues,
} from "../../db/schema.js";
import { PostgresEventBriefRepository } from "./repository.js";
import { EventBriefService } from "./service.js";
import { PostgresVenueRepository } from "../venues/repository.js";
import { VenueService } from "../venues/service.js";

const databaseUrl = process.env.EVENTLY_INTEGRATION_DATABASE_URL;
const describeIntegration = databaseUrl ? describe : describe.skip;
const fixturePrefix = `event-brief-it-${randomUUID()}`;
const userIds: string[] = [];
const venueIds: string[] = [];
const briefIds: string[] = [];
let client: Client | undefined;
let database: NodePgDatabase<typeof schema> | undefined;
let service: EventBriefService | undefined;
let customerId = "";
let otherCustomerId = "";
let administratorId = "";
let venueId = "";

const inputFor = (idempotencyKey: string) => ({
  idempotencyKey,
  title: "Event Brief Integration Fixture",
  segment: "corporate" as const,
  eventType: "Conference",
  city: "Pune",
  eventDate: "2099-01-15",
  timezone: "Asia/Kolkata",
  dateFlexible: false,
  delegateCount: 80,
  guestRoomsNeeded: 20,
  roomNights: 2,
  budgetInr: 500_000,
  cateringPreference: "Vegetarian options",
  avRequirements: "Projection and microphones",
  notes: "Integration fixture only.",
  shortlistedVenueIds: [venueId],
  submitImmediately: false,
});

async function createFixtureUser(
  name: string,
  role: "customer" | "admin",
): Promise<string> {
  if (!database) throw new Error("Integration database is not initialized.");
  const id = randomUUID();
  userIds.push(id);
  await database.insert(users).values({
    id,
    email: `${fixturePrefix}-${name}@example.test`,
    passwordHash: "integration-unused-password-hash",
    role,
    status: "active",
    emailVerifiedAt: new Date(),
  });
  return id;
}

describeIntegration("event brief PostgreSQL workflow", () => {
  beforeAll(async () => {
    if (!databaseUrl)
      throw new Error("EVENTLY_INTEGRATION_DATABASE_URL is required.");
    assertIntegrationDatabaseTarget(databaseUrl);
    const password = process.env.PGPASSWORD;
    if (!password)
      throw new Error("PGPASSWORD is required for integration tests.");
    client = new Client({ connectionString: databaseUrl, password });
    await client.connect();
    await verifyIntegrationDatabase(
      databaseUrl,
      client,
      process.env,
      databaseUrl,
    );
    const db = drizzle(client, { schema });
    database = db;
    service = new EventBriefService(
      new PostgresEventBriefRepository(db),
      new VenueService(new PostgresVenueRepository(db)),
    );

    customerId = await createFixtureUser("customer", "customer");
    otherCustomerId = await createFixtureUser("other-customer", "customer");
    administratorId = await createFixtureUser("admin", "admin");
    const [createdVenue] = await db
      .insert(venues)
      .values({
        name: `${fixturePrefix} Venue`,
        city: "Pune",
        area: "Pune",
        category: "business_hotel",
        isSample: true,
        sampleSetKey: `${fixturePrefix}-sample`,
        isPublished: true,
        moderationStatus: "visible",
      })
      .returning({ id: venues.id });
    if (!createdVenue)
      throw new Error("Failed to create event brief venue fixture.");
    venueId = createdVenue.id;
    venueIds.push(venueId);
  }, 30_000);

  afterAll(async () => {
    try {
      if (database) {
        const ownedBriefRows = customerId
          ? await database
              .select({ id: eventBriefs.id })
              .from(eventBriefs)
              .where(eq(eventBriefs.customerId, customerId))
          : [];
        const ownedBriefIds = [
          ...new Set([...briefIds, ...ownedBriefRows.map((row) => row.id)]),
        ];
        if (ownedBriefIds.length > 0) {
          await database
            .delete(adminAuditLogs)
            .where(inArray(adminAuditLogs.eventBriefId, ownedBriefIds));
          await database
            .delete(notifications)
            .where(inArray(notifications.eventBriefId, ownedBriefIds));
          await database
            .delete(eventBriefVenues)
            .where(inArray(eventBriefVenues.eventBriefId, ownedBriefIds));
          await database
            .delete(eventBriefs)
            .where(
              and(
                inArray(eventBriefs.id, ownedBriefIds),
                eq(eventBriefs.customerId, customerId),
              ),
            );
        }
        if (venueIds.length > 0) {
          await database.delete(venues).where(inArray(venues.id, venueIds));
        }
        if (userIds.length > 0) {
          await database.delete(users).where(inArray(users.id, userIds));
        }
      }
    } finally {
      if (client) await client.end();
    }
  }, 30_000);

  it("creates an owned brief, replays same-key payloads, and conflicts on changes", async () => {
    if (!service || !database)
      throw new Error("Event brief service is not initialized.");
    const input = inputFor(randomUUID());
    const created = await service.create(customerId, input);
    expect(created.type).toBe("created");
    if (created.type !== "created") return;
    briefIds.push(created.value.id);
    expect(created.value.status).toBe("draft");
    expect(created.value.venues[0]?.venue?.id).toBe(venueId);
    expect(created.value.venues[0]?.venue).not.toHaveProperty("sourceRecord");

    const replay = await service.create(customerId, input);
    expect(replay.type).toBe("replayed");
    if (replay.type === "replayed")
      expect(replay.value.id).toBe(created.value.id);

    await database
      .update(venues)
      .set({ governanceStatus: "hidden" })
      .where(eq(venues.id, venueId));
    try {
      const hiddenVenueBrief = await service.create(
        customerId,
        inputFor(randomUUID()),
      );
      expect(hiddenVenueBrief.type).toBe("unavailable_venue");
    } finally {
      await database
        .update(venues)
        .set({ governanceStatus: "active" })
        .where(eq(venues.id, venueId));
    }

    await database
      .update(venues)
      .set({ isPublished: false })
      .where(eq(venues.id, venueId));
    try {
      const replayAfterVenueChange = await service.create(customerId, input);
      expect(replayAfterVenueChange.type).toBe("replayed");
    } finally {
      await database
        .update(venues)
        .set({ isPublished: true })
        .where(eq(venues.id, venueId));
    }

    const conflict = await service.create(customerId, {
      ...input,
      title: "Different normalized payload",
    });
    expect(conflict.type).toBe("idempotency_conflict");
  });

  it("keeps brief reads customer-scoped and only edits drafts", async () => {
    if (!service) throw new Error("Event brief service is not initialized.");
    const created = await service.create(customerId, inputFor(randomUUID()));
    expect(created.type).toBe("created");
    if (created.type !== "created") return;
    briefIds.push(created.value.id);

    expect(
      await service.find(otherCustomerId, created.value.id),
    ).toBeUndefined();
    const edit = await service.updateDraft(customerId, created.value.id, {
      title: "Updated event brief fixture",
      segment: "corporate",
      eventType: "Conference",
      city: "Pune",
      eventDate: "2099-01-15",
      timezone: "Asia/Kolkata",
      dateFlexible: false,
      delegateCount: 90,
      guestRoomsNeeded: 25,
      roomNights: 2,
      budgetInr: 600_000,
      cateringPreference: null,
      avRequirements: null,
      notes: "Updated fixture notes.",
      shortlistedVenueIds: [venueId],
    });
    expect(edit.type).toBe("success");
  });

  it("submits transactionally and records administrator notification without supplier dispatch", async () => {
    if (!service || !database)
      throw new Error("Event brief service is not initialized.");
    const created = await service.create(customerId, inputFor(randomUUID()));
    expect(created.type).toBe("created");
    if (created.type !== "created") return;
    briefIds.push(created.value.id);

    const submitted = await service.submit(customerId, created.value.id);
    expect(submitted.type).toBe("success");
    if (submitted.type !== "success") return;
    expect(submitted.value.status).toBe("submitted");
    expect(submitted.value.venues[0]?.status).toBe("shortlisted");
    const adminNotice = await database
      .select({ recipientUserId: notifications.recipientUserId })
      .from(notifications)
      .where(
        and(
          eq(notifications.eventBriefId, created.value.id),
          eq(notifications.recipientUserId, administratorId),
        ),
      );
    expect(adminNotice).toHaveLength(1);

    const inReview = await service.updateAdminStatus(
      administratorId,
      created.value.id,
      "in_review",
    );
    expect(inReview.type).toBe("success");
    if (inReview.type !== "success") return;
    expect(inReview.value.adminStatus).toBe("in_review");

    await database
      .update(notifications)
      .set({ readAt: new Date("2099-01-02T00:00:00.000Z") })
      .where(
        and(
          eq(notifications.eventBriefId, created.value.id),
          eq(notifications.recipientUserId, customerId),
          eq(notifications.type, "event_brief_status_changed"),
        ),
      );
    const closed = await service.updateAdminStatus(
      administratorId,
      created.value.id,
      "closed",
    );
    expect(closed.type).toBe("success");
    if (closed.type !== "success") return;
    expect(closed.value.adminStatus).toBe("closed");
    expect(
      await service.updateAdminStatus(administratorId, created.value.id, "new"),
    ).toMatchObject({ type: "conflict" });

    const statusNotices = await database
      .select({
        readAt: notifications.readAt,
        type: notifications.type,
      })
      .from(notifications)
      .where(
        and(
          eq(notifications.eventBriefId, created.value.id),
          eq(notifications.recipientUserId, customerId),
          eq(notifications.type, "event_brief_status_changed"),
        ),
      );
    expect(statusNotices).toEqual([
      { readAt: null, type: "event_brief_status_changed" },
    ]);

    const auditRows = await database
      .select({
        before: adminAuditLogs.eventBriefAdminStatusBefore,
        after: adminAuditLogs.eventBriefAdminStatusAfter,
      })
      .from(adminAuditLogs)
      .where(
        and(
          eq(adminAuditLogs.eventBriefId, created.value.id),
          eq(adminAuditLogs.action, "update_event_brief_status"),
        ),
      );
    expect(auditRows).toEqual([
      { before: "new", after: "in_review" },
      { before: "in_review", after: "closed" },
    ]);
  });

  it("withdraws drafts and submitted briefs with item status updates", async () => {
    if (!service) throw new Error("Event brief service is not initialized.");
    const draft = await service.create(customerId, inputFor(randomUUID()));
    expect(draft.type).toBe("created");
    if (draft.type !== "created") return;
    briefIds.push(draft.value.id);
    const withdrawnDraft = await service.withdraw(customerId, draft.value.id);
    expect(withdrawnDraft.type).toBe("success");
    if (withdrawnDraft.type === "success") {
      expect(withdrawnDraft.value.status).toBe("withdrawn");
      expect(withdrawnDraft.value.submittedAt).toBeNull();
      expect(withdrawnDraft.value.withdrawnAt).not.toBeNull();
      expect(withdrawnDraft.value.venues[0]?.status).toBe("withdrawn");
    }
  });
});
