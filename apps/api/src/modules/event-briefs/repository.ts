import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  inArray,
  isNull,
} from "drizzle-orm";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import type {
  NodePgDatabase,
  NodePgTransaction,
} from "drizzle-orm/node-postgres";
import type {
  AdminEventBriefListQuery,
  EventBriefAdminStatus,
  EventBriefCreateInput,
  EventBriefListQuery,
  EventBriefUpdateInput,
} from "@evently/shared";
import { canTransitionEventBriefAdminStatus } from "@evently/shared";
import * as schema from "../../db/schema.js";
import {
  adminAuditLogs,
  eventBriefVenues,
  eventBriefs,
  notifications,
  professionalProfiles,
  providerApplications,
  users,
  venueClaims,
  venues,
} from "../../db/schema.js";

type Database = NodePgDatabase<typeof schema>;
type Transaction = NodePgTransaction<
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;
type BriefRow = typeof eventBriefs.$inferSelect;
type VenueItemRow = typeof eventBriefVenues.$inferSelect;

export interface EventBriefAggregate {
  brief: BriefRow;
  venues: VenueItemRow[];
}

export type EventBriefResult =
  | { type: "success"; value: EventBriefAggregate }
  | { type: "missing" | "conflict" | "unavailable_venue" };

export type EventBriefCreateResult =
  | { type: "created" | "replayed"; value: EventBriefAggregate }
  | { type: "idempotency_conflict" }
  | { type: "unavailable_venue" };

export type AdminEventBriefResult =
  | { type: "success"; value: EventBriefAggregate }
  | { type: "missing" | "conflict" | "ineligible" };

function isIdempotencyUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const value = error as { code?: unknown; constraint?: unknown };
  return (
    value.code === "23505" &&
    value.constraint === "event_briefs_customer_idempotency_unique"
  );
}

function normalizedInput(input: EventBriefCreateInput | EventBriefUpdateInput) {
  return {
    eventName: input.title,
    segment: input.segment,
    eventType: input.eventType,
    city: input.city,
    eventDate: input.eventDate,
    timezone: input.timezone,
    dateFlexible: input.dateFlexible,
    expectedGuests: input.delegateCount,
    guestRoomsNeeded: input.guestRoomsNeeded ?? null,
    roomNights: input.roomNights ?? null,
    budgetInr: input.budgetInr ?? null,
    cateringPreference: input.cateringPreference?.trim() || null,
    avRequirements: input.avRequirements?.trim() || null,
    notes: input.notes?.trim() || null,
    shortlistedVenueIds: input.shortlistedVenueIds,
  };
}

function samePayload(
  existing: EventBriefAggregate,
  input: EventBriefCreateInput,
): boolean {
  const normalized = normalizedInput(input);
  const brief = existing.brief;
  return (
    brief.eventName === normalized.eventName &&
    brief.segment === normalized.segment &&
    brief.eventType === normalized.eventType &&
    brief.city === normalized.city &&
    brief.eventDate === normalized.eventDate &&
    brief.timezone === normalized.timezone &&
    brief.dateFlexible === normalized.dateFlexible &&
    brief.expectedGuests === normalized.expectedGuests &&
    brief.guestRoomsNeeded === normalized.guestRoomsNeeded &&
    brief.roomNights === normalized.roomNights &&
    brief.budgetInr === normalized.budgetInr &&
    brief.cateringPreference === normalized.cateringPreference &&
    brief.avRequirements === normalized.avRequirements &&
    brief.notes === normalized.notes &&
    existing.venues.length === normalized.shortlistedVenueIds.length &&
    existing.venues.every(
      (item, index) => item.venueId === normalized.shortlistedVenueIds[index],
    ) &&
    (brief.submittedAt !== null) === input.submitImmediately
  );
}

export class PostgresEventBriefRepository {
  constructor(private readonly database: Database) {}

