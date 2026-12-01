import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";
import type {
  AdminVenueClaimDto,
  AdminVenueDto,
  AdminVenueHallInput,
  AdminVenueHallPatch,
  AdminVenueInput,
  AdminVenueManagementDto,
  AdminVenueOverviewDto,
  AdminVenuePatch,
  CventImportPreviewDto,
  VenueClaimReviewInput,
  VenueGovernanceInput,
  VenueIqCventDataset,
} from "@evently/shared";
import * as schema from "../../db/schema.js";
import {
  adminAuditLogs,
  cventImportRuns,
  eventBriefs,
  notifications,
  professionalProfiles,
  providerApplications,
  venueClaims,
  venueHalls,
  venues,
  users,
} from "../../db/schema.js";

type Database = NodePgDatabase<typeof schema>;
type ClaimOutcome =
  | { type: "success"; claim: AdminVenueClaimDto }
  | { type: "missing" | "conflict" | "ineligible" | "owner_exists" };
type ImportEntry = {
  venueId: string | null;
  legacyVenueIqId: number;
  venueName: string;
  status: "matched" | "unmatched";
  disagreedFields: string[];
  importValues: {
    url: string | null;
    retrievedOn: string | null;
    rooms: number | null;
    meetingSpaceSqFt: number | null;
    meetingRooms: number | null;
    largestRoomSqFt: number | null;
    dataQualityNote: string | null;
    roomsConflict: boolean;
    meetingSpaceInconsistent: boolean;
  };
};
const importEntrySchema = z.strictObject({
  venueId: z.uuid().nullable(),
  legacyVenueIqId: z.number().int().positive(),
  venueName: z.string().min(1).max(200),
  status: z.enum(["matched", "unmatched"]),
  disagreedFields: z.array(z.string().max(60)).max(10),
  importValues: z.strictObject({
    url: z.string().nullable(),
    retrievedOn: z.string().nullable(),
    rooms: z.number().int().nonnegative().nullable(),
    meetingSpaceSqFt: z.number().nonnegative().nullable(),
    meetingRooms: z.number().int().nonnegative().nullable(),
    largestRoomSqFt: z.number().nonnegative().nullable(),
    dataQualityNote: z.string().nullable(),
    roomsConflict: z.boolean(),
    meetingSpaceInconsistent: z.boolean(),
  }),
});