  private async getAggregate(
    customerId: string,
    briefId: string,
  ): Promise<EventBriefAggregate | undefined> {
    const [brief] = await this.database
      .select()
      .from(eventBriefs)
      .where(
        and(
          eq(eventBriefs.id, briefId),
          eq(eventBriefs.customerId, customerId),
        ),
      )
      .limit(1);
    if (!brief) return undefined;
    const items = await this.database
      .select()
      .from(eventBriefVenues)
      .where(eq(eventBriefVenues.eventBriefId, brief.id))
      .orderBy(asc(eventBriefVenues.sortOrder));
    return { brief, venues: items };
  }

  private async notifyAdministrators(
    transaction: Transaction,
    briefId: string,
  ) {
    const administrators = await transaction
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, "admin"), eq(users.status, "active")));
    if (administrators.length === 0) return;
    await transaction
      .insert(notifications)
      .values(
        administrators.map(({ id }) => ({
          recipientUserId: id,
          eventBriefId: briefId,
          type: "event_brief_submitted" as const,
        })),
      )
      .onConflictDoNothing();
  }

  private async notifyApprovedVenueSuppliers(
    transaction: Transaction,
    briefId: string,
    venueIds: string[],
  ) {
    if (venueIds.length === 0) return;
    const suppliers = await transaction
      .select({ venueId: venueClaims.venueId, userId: users.id })
      .from(venueClaims)
      .innerJoin(
        professionalProfiles,
        eq(professionalProfiles.id, venueClaims.professionalProfileId),
      )
      .innerJoin(users, eq(users.id, professionalProfiles.userId))
      .where(
        and(
          inArray(venueClaims.venueId, venueIds),
          eq(venueClaims.status, "approved"),
          eq(users.role, "professional"),
          eq(users.status, "active"),
          exists(
            transaction
              .select({ one: providerApplications.id })
              .from(providerApplications)
              .where(
                and(
                  eq(providerApplications.userId, users.id),
                  eq(providerApplications.status, "approved"),
                ),
              ),
          ),
        ),
      );
    if (suppliers.length === 0) return;
    const eligibleVenueIds = [
      ...new Set(suppliers.map(({ venueId }) => venueId)),
    ];
    await transaction
      .update(eventBriefVenues)
      .set({ status: "sent", statusUpdatedAt: new Date() })
      .where(
        and(
          eq(eventBriefVenues.eventBriefId, briefId),
          inArray(eventBriefVenues.venueId, eligibleVenueIds),
          eq(eventBriefVenues.status, "shortlisted"),
        ),
      );
    await transaction
      .insert(notifications)
      .values(
        suppliers.map(({ userId: recipientUserId, venueId }) => ({
          recipientUserId,
          eventBriefId: briefId,
          eventBriefVenueId: venueId,
          type: "event_brief_submitted" as const,
        })),
      )
      .onConflictDoNothing();
  }

  async create(
    customerId: string,
    input: EventBriefCreateInput,
  ): Promise<EventBriefCreateResult> {
    const value = normalizedInput(input);
    const existing = await this.findByIdempotencyKey(
      customerId,
      input.idempotencyKey,
    );
    if (existing) {
      return samePayload(existing, input)
        ? { type: "replayed", value: existing }
        : { type: "idempotency_conflict" };
    }
    try {
      const result = await this.database.transaction(async (transaction) => {
        const eligibleVenues = await transaction
          .select({ id: venues.id })
          .from(venues)
          .where(
            and(
              inArray(venues.id, input.shortlistedVenueIds),
              eq(venues.isPublished, true),
              eq(venues.moderationStatus, "visible"),
              eq(venues.governanceStatus, "active"),
            ),
          )
          .orderBy(asc(venues.id))
          .for("update");
        if (eligibleVenues.length !== input.shortlistedVenueIds.length) {
          return { type: "unavailable_venue" as const };
        }
        const now = new Date();
        const [brief] = await transaction
          .insert(eventBriefs)
          .values({
            customerId,
            idempotencyKey: input.idempotencyKey,
            eventName: value.eventName,
            eventType: value.eventType,
            segment: value.segment,
            city: value.city,
            eventDate: value.eventDate,
            timezone: value.timezone,
            dateFlexible: value.dateFlexible,
            expectedGuests: value.expectedGuests,
            guestRoomsNeeded: value.guestRoomsNeeded,
            roomNights: value.roomNights,
            budgetInr: value.budgetInr,
            cateringPreference: value.cateringPreference,
            avRequirements: value.avRequirements,
            notes: value.notes,
            status: input.submitImmediately ? "submitted" : "draft",
            submittedAt: input.submitImmediately ? now : null,
            withdrawnAt: null,
          })
          .returning();
        if (!brief) throw new Error("Event brief insert returned no row.");

        const items = await transaction
          .insert(eventBriefVenues)
          .values(
            value.shortlistedVenueIds.map((venueId, index) => ({
              eventBriefId: brief.id,
              venueId,
              sortOrder: index + 1,
            })),
          )
          .returning();
        if (input.submitImmediately) {
          await this.notifyAdministrators(transaction, brief.id);
        }
        return { type: "created" as const, value: { brief, venues: items } };
      });
      return result;
    } catch (error) {
      if (!isIdempotencyUniqueViolation(error)) throw error;
      const existing = await this.findByIdempotencyKey(
        customerId,
        input.idempotencyKey,
      );
      if (!existing || !samePayload(existing, input)) {
        return { type: "idempotency_conflict" };
      }
      return { type: "replayed", value: existing };
    }
  }

  private async findByIdempotencyKey(
    customerId: string,
    idempotencyKey: string,
  ): Promise<EventBriefAggregate | undefined> {
    const [brief] = await this.database
      .select({ id: eventBriefs.id })
      .from(eventBriefs)
      .where(
        and(
          eq(eventBriefs.customerId, customerId),
          eq(eventBriefs.idempotencyKey, idempotencyKey),
        ),
      )
      .limit(1);
    return brief ? this.getAggregate(customerId, brief.id) : undefined;
  }

  async list(
    customerId: string,
    query: EventBriefListQuery,
  ): Promise<{ items: EventBriefAggregate[]; total: number }> {
    const [totalRow] = await this.database
      .select({ total: count() })
      .from(eventBriefs)
      .where(
        and(
          eq(eventBriefs.customerId, customerId),
          ...(query.status ? [eq(eventBriefs.status, query.status)] : []),
        ),
      );
    const rows = await this.database
      .select({ id: eventBriefs.id })
      .from(eventBriefs)
      .where(
        and(
          eq(eventBriefs.customerId, customerId),
          ...(query.status ? [eq(eventBriefs.status, query.status)] : []),
        ),
      )
      .orderBy(desc(eventBriefs.createdAt), desc(eventBriefs.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    const items = await Promise.all(
      rows.map((row) => this.getAggregate(customerId, row.id)),
    );
    return {
      items: items.filter(
        (item): item is EventBriefAggregate => item !== undefined,
      ),
      total: Number(totalRow?.total ?? 0),
    };
  }

  async find(
    customerId: string,
    briefId: string,
  ): Promise<EventBriefAggregate | undefined> {
    return this.getAggregate(customerId, briefId);
  }

  async listAdmin(
    query: AdminEventBriefListQuery,
  ): Promise<{ items: EventBriefAggregate[]; total: number }> {
    const filter = and(
      eq(eventBriefs.status, "submitted"),
      ...(query.adminStatus
        ? [eq(eventBriefs.adminStatus, query.adminStatus)]
        : []),
    );
    const [totalRow, rows] = await Promise.all([
      this.database.select({ total: count() }).from(eventBriefs).where(filter),
      this.database
        .select({ id: eventBriefs.id, customerId: eventBriefs.customerId })
        .from(eventBriefs)
        .where(filter)
        .orderBy(desc(eventBriefs.submittedAt), desc(eventBriefs.id))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
    ]);
    const items = await Promise.all(
      rows.map((row) => this.getAggregate(row.customerId, row.id)),
    );
    return {
      items: items.filter(
        (item): item is EventBriefAggregate => item !== undefined,
      ),
      total: Number(totalRow[0]?.total ?? 0),
    };
  }

  async findAdmin(briefId: string): Promise<EventBriefAggregate | undefined> {
    const [row] = await this.database
      .select({ customerId: eventBriefs.customerId })
      .from(eventBriefs)
      .where(
        and(eq(eventBriefs.id, briefId), eq(eventBriefs.status, "submitted")),
      )
      .limit(1);
    return row ? this.getAggregate(row.customerId, briefId) : undefined;
  }

  async updateAdminStatus(
    actorId: string,
    briefId: string,
    nextStatus: EventBriefAdminStatus,
  ): Promise<AdminEventBriefResult> {
    return this.database.transaction(async (transaction) => {
      const [admin] = await transaction
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.id, actorId),
            eq(users.role, "admin"),
            eq(users.status, "active"),
          ),
        )
        .for("update");
      if (!admin) return { type: "ineligible" };

      const [brief] = await transaction
        .select()
        .from(eventBriefs)
        .where(eq(eventBriefs.id, briefId))
        .for("update");
      if (!brief) return { type: "missing" };
      if (
        brief.status !== "submitted" ||
        !canTransitionEventBriefAdminStatus(brief.adminStatus, nextStatus)
      ) {
        return { type: "conflict" };
      }

      const now = new Date();
      const [updated] = await transaction
        .update(eventBriefs)
        .set({ adminStatus: nextStatus, updatedAt: now })
        .where(eq(eventBriefs.id, brief.id))
        .returning();
      if (!updated)
        throw new Error("Event brief status update returned no row.");

      await transaction.insert(adminAuditLogs).values({
        actorUserId: actorId,
        eventBriefId: brief.id,
        eventBriefAdminStatusBefore: brief.adminStatus,
        eventBriefAdminStatusAfter: nextStatus,
        action: "update_event_brief_status",
        createdAt: now,
      });

      const [existingNotification] = await transaction
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.eventBriefId, brief.id),
            eq(notifications.recipientUserId, brief.customerId),
            eq(notifications.type, "event_brief_status_changed"),
            isNull(notifications.eventBriefVenueId),
          ),
        )
        .for("update");
      if (existingNotification) {
        await transaction
          .update(notifications)
          .set({ createdAt: now, readAt: null })
          .where(eq(notifications.id, existingNotification.id));
      } else {
        await transaction.insert(notifications).values({
          recipientUserId: brief.customerId,
          eventBriefId: brief.id,
          type: "event_brief_status_changed",
          createdAt: now,
        });
      }

      const items = await transaction
        .select()
        .from(eventBriefVenues)
        .where(eq(eventBriefVenues.eventBriefId, brief.id))
        .orderBy(asc(eventBriefVenues.sortOrder));
      return { type: "success", value: { brief: updated, venues: items } };
    });
  }

  async updateDraft(
    customerId: string,
    briefId: string,
    input: EventBriefUpdateInput,
  ): Promise<EventBriefResult> {
    return this.database.transaction(async (transaction) => {
      const [brief] = await transaction
        .select()
        .from(eventBriefs)
        .where(
          and(
            eq(eventBriefs.id, briefId),
            eq(eventBriefs.customerId, customerId),
          ),
        )
        .for("update");
      if (!brief) return { type: "missing" };
      if (brief.status !== "draft") return { type: "conflict" };
      const eligibleVenues = await transaction
        .select({ id: venues.id })
        .from(venues)
        .where(
          and(
            inArray(venues.id, input.shortlistedVenueIds),
            eq(venues.isPublished, true),
            eq(venues.moderationStatus, "visible"),
            eq(venues.governanceStatus, "active"),
          ),
        )
        .orderBy(asc(venues.id))
        .for("update");
      if (eligibleVenues.length !== input.shortlistedVenueIds.length) {
        return { type: "unavailable_venue" };
      }
      const value = normalizedInput(input);
      const [updated] = await transaction
        .update(eventBriefs)
        .set({
          eventName: value.eventName,
          eventType: value.eventType,
          segment: value.segment,
          city: value.city,
          eventDate: value.eventDate,
          timezone: value.timezone,
          dateFlexible: value.dateFlexible,
          expectedGuests: value.expectedGuests,
          guestRoomsNeeded: value.guestRoomsNeeded,
          roomNights: value.roomNights,
          budgetInr: value.budgetInr,
          cateringPreference: value.cateringPreference,
          avRequirements: value.avRequirements,
          notes: value.notes,
          updatedAt: new Date(),
        })
        .where(eq(eventBriefs.id, brief.id))
        .returning();
      if (!updated) throw new Error("Event brief update returned no row.");
      await transaction
        .delete(eventBriefVenues)
        .where(eq(eventBriefVenues.eventBriefId, brief.id));
      const items = await transaction
        .insert(eventBriefVenues)
        .values(
          value.shortlistedVenueIds.map((venueId, index) => ({
            eventBriefId: brief.id,
            venueId,
            sortOrder: index + 1,
          })),
        )
        .returning();
      return { type: "success", value: { brief: updated, venues: items } };
    });
  }

  async submit(customerId: string, briefId: string): Promise<EventBriefResult> {
    return this.database.transaction(async (transaction) => {
      const [brief] = await transaction
        .select()
        .from(eventBriefs)
        .where(
          and(
            eq(eventBriefs.id, briefId),
            eq(eventBriefs.customerId, customerId),
          ),
        )
        .for("update");
      if (!brief) return { type: "missing" };
      if (brief.status !== "draft") return { type: "conflict" };
      const items = await transaction
        .select()
        .from(eventBriefVenues)
        .where(eq(eventBriefVenues.eventBriefId, brief.id))
        .orderBy(asc(eventBriefVenues.sortOrder));
      if (items.length === 0) return { type: "conflict" };
      const eligibleVenues = await transaction
        .select({ id: venues.id })
        .from(venues)
        .where(
          and(
            inArray(
              venues.id,
              items.map((item) => item.venueId),
            ),
            eq(venues.isPublished, true),
            eq(venues.moderationStatus, "visible"),
            eq(venues.governanceStatus, "active"),
          ),
        )
        .orderBy(asc(venues.id))
        .for("update");
      if (eligibleVenues.length !== items.length) {
        return { type: "unavailable_venue" };
      }
      const [updated] = await transaction
        .update(eventBriefs)
        .set({
          status: "submitted",
          submittedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(eventBriefs.id, brief.id))
        .returning();
      if (!updated) throw new Error("Event brief submission returned no row.");
      await this.notifyAdministrators(transaction, brief.id);
      await this.notifyApprovedVenueSuppliers(
        transaction,
        brief.id,
        items.map((item) => item.venueId),
      );
      return { type: "success", value: { brief: updated, venues: items } };
    });
  }

  async withdraw(
    customerId: string,
    briefId: string,
  ): Promise<EventBriefResult> {
    return this.database.transaction(async (transaction) => {
      const [brief] = await transaction
        .select()
        .from(eventBriefs)
        .where(
          and(
            eq(eventBriefs.id, briefId),
            eq(eventBriefs.customerId, customerId),
          ),
        )
        .for("update");
      if (!brief) return { type: "missing" };
      if (brief.status === "withdrawn") return { type: "conflict" };
      const [updated] = await transaction
        .update(eventBriefs)
        .set({
          status: "withdrawn",
          withdrawnAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(eventBriefs.id, brief.id))
        .returning();
      if (!updated) throw new Error("Event brief withdrawal returned no row.");
      const items = await transaction
        .update(eventBriefVenues)
        .set({ status: "withdrawn", statusUpdatedAt: new Date() })
        .where(eq(eventBriefVenues.eventBriefId, brief.id))
        .returning();
      return { type: "success", value: { brief: updated, venues: items } };
    });
  }
}