function adminClaimDto(row: {
  id: string;
  venueId: string;
  venueName: string;
  city: string;
  professionalProfileId: string;
  professionalName: string;
  professionalSlug: string;
  status: "pending" | "approved" | "rejected" | "revoked";
  businessRole: string;
  verificationNote: string | null;
  reviewNote: string | null;
  createdAt: Date;
}): AdminVenueClaimDto {
  return { ...row, createdAt: row.createdAt.toISOString() };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function manualEditRecord(
  sourceRecord: unknown,
  actorId: string,
  changedFields: string[],
  at: Date,
): Record<string, unknown> {
  const record = isRecord(sourceRecord) ? sourceRecord : {};
  return {
    ...record,
    manualEdit: {
      actorUserId: actorId,
      changedFields,
      updatedAt: at.toISOString(),
    },
  };
}

function venueHallDto(
  hall: typeof venueHalls.$inferSelect,
): AdminVenueManagementDto["halls"][number] {
  return {
    id: hall.id,
    archivedAt: hall.archivedAt?.toISOString() ?? null,
    hallKey: hall.hallKey,
    name: hall.name,
    lengthFt: hall.lengthFt,
    widthFt: hall.widthFt,
    heightFt: hall.heightFt,
    areaSqFt: hall.areaSqFt,
    theatre: hall.theatre,
    classroom: hall.classroom,
    banquet: hall.banquet,
    ushape: hall.ushape,
    boardroom: hall.boardroom,
    conference: hall.conference,
    cluster: hall.cluster,
    reception: hall.reception,
    level: hall.level,
    divisibilityNote: hall.divisibilityNote,
    spaceType: hall.spaceType,
    verificationKind: hall.verificationKind,
    verificationLabel: hall.verificationLabel,
    hallSourceUrl: hall.hallSourceUrl,
    sourceSystem: hall.sourceSystem,
    cventCrosscheckUrl: hall.cventCrosscheckUrl,
    manuallyEdited: hall.manuallyEdited,
    cventDisagreedFields: hall.cventDisagreedFields,
    cventFallbackFields: hall.cventFallbackFields,
    cventProvisionalReplacements: hall.cventProvisionalReplacements,
    duplicateOfHallId: hall.duplicateOfHallId,
    duplicateOfLabel: hall.duplicateOfLabel,
    sourceAnomaly: hall.sourceAnomaly,
    dimensionNote: hall.dimensionNote,
    dataQualityNote: hall.dataQualityNote,
  };
}

function venueManagementDto(
  venue: typeof venues.$inferSelect,
  halls: (typeof venueHalls.$inferSelect)[],
): AdminVenueManagementDto {
  return {
    id: venue.id,
    legacyVenueIqId: venue.legacyVenueIqId,
    name: venue.name,
    city: venue.city,
    area: venue.area,
    category: venue.category,
    guestRooms: venue.guestRooms,
    roomDataSource: venue.roomDataSource,
    adjacentHotelRooms: venue.adjacentHotelRooms,
    maxEventCapacity: venue.maxEventCapacity,
    capacityVerified: venue.capacityVerified,
    indicativeRateInr: venue.indicativeRateInr,
    hasBreakoutRooms: venue.hasBreakoutRooms,
    hasOutdoorSpace: venue.hasOutdoorSpace,
    venueSummary: venue.venueSummary,
    photoUrl: venue.photoUrl,
    photoLicenseStatus: venue.photoLicenseStatus,
    sourceStatusLabel: venue.sourceStatusLabel,
    sourceUrl: venue.sourceUrl,
    roomsSourceUrl: venue.roomsSourceUrl,
    roomsSourceNote: venue.roomsSourceNote,
    roomsVerified: venue.roomsVerified,
    capacitySourceUrl: venue.capacitySourceUrl,
    dataConfidence: venue.dataConfidence,
    cventUrl: venue.cventUrl,
    cventRetrievedOn: venue.cventRetrievedOn,
    cventRooms: venue.cventRooms,
    cventMeetingSpaceSqFt: venue.cventMeetingSpaceSqFt,
    cventMeetingRooms: venue.cventMeetingRooms,
    cventLargestRoomSqFt: venue.cventLargestRoomSqFt,
    cventNote: venue.cventNote,
    cventRoomsConflict: venue.cventRoomsConflict,
    cventMeetingSpaceInconsistent: venue.cventMeetingSpaceInconsistent,
    roomSourceIssue: venue.roomSourceIssue,
    isSample: venue.isSample,
    isPublished: venue.isPublished,
    moderationStatus: venue.moderationStatus,
    isFeatured: venue.isFeatured,
    governanceStatus: venue.governanceStatus,
    governanceNote: venue.governanceNote,
    halls: halls.map(venueHallDto),
  };
}

export class PostgresVenueGovernanceRepository {
  constructor(private readonly database: Database) {}

  async listClaims(): Promise<AdminVenueClaimDto[]> {
    const rows = await this.database
      .select({
        claim: venueClaims,
        venueName: venues.name,
        city: venues.city,
        professionalName: professionalProfiles.displayName,
        professionalSlug: professionalProfiles.slug,
      })
      .from(venueClaims)
      .innerJoin(venues, eq(venues.id, venueClaims.venueId))
      .innerJoin(
        professionalProfiles,
        eq(professionalProfiles.id, venueClaims.professionalProfileId),
      )
      .orderBy(desc(venueClaims.createdAt), desc(venueClaims.id))
      .limit(100);
    return rows.map(
      ({ claim, venueName, city, professionalName, professionalSlug }) =>
        adminClaimDto({
          ...claim,
          venueName,
          city,
          professionalName,
          professionalSlug,
        }),
    );
  }

  async reviewClaim(
    actorId: string,
    claimId: string,
    input: VenueClaimReviewInput,
  ): Promise<ClaimOutcome> {
    return this.database.transaction(async (tx) => {
      const [claimRef] = await tx
        .select({ venueId: venueClaims.venueId })
        .from(venueClaims)
        .where(eq(venueClaims.id, claimId))
        .limit(1);
      if (!claimRef) return { type: "missing" };
      // Every review for one venue serializes on this row before owner checks.
      const [venue] = await tx
        .select({ id: venues.id, name: venues.name, city: venues.city })
        .from(venues)
        .where(eq(venues.id, claimRef.venueId))
        .for("update");
      if (!venue) return { type: "missing" };
      const [claim] = await tx
        .select()
        .from(venueClaims)
        .where(eq(venueClaims.id, claimId))
        .for("update");
      if (!claim) return { type: "missing" };
      const [admin] = await tx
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
      const validTransition =
        (claim.status === "pending" &&
          (input.status === "approved" || input.status === "rejected")) ||
        (claim.status === "approved" && input.status === "revoked");
      if (!validTransition) {
        return { type: "conflict" };
      }

      const [profile] = await tx
        .select({
          userId: professionalProfiles.userId,
          name: professionalProfiles.displayName,
          slug: professionalProfiles.slug,
        })
        .from(professionalProfiles)
        .innerJoin(users, eq(users.id, professionalProfiles.userId))
        .where(eq(professionalProfiles.id, claim.professionalProfileId))
        .limit(1);
      if (!profile) return { type: "ineligible" };
      if (input.status === "approved") {
        const [eligible] = await tx
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              eq(users.id, profile.userId),
              eq(users.role, "professional"),
              eq(users.status, "active"),
              exists(
                tx
                  .select({ id: providerApplications.id })
                  .from(providerApplications)
                  .where(
                    and(
                      eq(providerApplications.userId, users.id),
                      eq(providerApplications.status, "approved"),
                    ),
                  ),
              ),
            ),
          )
          .limit(1);
        if (!eligible) return { type: "ineligible" };
        const [owner] = await tx
          .select({ id: venueClaims.id })
          .from(venueClaims)
          .where(
            and(
              eq(venueClaims.venueId, claim.venueId),
              eq(venueClaims.status, "approved"),
            ),
          )
          .limit(1);
        if (owner) return { type: "owner_exists" };
      }

      const now = new Date();
      const [updated] = await tx
        .update(venueClaims)
        .set({
          status: input.status,
          reviewNote: input.reviewNote,
          isDemoAutoApproved:
            input.status === "revoked" ? false : claim.isDemoAutoApproved,
          reviewedByUserId: actorId,
          reviewedAt: now,
          updatedAt: now,
        })
        .where(eq(venueClaims.id, claim.id))
        .returning();
      if (!updated) return { type: "conflict" };
      await tx.insert(notifications).values({
        recipientUserId: profile.userId,
        type: "venue_claim_reviewed",
        venueClaimId: claim.id,
      });
      await tx.insert(adminAuditLogs).values({
        actorUserId: actorId,
        venueId: claim.venueId,
        venueClaimId: claim.id,
        action: "review_venue_claim",
        createdAt: now,
      });
      return {
        type: "success",
        claim: adminClaimDto({
          ...updated,
          venueName: venue.name,
          city: venue.city,
          professionalName: profile.name,
          professionalSlug: profile.slug,
        }),
      };
    });
  }

  async listVenues(): Promise<AdminVenueDto[]> {
    return this.database
      .select({
        id: venues.id,
        name: venues.name,
        city: venues.city,
        area: venues.area,
        category: venues.category,
        isPublished: venues.isPublished,
        isFeatured: venues.isFeatured,
        governanceStatus: venues.governanceStatus,
        governanceNote: venues.governanceNote,
      })
      .from(venues)
      .orderBy(asc(venues.city), asc(venues.name), asc(venues.id))
      .limit(200);
  }

  async listVenueManagement(
    search?: string,
  ): Promise<AdminVenueManagementDto[]> {
    const filter = search
      ? or(
          ilike(venues.name, `%${search}%`),
          ilike(venues.city, `%${search}%`),
          ilike(venues.area, `%${search}%`),
        )
      : undefined;
    const rows = await this.database
      .select()
      .from(venues)
      .where(filter)
      .orderBy(asc(venues.city), asc(venues.name), asc(venues.id))
      .limit(1001);
    if (rows.length > 1000) {
      throw new Error("Venue management result exceeds the 1000-venue limit.");
    }
    if (rows.length === 0) return [];
    const hallRows = await this.database
      .select()
      .from(venueHalls)
      .where(
        inArray(
          venueHalls.venueId,
          rows.map((venue) => venue.id),
        ),
      )
      .orderBy(asc(venueHalls.venueId), asc(venueHalls.hallKey))
      .limit(5001);
    if (hallRows.length > 5000) {
      throw new Error("Venue management result exceeds the 5000-hall limit.");
    }
    const hallsByVenue = new Map<string, (typeof venueHalls.$inferSelect)[]>();
    for (const hall of hallRows) {
      const current = hallsByVenue.get(hall.venueId) ?? [];
      current.push(hall);
      hallsByVenue.set(hall.venueId, current);
    }
    return rows.map((venue) =>
      venueManagementDto(venue, hallsByVenue.get(venue.id) ?? []),
    );
  }

  async findVenueManagement(
    venueId: string,
  ): Promise<AdminVenueManagementDto | undefined> {
    const [venue] = await this.database
      .select()
      .from(venues)
      .where(eq(venues.id, venueId))
      .limit(1);
    if (!venue) return undefined;
    const halls = await this.database
      .select()
      .from(venueHalls)
      .where(eq(venueHalls.venueId, venueId))
      .orderBy(asc(venueHalls.hallKey))
      .limit(1001);
    if (halls.length > 1000) {
      throw new Error("Venue detail exceeds the 1000-hall limit.");
    }
    return venueManagementDto(venue, halls);
  }

  async createVenue(
    actorId: string,
    input: AdminVenueInput,
  ): Promise<AdminVenueManagementDto | "ineligible"> {
    const venueId = await this.database.transaction(async (tx) => {
      const [admin] = await tx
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
      if (!admin) return "ineligible";
      const now = new Date();
      const changedFields = Object.keys(input);
      const [created] = await tx
        .insert(venues)
        .values({
          ...input,
          roomDataSource:
            "guestRooms" in input || "adjacentHotelRooms" in input
              ? "manual"
              : "unverified",
          roomsVerified: false,
          capacityVerified: false,
          dataConfidence: "indicative",
          createdByUserId: actorId,
          updatedByUserId: actorId,
          sourceRecord: manualEditRecord({}, actorId, changedFields, now),
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: venues.id });
      if (!created) throw new Error("Venue insert returned no record.");
      await tx.insert(adminAuditLogs).values({
        actorUserId: actorId,
        venueId: created.id,
        action: "create_venue",
        createdAt: now,
      });
      return created.id;
    });
    if (venueId === "ineligible") return venueId;
    const result = await this.findVenueManagement(venueId);
    if (!result) throw new Error("Created venue could not be loaded.");
    return result;
  }

  async updateVenue(
    actorId: string,
    venueId: string,
    input: AdminVenuePatch,
  ): Promise<AdminVenueManagementDto | "ineligible" | undefined> {
    const outcome = await this.database.transaction(async (tx) => {
      const [venue] = await tx
        .select()
        .from(venues)
        .where(eq(venues.id, venueId))
        .for("update");
      if (!venue) return undefined;
      const [admin] = await tx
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
      if (!admin) return "ineligible";
      const now = new Date();
      const changedFields = Object.keys(input);
      const roomFieldsChanged =
        "guestRooms" in input ||
        "adjacentHotelRooms" in input ||
        "roomsSourceUrl" in input;
      const capacityFieldsChanged =
        "maxEventCapacity" in input || "capacitySourceUrl" in input;
      const sourceRecord = manualEditRecord(
        venue.sourceRecord,
        actorId,
        changedFields,
        now,
      );
      const [updated] = await tx
        .update(venues)
        .set({
          ...input,
          ...(roomFieldsChanged
            ? { roomDataSource: "manual" as const, roomsVerified: false }
            : {}),
          ...(capacityFieldsChanged ? { capacityVerified: false } : {}),
          ...(roomFieldsChanged || capacityFieldsChanged
            ? { dataConfidence: "indicative" as const }
            : {}),
          sourceRecord,
          updatedByUserId: actorId,
          updatedAt: now,
        })
        .where(eq(venues.id, venueId))
        .returning({ id: venues.id });
      if (!updated) return undefined;
      await tx.insert(adminAuditLogs).values({
        actorUserId: actorId,
        venueId,
        action: "update_venue",
        createdAt: now,
      });
      return updated.id;
    });
    if (outcome === undefined || outcome === "ineligible") return outcome;
    return this.findVenueManagement(outcome);
  }

  async createVenueHall(
    actorId: string,
    venueId: string,
    input: AdminVenueHallInput,
  ): Promise<
    AdminVenueManagementDto["halls"][number] | "ineligible" | undefined
  > {
    return this.database.transaction(async (tx) => {
      const [venue] = await tx
        .select({
          id: venues.id,
          legacyVenueIqId: venues.legacyVenueIqId,
        })
        .from(venues)
        .where(eq(venues.id, venueId))
        .for("update");
      if (!venue) return undefined;
      const [admin] = await tx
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
      if (!admin) return "ineligible";
      const existing = await tx
        .select({ hallKey: venueHalls.hallKey })
        .from(venueHalls)
        .where(eq(venueHalls.venueId, venueId));
      const prefix =
        venue.legacyVenueIqId === null
          ? `M${venue.id.slice(0, 8)}-`
          : `H${venue.legacyVenueIqId}-`;
      const used = new Set(existing.map(({ hallKey }) => hallKey));
      let suffix = existing.length + 1;
      let hallKey = `${prefix}${String(suffix).padStart(3, "0")}`;
      while (used.has(hallKey)) {
        suffix += 1;
        hallKey = `${prefix}${String(suffix).padStart(3, "0")}`;
      }
      const now = new Date();
      const [created] = await tx
        .insert(venueHalls)
        .values({
          venueId,
          hallKey,
          ...input,
          verificationKind: "manual",
          sourceSystem: "manual",
          manuallyEdited: true,
          verifiedAt: null,
          sourceRecord: manualEditRecord({}, actorId, Object.keys(input), now),
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      if (!created) throw new Error("Venue hall insert returned no record.");
      await tx.insert(adminAuditLogs).values({
        actorUserId: actorId,
        venueId,
        venueHallId: created.id,
        action: "create_venue_hall",
        createdAt: now,
      });
      return venueHallDto(created);
    });
  }

  async updateVenueHall(
    actorId: string,
    hallId: string,
    input: AdminVenueHallPatch,
  ): Promise<
    | AdminVenueManagementDto["halls"][number]
    | "ineligible"
    | "archived"
    | undefined
  > {
    return this.database.transaction(async (tx) => {
      const [hall] = await tx
        .select()
        .from(venueHalls)
        .where(eq(venueHalls.id, hallId))
        .for("update");
      if (!hall) return undefined;
      const [admin] = await tx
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
      if (!admin) return "ineligible";
      if (hall.archivedAt) return "archived";
      const now = new Date();
      const [updated] = await tx
        .update(venueHalls)
        .set({
          ...input,
          verificationKind: "manual",
          sourceSystem: "manual",
          manuallyEdited: true,
          verifiedAt: null,
          sourceRecord: manualEditRecord(
            hall.sourceRecord,
            actorId,
            Object.keys(input),
            now,
          ),
          updatedAt: now,
        })
        .where(eq(venueHalls.id, hallId))
        .returning();
      if (!updated) return undefined;
      await tx.insert(adminAuditLogs).values({
        actorUserId: actorId,
        venueId: hall.venueId,
        venueHallId: hallId,
        action: "update_venue_hall",
        createdAt: now,
      });
      return venueHallDto(updated);
    });
  }

  async archiveVenueHall(
    actorId: string,
    hallId: string,
  ): Promise<
    | AdminVenueManagementDto["halls"][number]
    | "ineligible"
    | "missing"
    | "conflict"
  > {
    return this.database.transaction(async (tx) => {
      const [admin] = await tx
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
      if (!admin) return "ineligible";
      const [hall] = await tx
        .select()
        .from(venueHalls)
        .where(eq(venueHalls.id, hallId))
        .for("update");
      if (!hall) return "missing";
      if (hall.archivedAt) return "conflict";
      const now = new Date();
      const [archived] = await tx
        .update(venueHalls)
        .set({ archivedAt: now, updatedAt: now })
        .where(eq(venueHalls.id, hallId))
        .returning();
      if (!archived) return "conflict";
      await tx.insert(adminAuditLogs).values({
        actorUserId: actorId,
        venueId: hall.venueId,
        venueHallId: hallId,
        action: "delete_venue_hall",
        createdAt: now,
      });
      return venueHallDto(archived);
    });
  }

  async restoreVenueHall(
    actorId: string,
    hallId: string,
  ): Promise<
    | AdminVenueManagementDto["halls"][number]
    | "ineligible"
    | "missing"
    | "conflict"
  > {
    return this.database.transaction(async (tx) => {
      const [admin] = await tx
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
      if (!admin) return "ineligible";
      const [hall] = await tx
        .select()
        .from(venueHalls)
        .where(eq(venueHalls.id, hallId))
        .for("update");
      if (!hall) return "missing";
      if (!hall.archivedAt) return "conflict";
      const now = new Date();
      const [restored] = await tx
        .update(venueHalls)
        .set({ archivedAt: null, updatedAt: now })
        .where(eq(venueHalls.id, hallId))
        .returning();
      if (!restored) return "conflict";
      await tx.insert(adminAuditLogs).values({
        actorUserId: actorId,
        venueId: hall.venueId,
        venueHallId: hallId,
        action: "restore_venue_hall",
        createdAt: now,
      });
      return venueHallDto(restored);
    });
  }

  async venueOverview(): Promise<AdminVenueOverviewDto> {
    const [
      venueCount,
      visibleHallCount,
      hiddenHallCount,
      duplicateCount,
      venueDiscrepancyCount,
      hallDiscrepancyCount,
      claimCount,
      briefCount,
    ] = await Promise.all([
      this.database.select({ total: count() }).from(venues),
      this.database
        .select({ total: count() })
        .from(venueHalls)
        .innerJoin(venues, eq(venues.id, venueHalls.venueId))
        .where(
          and(
            isNull(venueHalls.duplicateOfHallId),
            isNull(venueHalls.archivedAt),
            eq(venues.isPublished, true),
            eq(venues.moderationStatus, "visible"),
            eq(venues.governanceStatus, "active"),
          ),
        ),
      this.database
        .select({ total: count() })
        .from(venueHalls)
        .innerJoin(venues, eq(venues.id, venueHalls.venueId))
        .where(
          and(
            isNull(venueHalls.duplicateOfHallId),
            sql`(
                ${venueHalls.archivedAt} IS NOT NULL
                OR ${venues.isPublished} = false
                OR ${venues.moderationStatus} = 'hidden'
                OR ${venues.governanceStatus} <> 'active'
              )`,
          ),
        ),
      this.database
        .select({ total: count() })
        .from(venueHalls)
        .where(
          and(
            isNull(venueHalls.archivedAt),
            sql`${venueHalls.duplicateOfHallId} IS NOT NULL`,
          ),
        ),
      this.database
        .select({ total: count() })
        .from(venues)
        .where(
          sql`${venues.cventRoomsConflict} = true OR ${venues.cventMeetingSpaceInconsistent} = true`,
        ),
      this.database
        .select({ total: count() })
        .from(venueHalls)
        .where(
          and(
            isNull(venueHalls.archivedAt),
            sql`coalesce(cardinality(${venueHalls.cventDisagreedFields}), 0) > 0`,
          ),
        ),
      this.database
        .select({ total: count() })
        .from(venueClaims)
        .where(eq(venueClaims.status, "pending")),
      this.database
        .select({ total: count() })
        .from(eventBriefs)
        .where(eq(eventBriefs.status, "submitted")),
    ]);
    return {
      venues: venueCount[0]?.total ?? 0,
      visibleHalls: visibleHallCount[0]?.total ?? 0,
      hiddenHalls: hiddenHallCount[0]?.total ?? 0,
      flaggedDuplicates: duplicateCount[0]?.total ?? 0,
      cventDiscrepancies:
        (venueDiscrepancyCount[0]?.total ?? 0) +
        (hallDiscrepancyCount[0]?.total ?? 0),
      pendingClaims: claimCount[0]?.total ?? 0,
      pendingBriefs: briefCount[0]?.total ?? 0,
    };
  }

  async exportCventAudit() {
    const managed = await this.listVenueManagement();
    return managed.flatMap((venue) => {
      const hallDisagreements = venue.halls
        .filter(
          (hall) =>
            !hall.archivedAt && (hall.cventDisagreedFields?.length ?? 0) > 0,
        )
        .map((hall) => ({
          hallKey: hall.hallKey,
          hallName: hall.name,
          disagreedFields: hall.cventDisagreedFields ?? [],
        }));
      const venueDisagreements = [
        ...(venue.cventRoomsConflict ? ["rooms"] : []),
        ...(venue.cventMeetingSpaceInconsistent ? ["meetingSpaceSqFt"] : []),
      ];
      if (venueDisagreements.length === 0 && hallDisagreements.length === 0) {
        return [];
      }
      return [
        {
          venueId: venue.id,
          legacyVenueIqId: venue.legacyVenueIqId,
          venueName: venue.name,
          city: venue.city,
          masterRooms: venue.guestRooms,
          cventRooms: venue.cventRooms,
          cventRoomsConflict: venue.cventRoomsConflict,
          cventMeetingSpaceSqFt: venue.cventMeetingSpaceSqFt,
          cventMeetingRooms: venue.cventMeetingRooms,
          cventLargestRoomSqFt: venue.cventLargestRoomSqFt,
          venueDisagreedFields: venueDisagreements,
          hallDisagreements,
          cventUrl: venue.cventUrl,
          cventNote: venue.cventNote,
        },
      ];
    });
  }

  async updateGovernance(
    actorId: string,
    venueId: string,
    input: VenueGovernanceInput,
  ): Promise<AdminVenueDto | "ineligible" | undefined> {
    return this.database.transaction(async (tx) => {
      const [venue] = await tx
        .select({ id: venues.id })
        .from(venues)
        .where(eq(venues.id, venueId))
        .for("update");
      if (!venue) return undefined;
      const [admin] = await tx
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
      if (!admin) return "ineligible";
      const now = new Date();
      const [updated] = await tx
        .update(venues)
        .set({ ...input, updatedByUserId: actorId, updatedAt: now })
        .where(eq(venues.id, venueId))
        .returning({
          id: venues.id,
          name: venues.name,
          city: venues.city,
          area: venues.area,
          category: venues.category,
          isPublished: venues.isPublished,
          isFeatured: venues.isFeatured,
          governanceStatus: venues.governanceStatus,
          governanceNote: venues.governanceNote,
        });
      if (!updated) return undefined;
      const action =
        input.governanceStatus === "hidden"
          ? "hide_venue"
          : input.governanceStatus === "active"
            ? "restore_venue"
            : "update_venue";
      await tx.insert(adminAuditLogs).values({
        actorUserId: actorId,
        venueId,
        action,
        createdAt: now,
      });
      return updated;
    });
  }

  async createCventPreview(
    actorId: string,
    dataset: VenueIqCventDataset,
  ): Promise<CventImportPreviewDto | "ineligible"> {
    return this.database.transaction(async (tx) => {
      const [admin] = await tx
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
      if (!admin) return "ineligible";
      const existing = await tx
        .select({
          id: venues.id,
          legacyId: venues.legacyVenueIqId,
          name: venues.name,
          cventUrl: venues.cventUrl,
          rooms: venues.cventRooms,
          meetingSpace: venues.cventMeetingSpaceSqFt,
          meetingRooms: venues.cventMeetingRooms,
          largestRoom: venues.cventLargestRoomSqFt,
        })
        .from(venues);
      const indexed = new Map(
        existing.flatMap((venue) =>
          venue.legacyId === null ? [] : [[venue.legacyId, venue] as const],
        ),
      );
      const snapshot: ImportEntry[] = Object.entries(dataset).map(
        ([key, source]) => {
          const legacyVenueIqId = Number(key);
          const venue = indexed.get(legacyVenueIqId);
          const importValues = {
            url: source.url ?? null,
            retrievedOn: source.retrievedOn ?? null,
            rooms: source.rooms ?? null,
            meetingSpaceSqFt: source.meetingSpaceSqFt ?? null,
            meetingRooms: source.meetingRooms ?? null,
            largestRoomSqFt: source.largestRoomSqFt ?? null,
            dataQualityNote: source.dataQualityNote ?? null,
            roomsConflict: source.roomsConflict ?? false,
            meetingSpaceInconsistent: source.meetingSpaceInconsistent ?? false,
          };
          const disagreedFields = venue
            ? [
                ["url", venue.cventUrl, importValues.url],
                ["rooms", venue.rooms, importValues.rooms],
                [
                  "meetingSpaceSqFt",
                  venue.meetingSpace,
                  importValues.meetingSpaceSqFt,
                ],
                ["meetingRooms", venue.meetingRooms, importValues.meetingRooms],
                [
                  "largestRoomSqFt",
                  venue.largestRoom,
                  importValues.largestRoomSqFt,
                ],
              ].flatMap(([field, current, incoming]) =>
                current !== incoming ? [String(field)] : [],
              )
            : [];
          return {
            venueId: venue?.id ?? null,
            legacyVenueIqId,
            venueName: venue?.name ?? `Unmatched source record ${key}`,
            status: venue ? "matched" : "unmatched",
            disagreedFields,
            importValues,
          };
        },
      );
      const [run] = await tx
        .insert(cventImportRuns)
        .values({
          triggeredByUserId: actorId,
          sourceVenueCount: snapshot.length,
          matchedVenueCount: snapshot.filter((entry) => entry.venueId).length,
          matchedHallCount: 0,
          discrepancySummary: snapshot,
        })
        .returning();
      if (!run) throw new Error("Cvent preview could not be recorded.");
      await tx.insert(adminAuditLogs).values({
        actorUserId: actorId,
        cventImportRunId: run.id,
        action: "preview_venue_import",
      });
      return this.cventDto(run, snapshot);
    });
  }

  async applyCventPreview(
    actorId: string,
    runId: string,
  ): Promise<CventImportPreviewDto | "missing" | "conflict" | "ineligible"> {
    try {
      return await this.database.transaction(async (tx) => {
        const [run] = await tx
          .select()
          .from(cventImportRuns)
          .where(eq(cventImportRuns.id, runId))
          .for("update");
        if (!run) return "missing";
        if (run.status !== "previewed") return "conflict";
        const [admin] = await tx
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
        if (!admin) return "ineligible";
        const parsedEntries = z
          .array(importEntrySchema)
          .max(1000)
          .safeParse(run.discrepancySummary);
        if (!parsedEntries.success) {
          throw new Error("Stored Cvent preview is invalid.");
        }
        const entries: ImportEntry[] = parsedEntries.data;
        let updatedVenueCount = 0;
        for (const entry of entries) {
          if (!entry.venueId || entry.status !== "matched") continue;
          const [updated] = await tx
            .update(venues)
            .set({
              cventUrl: entry.importValues.url,
              cventRetrievedOn: entry.importValues.retrievedOn,
              cventRooms: entry.importValues.rooms,
              cventMeetingSpaceSqFt: entry.importValues.meetingSpaceSqFt,
              cventMeetingRooms: entry.importValues.meetingRooms,
              cventLargestRoomSqFt: entry.importValues.largestRoomSqFt,
              cventNote: entry.importValues.dataQualityNote,
              cventRoomsConflict: entry.importValues.roomsConflict,
              cventMeetingSpaceInconsistent:
                entry.importValues.meetingSpaceInconsistent,
              updatedByUserId: actorId,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(venues.id, entry.venueId),
                eq(venues.legacyVenueIqId, entry.legacyVenueIqId),
              ),
            )
            .returning({ id: venues.id });
          if (updated) updatedVenueCount += 1;
        }
        const [applied] = await tx
          .update(cventImportRuns)
          .set({ status: "applied", updatedVenueCount })
          .where(eq(cventImportRuns.id, run.id))
          .returning();
        if (!applied) return "conflict";
        await tx.insert(adminAuditLogs).values({
          actorUserId: actorId,
          cventImportRunId: run.id,
          action: "apply_venue_import",
        });
        return this.cventDto(applied, entries);
      });
    } catch (error) {
      await this.database
        .update(cventImportRuns)
        .set({ status: "failed" })
        .where(
          and(
            eq(cventImportRuns.id, runId),
            eq(cventImportRuns.status, "previewed"),
          ),
        )
        .catch(() => undefined);
      throw error;
    }
  }

  private cventDto(
    run: typeof cventImportRuns.$inferSelect,
    entries: ImportEntry[],
  ): CventImportPreviewDto {
    return {
      id: run.id,
      status: run.status,
      sourceVenueCount: run.sourceVenueCount,
      matchedVenueCount: run.matchedVenueCount,
      updatedVenueCount: run.updatedVenueCount,
      matchedHallCount: run.matchedHallCount,
      createdAt: run.createdAt.toISOString(),
      discrepancies: entries.map((entry) => ({
        venueId: entry.venueId,
        legacyVenueIqId: entry.legacyVenueIqId,
        venueName: entry.venueName,
        status: entry.status,
        disagreedFields: entry.disagreedFields,
      })),
    };
  }
}
