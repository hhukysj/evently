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
import { createHash } from "node:crypto";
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
  VenueCsvImportPreviewInput,
  VenueCsvImportPreviewDto,
  VenueCsvImportPreviewRow,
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
  venueImportBatches,
} from "../../db/schema.js";
import { parseVenueCsv, type CsvImportRow } from "./csv-import.js";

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
  return {
    id: row.id,
    venueId: row.venueId,
    venueName: row.venueName,
    city: row.city,
    professionalProfileId: row.professionalProfileId,
    professionalName: row.professionalName,
    professionalSlug: row.professionalSlug,
    status: row.status,
    businessRole: row.businessRole,
    verificationNote: row.verificationNote,
    reviewNote: row.reviewNote,
    createdAt: row.createdAt.toISOString(),
  };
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

type CsvPlanOperation =
  | {
      type: "create_venue";
      rowNumber: number;
      legacyVenueIqId: number | null;
      venue: Record<string, unknown>;
      hall: Record<string, unknown> | null;
    }
  | {
      type: "update_venue";
      rowNumber: number;
      venueId: string;
      legacyVenueIqId: number;
      venue: Record<string, unknown>;
      hall: Record<string, unknown> | null;
      protectedVenueFields: string[];
      protectedHallFields: string[];
      hallId: string | null;
    };

function optionalInt(value: string, label: string): number | null | undefined {
  if (!value) return null;
  if (!/^\d+$/.test(value))
    throw new Error(`${label} must be a non-negative integer.`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed > 100_000) {
    throw new Error(`${label} is outside the allowed range.`);
  }
  return parsed;
}

function optionalNonnegativeNumber(
  value: string,
  label: string,
): number | null | undefined {
  if (!value) return null;
  if (!/^(?:\d+|\d*\.\d+)$/.test(value))
    throw new Error(`${label} must be non-negative.`);
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed > 10_000_000)
    throw new Error(`${label} is outside the allowed range.`);
  return parsed;
}

function optionalBool(
  value: string,
  label: string,
): boolean | null | undefined {
  if (!value) return null;
  const normalized = value.toLowerCase();
  if (normalized === "yes" || normalized === "true") return true;
  if (normalized === "no" || normalized === "false") return false;
  throw new Error(`${label} must be Yes, No, true, or false.`);
}

function httpsOptional(value: string, label: string): string | null {
  if (!value) return null;
  try {
    if (new URL(value).protocol !== "https:") throw new Error();
  } catch {
    throw new Error(`${label} must be an HTTPS URL.`);
  }
  return value;
}

function csvVenueValues(row: CsvImportRow): Record<string, unknown> {
  const categoryMap: Record<
    string,
    "five_star" | "four_star" | "business_hotel" | "resort"
  > = {
    "5 Star": "five_star",
    "4 Star": "four_star",
    "Business Hotel": "business_hotel",
    Resort: "resort",
  };
  const categoryRaw = row["Property Category"];
  const category =
    categoryMap[categoryRaw] ??
    (["five_star", "four_star", "business_hotel", "resort"].includes(
      categoryRaw,
    )
      ? categoryRaw
      : undefined);
  if (!category) throw new Error("Property Category is invalid.");
  const roomSourceMap: Record<
    string,
    "hotel" | "cvent" | "manual" | "adjacent" | "unverified"
  > = {
    Hotel: "hotel",
    Cvent: "cvent",
    Manual: "manual",
    Adjacent: "adjacent",
    Unverified: "unverified",
  };
  const roomSource =
    roomSourceMap[row["Room Data Source"]] ||
    (["hotel", "cvent", "manual", "adjacent", "unverified"].includes(
      row["Room Data Source"],
    )
      ? row["Room Data Source"]
      : "unverified");
  return {
    name: row["Hotel Name"],
    city: row["City"],
    area: row["Locality"] || "Unknown",
    category,
    guestRooms: optionalInt(row["Guest Rooms"], "Guest Rooms"),
    roomDataSource: roomSource,
    maxEventCapacity:
      optionalInt(
        row["Max Event Capacity (Pax)"],
        "Max Event Capacity (Pax)",
      ) ?? 0,
    indicativeRateInr: optionalInt(
      row["Indicative Room Rate (INR)"],
      "Indicative Room Rate (INR)",
    ),
    hasBreakoutRooms: optionalBool(row["Breakout Rooms"], "Breakout Rooms"),
    venueSummary:
      row["Venue Summary"] === "[CLEAR]" ? null : row["Venue Summary"] || null,
    photoUrl: httpsOptional(row["Hotel Photo URL"], "Hotel Photo URL"),
    sourceStatusLabel:
      row["Hotel Data Status"] === "[CLEAR]"
        ? null
        : row["Hotel Data Status"] || null,
    sourceUrl: httpsOptional(
      row["Official Hotel Source URL"],
      "Official Hotel Source URL",
    ),
    roomsSourceUrl: httpsOptional(
      row["Room Inventory Source URL"],
      "Room Inventory Source URL",
    ),
    cventUrl: httpsOptional(row["Cvent Venue URL"], "Cvent Venue URL"),
  };
}

function csvHallValues(row: CsvImportRow): Record<string, unknown> | null {
  const hallName = row["Hall / Space"];
  const hallKey = row["Hall Key"];
  if (!hallName && !hallKey) return null;
  if (!hallName)
    throw new Error(
      "Hall / Space is required when Hall Key or hall data is present.",
    );
  const verificationMap: Record<
    string,
    | "official_chart"
    | "official_schedule_pending"
    | "cvent_secondary"
    | "cvent_provisional"
    | "manual"
  > = {
    "Official chart": "official_chart",
    "Official schedule pending": "official_schedule_pending",
    "Cvent secondary": "cvent_secondary",
    "Cvent provisional": "cvent_provisional",
    Manual: "manual",
  };
  const verificationRaw = row["Hall Verification Status"];
  const verificationKind = verificationRaw
    ? (verificationMap[verificationRaw] ??
      ([
        "official_chart",
        "official_schedule_pending",
        "cvent_secondary",
        "cvent_provisional",
        "manual",
      ].includes(verificationRaw)
        ? verificationRaw
        : undefined))
    : undefined;
  if (verificationRaw && !verificationKind)
    throw new Error("Hall Verification Status is invalid.");
  return {
    hallKey,
    name: hallName,
    lengthFt: optionalNonnegativeNumber(row["Length (ft)"], "Length (ft)"),
    widthFt: optionalNonnegativeNumber(row["Width (ft)"], "Width (ft)"),
    heightFt: optionalNonnegativeNumber(row["Height (ft)"], "Height (ft)"),
    areaSqFt: optionalNonnegativeNumber(row["Area (sq ft)"], "Area (sq ft)"),
    theatre:
      optionalInt(row["Theatre"], "Theatre") === 0
        ? null
        : optionalInt(row["Theatre"], "Theatre"),
    classroom:
      optionalInt(row["Classroom"], "Classroom") === 0
        ? null
        : optionalInt(row["Classroom"], "Classroom"),
    banquet:
      optionalInt(row["Banquet"], "Banquet") === 0
        ? null
        : optionalInt(row["Banquet"], "Banquet"),
    ushape:
      optionalInt(row["U-Shape"], "U-Shape") === 0
        ? null
        : optionalInt(row["U-Shape"], "U-Shape"),
    conference:
      optionalInt(row["Conference"], "Conference") === 0
        ? null
        : optionalInt(row["Conference"], "Conference"),
    boardroom:
      optionalInt(row["Boardroom"], "Boardroom") === 0
        ? null
        : optionalInt(row["Boardroom"], "Boardroom"),
    cluster:
      optionalInt(row["Cluster"], "Cluster") === 0
        ? null
        : optionalInt(row["Cluster"], "Cluster"),
    reception:
      optionalInt(row["Reception"], "Reception") === 0
        ? null
        : optionalInt(row["Reception"], "Reception"),
    level:
      row["Floor / Level"] === "[CLEAR]" ? null : row["Floor / Level"] || null,
    divisibilityNote:
      row["Divisibility / Notes"] === "[CLEAR]"
        ? null
        : row["Divisibility / Notes"] || null,
    verificationKind: verificationKind ?? null,
    photoUrl: httpsOptional(row["Hall Photo URL"], "Hall Photo URL"),
    hallSourceUrl: httpsOptional(row["Hall Source URL"], "Hall Source URL"),
    cventCrosscheckUrl: httpsOptional(row["Cvent Hall URL"], "Cvent Hall URL"),
    dataQualityNote:
      row["Internal Verification Notes"] === "[CLEAR]"
        ? null
        : row["Internal Verification Notes"] || null,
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

  async previewCsvImport(
    actorId: string,
    input: VenueCsvImportPreviewInput,
  ): Promise<VenueCsvImportPreviewDto | "ineligible"> {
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
      const parsed = parseVenueCsv(input.csvText);
      if (parsed.type === "error") {
        const now = new Date();
        const hash = createHash("sha256").update(input.csvText).digest("hex");
        const [batch] = await tx
          .insert(venueImportBatches)
          .values({
            adminUserId: actorId,
            fileName: input.fileName,
            fileSha256: hash,
            format: "csv",
            status: "rejected",
            summary: {
              validRowCount: 0,
              rowErrorCount: 1,
              manualEditProtectedFieldCount: 0,
              manualEditConflictCount: 0,
              rows: [],
              rowErrors: [{ rowNumber: 1, message: parsed.message }],
              operations: [],
            },
            createdAt: now,
          })
          .returning();
        if (!batch) throw new Error("Rejected CSV batch could not be created.");
        await tx.insert(adminAuditLogs).values({
          actorUserId: actorId,
          venueImportBatchId: batch.id,
          action: "apply_venue_import",
          createdAt: now,
        });
        return this.csvBatchDto(batch);
      }

      const operations: CsvPlanOperation[] = [];
      const rows: VenueCsvImportPreviewRow[] = [];
      const rowErrors: Array<{ rowNumber: number; message: string }> = [];
      let protectedCount = 0;
      let conflictCount = 0;
      let createdVenueCount = 0;
      let updatedVenueCount = 0;
      let createdHallCount = 0;
      let updatedHallCount = 0;

      for (const csvRow of parsed.rows) {
        const values = csvRow.values;
        try {
          if (!values["Hotel Name"] || !values["City"])
            throw new Error("Hotel Name and City are required.");
          const venueValues = csvVenueValues(values);
          const hallValues = csvHallValues(values);
          const legacyRaw = values["Hotel ID"];
          const legacyId = legacyRaw ? Number(legacyRaw) : null;
          if (
            legacyRaw &&
            (!Number.isSafeInteger(legacyId) ||
              !legacyRaw.match(/^\d+$/) ||
              (legacyId ?? 0) <= 0)
          ) {
            throw new Error("Hotel ID must be a positive integer or blank.");
          }

          let venueId: string | null = null;
          let protectedVenueFields: string[] = [];
          if (legacyId !== null) {
            const [existing] = await tx
              .select()
              .from(venues)
              .where(eq(venues.legacyVenueIqId, legacyId))
              .limit(1);
            if (!existing)
              throw new Error(
                `Hotel ID ${legacyId} does not match an existing venue.`,
              );
            venueId = existing.id;
            const sourceRecord = isRecord(existing.sourceRecord)
              ? existing.sourceRecord
              : {};
            const manualEdit = isRecord(sourceRecord.manualEdit)
              ? sourceRecord.manualEdit
              : null;
            const changedFields = Array.isArray(manualEdit?.changedFields)
              ? manualEdit.changedFields.filter(
                  (field): field is string => typeof field === "string",
                )
              : [];
            protectedVenueFields = Object.keys(venueValues).filter((field) =>
              changedFields.includes(field),
            );
          }

          let hallId: string | null = null;
          let protectedHallFields: string[] = [];
          if (hallValues?.hallKey) {
            const [existingHall] = await tx
              .select()
              .from(venueHalls)
              .where(eq(venueHalls.hallKey, String(hallValues.hallKey)))
              .limit(1);
            if (existingHall) {
              hallId = existingHall.id;
              if (existingHall.manuallyEdited) {
                protectedHallFields = Object.keys(hallValues).filter(
                  (field) => field !== "hallKey",
                );
              }
            }
          }

          if (venueId) {
            const action = hallValues
              ? hallId
                ? "update_hall"
                : "create_hall"
              : "update_venue";
            rows.push({
              rowNumber: csvRow.rowNumber,
              hotelId: String(legacyId),
              venueName: String(venueValues.name),
              hallKey: hallValues?.hallKey ? String(hallValues.hallKey) : null,
              action,
              manualEditProtectedFields: [
                ...protectedVenueFields,
                ...protectedHallFields,
              ],
            });
            protectedCount +=
              protectedVenueFields.length + protectedHallFields.length;
            if (
              protectedVenueFields.length > 0 ||
              protectedHallFields.length > 0
            )
              conflictCount += 1;
            if (hallValues) {
              if (hallId) updatedHallCount += 1;
              else createdHallCount += 1;
            } else {
              updatedVenueCount += 1;
            }
            operations.push({
              type: "update_venue",
              rowNumber: csvRow.rowNumber,
              venueId,
              legacyVenueIqId: legacyId!,
              venue: venueValues,
              hall: hallValues,
              protectedVenueFields,
              protectedHallFields,
              hallId,
            });
          } else {
            if (legacyRaw)
              throw new Error("New venues require a blank Hotel ID.");
            rows.push({
              rowNumber: csvRow.rowNumber,
              hotelId: null,
              venueName: String(venueValues.name),
              hallKey: hallValues?.hallKey ? String(hallValues.hallKey) : null,
              action: hallValues ? "create_hall" : "create_venue",
              manualEditProtectedFields: [],
            });
            createdVenueCount += 1;
            if (hallValues) createdHallCount += 1;
            operations.push({
              type: "create_venue",
              rowNumber: csvRow.rowNumber,
              legacyVenueIqId: null,
              venue: venueValues,
              hall: hallValues,
            });
          }
        } catch (error) {
          rowErrors.push({
            rowNumber: csvRow.rowNumber,
            message:
              error instanceof Error ? error.message : "Row validation failed.",
          });
        }
      }
      const now = new Date();
      const hash = createHash("sha256").update(input.csvText).digest("hex");
      const summary = {
        validRowCount: rows.length,
        rowErrorCount: rowErrors.length,
        manualEditProtectedFieldCount: protectedCount,
        manualEditConflictCount: conflictCount,
        createdVenueCount,
        updatedVenueCount,
        createdHallCount,
        updatedHallCount,
        rows,
        rowErrors,
        operations,
      };
      const [batch] = await tx
        .insert(venueImportBatches)
        .values({
          adminUserId: actorId,
          fileName: input.fileName,
          fileSha256: hash,
          format: "csv",
          status: "previewed",
          summary,
          createdAt: now,
        })
        .returning();
      if (!batch) throw new Error("CSV import preview could not be created.");
      await tx.insert(adminAuditLogs).values({
        actorUserId: actorId,
        venueImportBatchId: batch.id,
        action: "preview_venue_import",
        createdAt: now,
      });
      return this.csvBatchDto(batch);
    });
  }

  private csvBatchDto(
    batch: typeof venueImportBatches.$inferSelect,
  ): VenueCsvImportPreviewDto {
    const summary = isRecord(batch.summary) ? batch.summary : {};
    return {
      id: batch.id,
      status: batch.status,
      fileName: batch.fileName,
      fileSha256: batch.fileSha256,
      validRowCount:
        typeof summary.validRowCount === "number" ? summary.validRowCount : 0,
      rowErrorCount:
        typeof summary.rowErrorCount === "number" ? summary.rowErrorCount : 0,
      manualEditProtectedFieldCount:
        typeof summary.manualEditProtectedFieldCount === "number"
          ? summary.manualEditProtectedFieldCount
          : 0,
      manualEditConflictCount:
        typeof summary.manualEditConflictCount === "number"
          ? summary.manualEditConflictCount
          : 0,
      createdVenueCount:
        typeof summary.createdVenueCount === "number"
          ? summary.createdVenueCount
          : 0,
      updatedVenueCount:
        typeof summary.updatedVenueCount === "number"
          ? summary.updatedVenueCount
          : 0,
      createdHallCount:
        typeof summary.createdHallCount === "number"
          ? summary.createdHallCount
          : 0,
      updatedHallCount:
        typeof summary.updatedHallCount === "number"
          ? summary.updatedHallCount
          : 0,
      rows: Array.isArray(summary.rows)
        ? (summary.rows as VenueCsvImportPreviewRow[])
        : [],
      rowErrors: Array.isArray(summary.rowErrors)
        ? (summary.rowErrors as Array<{ rowNumber: number; message: string }>)
        : [],
      createdAt: batch.createdAt.toISOString(),
      appliedAt: batch.appliedAt?.toISOString() ?? null,
      undoneAt: batch.undoneAt?.toISOString() ?? null,
    };
  }

  async listCsvImportBatches(
    actorId: string,
  ): Promise<VenueCsvImportPreviewDto[] | "ineligible"> {
    const [admin] = await this.database
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.id, actorId),
          eq(users.role, "admin"),
          eq(users.status, "active"),
        ),
      )
      .limit(1);
    if (!admin) return "ineligible";
    const batches = await this.database
      .select()
      .from(venueImportBatches)
      .orderBy(desc(venueImportBatches.createdAt), desc(venueImportBatches.id))
      .limit(100);
    return batches.map((batch) => this.csvBatchDto(batch));
  }

  async applyCsvImport(
    actorId: string,
    batchId: string,
  ): Promise<VenueCsvImportPreviewDto | "ineligible" | "missing" | "conflict"> {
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
      const [batch] = await tx
        .select()
        .from(venueImportBatches)
        .where(eq(venueImportBatches.id, batchId))
        .for("update");
      if (!batch) return "missing";
      if (batch.status !== "previewed") return "conflict";
      const summary = isRecord(batch.summary) ? batch.summary : {};
      const operations = Array.isArray(summary.operations)
        ? (summary.operations as CsvPlanOperation[])
        : [];
      const beforeVenues: Array<{
        id: string;
        values: Record<string, unknown>;
      }> = [];
      const beforeHalls: Array<{
        id: string;
        values: Record<string, unknown>;
      }> = [];
      const createdVenueIds: string[] = [];
      const createdHallIds: string[] = [];
      const now = new Date();

      for (const operation of operations) {
        if (operation.type === "create_venue") {
          const [createdVenue] = await tx
            .insert(venues)
            .values({
              name: String(operation.venue.name),
              city: String(operation.venue.city),
              area: String(operation.venue.area ?? "Unknown"),
              category: operation.venue
                .category as typeof venues.$inferInsert.category,
              guestRooms:
                typeof operation.venue.guestRooms === "number"
                  ? operation.venue.guestRooms
                  : null,
              roomDataSource: operation.venue
                .roomDataSource as typeof venues.$inferInsert.roomDataSource,
              maxEventCapacity:
                typeof operation.venue.maxEventCapacity === "number"
                  ? operation.venue.maxEventCapacity
                  : 0,
              indicativeRateInr:
                typeof operation.venue.indicativeRateInr === "number"
                  ? operation.venue.indicativeRateInr
                  : null,
              hasBreakoutRooms:
                typeof operation.venue.hasBreakoutRooms === "boolean"
                  ? operation.venue.hasBreakoutRooms
                  : null,
              venueSummary:
                typeof operation.venue.venueSummary === "string"
                  ? operation.venue.venueSummary
                  : null,
              photoUrl:
                typeof operation.venue.photoUrl === "string"
                  ? operation.venue.photoUrl
                  : null,
              sourceStatusLabel:
                typeof operation.venue.sourceStatusLabel === "string"
                  ? operation.venue.sourceStatusLabel
                  : null,
              sourceUrl:
                typeof operation.venue.sourceUrl === "string"
                  ? operation.venue.sourceUrl
                  : null,
              roomsSourceUrl:
                typeof operation.venue.roomsSourceUrl === "string"
                  ? operation.venue.roomsSourceUrl
                  : null,
              cventUrl:
                typeof operation.venue.cventUrl === "string"
                  ? operation.venue.cventUrl
                  : null,
              createdByUserId: actorId,
              updatedByUserId: actorId,
              createdAt: now,
              updatedAt: now,
            })
            .returning();
          if (!createdVenue)
            throw new Error("CSV venue insert returned no record.");
          createdVenueIds.push(createdVenue.id);
          if (operation.hall) {
            const hallValues = operation.hall;
            const [createdHall] = await tx
              .insert(venueHalls)
              .values({
                venueId: createdVenue.id,
                hallKey: String(
                  hallValues.hallKey ||
                    `M${createdVenue.id.slice(0, 8)}-${String(createdHallIds.length + 1).padStart(3, "0")}`,
                ),
                name: String(hallValues.name),
                lengthFt:
                  typeof hallValues.lengthFt === "number"
                    ? hallValues.lengthFt
                    : null,
                widthFt:
                  typeof hallValues.widthFt === "number"
                    ? hallValues.widthFt
                    : null,
                heightFt:
                  typeof hallValues.heightFt === "number"
                    ? hallValues.heightFt
                    : null,
                areaSqFt:
                  typeof hallValues.areaSqFt === "number"
                    ? hallValues.areaSqFt
                    : null,
                theatre:
                  typeof hallValues.theatre === "number"
                    ? hallValues.theatre
                    : null,
                classroom:
                  typeof hallValues.classroom === "number"
                    ? hallValues.classroom
                    : null,
                banquet:
                  typeof hallValues.banquet === "number"
                    ? hallValues.banquet
                    : null,
                ushape:
                  typeof hallValues.ushape === "number"
                    ? hallValues.ushape
                    : null,
                conference:
                  typeof hallValues.conference === "number"
                    ? hallValues.conference
                    : null,
                boardroom:
                  typeof hallValues.boardroom === "number"
                    ? hallValues.boardroom
                    : null,
                cluster:
                  typeof hallValues.cluster === "number"
                    ? hallValues.cluster
                    : null,
                reception:
                  typeof hallValues.reception === "number"
                    ? hallValues.reception
                    : null,
                level:
                  typeof hallValues.level === "string"
                    ? hallValues.level
                    : null,
                divisibilityNote:
                  typeof hallValues.divisibilityNote === "string"
                    ? hallValues.divisibilityNote
                    : null,
                verificationKind:
                  hallValues.verificationKind as typeof venueHalls.$inferInsert.verificationKind,
                photoUrl:
                  typeof hallValues.photoUrl === "string"
                    ? hallValues.photoUrl
                    : null,
                hallSourceUrl:
                  typeof hallValues.hallSourceUrl === "string"
                    ? hallValues.hallSourceUrl
                    : null,
                cventCrosscheckUrl:
                  typeof hallValues.cventCrosscheckUrl === "string"
                    ? hallValues.cventCrosscheckUrl
                    : null,
                dataQualityNote:
                  typeof hallValues.dataQualityNote === "string"
                    ? hallValues.dataQualityNote
                    : null,
                sourceSystem: "csv_import",
                manuallyEdited: false,
                createdAt: now,
                updatedAt: now,
              })
              .returning();
            if (!createdHall)
              throw new Error("CSV hall insert returned no record.");
            createdHallIds.push(createdHall.id);
          }
          continue;
        }

        const [beforeVenue] = await tx
          .select()
          .from(venues)
          .where(eq(venues.id, operation.venueId))
          .limit(1);
        if (!beforeVenue) continue;
        beforeVenues.push({
          id: beforeVenue.id,
          values: {
            name: beforeVenue.name,
            city: beforeVenue.city,
            area: beforeVenue.area,
            category: beforeVenue.category,
            guestRooms: beforeVenue.guestRooms,
            roomDataSource: beforeVenue.roomDataSource,
            maxEventCapacity: beforeVenue.maxEventCapacity,
            indicativeRateInr: beforeVenue.indicativeRateInr,
            hasBreakoutRooms: beforeVenue.hasBreakoutRooms,
            venueSummary: beforeVenue.venueSummary,
            photoUrl: beforeVenue.photoUrl,
            sourceStatusLabel: beforeVenue.sourceStatusLabel,
            sourceUrl: beforeVenue.sourceUrl,
            roomsSourceUrl: beforeVenue.roomsSourceUrl,
            cventUrl: beforeVenue.cventUrl,
            updatedByUserId: beforeVenue.updatedByUserId,
            updatedAt: beforeVenue.updatedAt,
          },
        });
        const venueUpdate: Record<string, unknown> = {};
        for (const [field, value] of Object.entries(operation.venue)) {
          if (!operation.protectedVenueFields.includes(field))
            venueUpdate[field] = value;
        }
        venueUpdate.updatedByUserId = actorId;
        venueUpdate.updatedAt = now;
        await tx
          .update(venues)
          .set(venueUpdate)
          .where(eq(venues.id, beforeVenue.id));

        if (operation.hall) {
          if (operation.hallId) {
            const [beforeHall] = await tx
              .select()
              .from(venueHalls)
              .where(eq(venueHalls.id, operation.hallId))
              .limit(1);
            if (beforeHall) {
              beforeHalls.push({
                id: beforeHall.id,
                values: {
                  hallKey: beforeHall.hallKey,
                  name: beforeHall.name,
                  lengthFt: beforeHall.lengthFt,
                  widthFt: beforeHall.widthFt,
                  heightFt: beforeHall.heightFt,
                  areaSqFt: beforeHall.areaSqFt,
                  theatre: beforeHall.theatre,
                  classroom: beforeHall.classroom,
                  banquet: beforeHall.banquet,
                  ushape: beforeHall.ushape,
                  conference: beforeHall.conference,
                  boardroom: beforeHall.boardroom,
                  cluster: beforeHall.cluster,
                  reception: beforeHall.reception,
                  level: beforeHall.level,
                  divisibilityNote: beforeHall.divisibilityNote,
                  verificationKind: beforeHall.verificationKind,
                  photoUrl: beforeHall.photoUrl,
                  hallSourceUrl: beforeHall.hallSourceUrl,
                  cventCrosscheckUrl: beforeHall.cventCrosscheckUrl,
                  dataQualityNote: beforeHall.dataQualityNote,
                  archivedAt: beforeHall.archivedAt,
                  sourceRecord: beforeHall.sourceRecord,
                  updatedAt: beforeHall.updatedAt,
                },
              });
              if (operation.protectedHallFields.length === 0) {
                const hallUpdate: Record<string, unknown> = {};
                for (const [field, value] of Object.entries(operation.hall)) {
                  if (field !== "hallKey") hallUpdate[field] = value;
                }
                hallUpdate.updatedAt = now;
                await tx
                  .update(venueHalls)
                  .set(hallUpdate)
                  .where(eq(venueHalls.id, beforeHall.id));
              }
            }
          } else {
            const hallValues = operation.hall;
            const [createdHall] = await tx
              .insert(venueHalls)
              .values({
                venueId: beforeVenue.id,
                hallKey: String(
                  hallValues.hallKey ||
                    `H${beforeVenue.legacyVenueIqId}-${String(createdHallIds.length + 1).padStart(3, "0")}`,
                ),
                name: String(hallValues.name),
                lengthFt:
                  typeof hallValues.lengthFt === "number"
                    ? hallValues.lengthFt
                    : null,
                widthFt:
                  typeof hallValues.widthFt === "number"
                    ? hallValues.widthFt
                    : null,
                heightFt:
                  typeof hallValues.heightFt === "number"
                    ? hallValues.heightFt
                    : null,
                areaSqFt:
                  typeof hallValues.areaSqFt === "number"
                    ? hallValues.areaSqFt
                    : null,
                theatre:
                  typeof hallValues.theatre === "number"
                    ? hallValues.theatre
                    : null,
                classroom:
                  typeof hallValues.classroom === "number"
                    ? hallValues.classroom
                    : null,
                banquet:
                  typeof hallValues.banquet === "number"
                    ? hallValues.banquet
                    : null,
                ushape:
                  typeof hallValues.ushape === "number"
                    ? hallValues.ushape
                    : null,
                conference:
                  typeof hallValues.conference === "number"
                    ? hallValues.conference
                    : null,
                boardroom:
                  typeof hallValues.boardroom === "number"
                    ? hallValues.boardroom
                    : null,
                cluster:
                  typeof hallValues.cluster === "number"
                    ? hallValues.cluster
                    : null,
                reception:
                  typeof hallValues.reception === "number"
                    ? hallValues.reception
                    : null,
                level:
                  typeof hallValues.level === "string"
                    ? hallValues.level
                    : null,
                divisibilityNote:
                  typeof hallValues.divisibilityNote === "string"
                    ? hallValues.divisibilityNote
                    : null,
                verificationKind:
                  hallValues.verificationKind as typeof venueHalls.$inferInsert.verificationKind,
                photoUrl:
                  typeof hallValues.photoUrl === "string"
                    ? hallValues.photoUrl
                    : null,
                hallSourceUrl:
                  typeof hallValues.hallSourceUrl === "string"
                    ? hallValues.hallSourceUrl
                    : null,
                cventCrosscheckUrl:
                  typeof hallValues.cventCrosscheckUrl === "string"
                    ? hallValues.cventCrosscheckUrl
                    : null,
                dataQualityNote:
                  typeof hallValues.dataQualityNote === "string"
                    ? hallValues.dataQualityNote
                    : null,
                sourceSystem: "csv_import",
                manuallyEdited: false,
                createdAt: now,
                updatedAt: now,
              })
              .returning();
            if (!createdHall)
              throw new Error("CSV hall insert returned no record.");
            createdHallIds.push(createdHall.id);
          }
        }
      }
      const afterSnapshot = {
        beforeVenues,
        beforeHalls,
        createdVenueIds,
        createdHallIds,
      };
      if (JSON.stringify(afterSnapshot).length > 5_242_880)
        throw new Error("Import snapshot exceeds the 5 MB safety limit.");
      const [applied] = await tx
        .update(venueImportBatches)
        .set({
          status: "applied",
          beforeSnapshot: afterSnapshot,
          afterSnapshot: summary,
          appliedAt: now,
        })
        .where(eq(venueImportBatches.id, batch.id))
        .returning();
      if (!applied) throw new Error("CSV import batch could not be applied.");
      await tx.insert(adminAuditLogs).values({
        actorUserId: actorId,
        venueImportBatchId: batch.id,
        action: "apply_venue_import",
        createdAt: now,
      });
      return this.csvBatchDto(applied);
    });
  }

  async undoCsvImport(
    actorId: string,
    batchId: string,
  ): Promise<VenueCsvImportPreviewDto | "ineligible" | "missing" | "conflict"> {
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
      const [batch] = await tx
        .select()
        .from(venueImportBatches)
        .where(eq(venueImportBatches.id, batchId))
        .for("update");
      if (!batch) return "missing";
      if (batch.status !== "applied") return "conflict";
      const snapshot = isRecord(batch.beforeSnapshot)
        ? batch.beforeSnapshot
        : {};
      const createdHallIds = Array.isArray(snapshot.createdHallIds)
        ? snapshot.createdHallIds.filter(
            (id): id is string => typeof id === "string",
          )
        : [];
      const createdVenueIds = Array.isArray(snapshot.createdVenueIds)
        ? snapshot.createdVenueIds.filter(
            (id): id is string => typeof id === "string",
          )
        : [];
      const beforeHalls = Array.isArray(snapshot.beforeHalls)
        ? snapshot.beforeHalls
        : [];
      const beforeVenues = Array.isArray(snapshot.beforeVenues)
        ? snapshot.beforeVenues
        : [];
      const now = new Date();

      for (const id of createdHallIds) {
        const [hall] = await tx
          .select()
          .from(venueHalls)
          .where(eq(venueHalls.id, id))
          .limit(1);
        if (
          hall &&
          !this.recordEditedAfter(hall.sourceRecord, batch.appliedAt)
        ) {
          await tx.delete(venueHalls).where(eq(venueHalls.id, id));
        }
      }
      for (const id of createdVenueIds) {
        const [venue] = await tx
          .select()
          .from(venues)
          .where(eq(venues.id, id))
          .limit(1);
        if (
          venue &&
          !this.recordEditedAfter(venue.sourceRecord, batch.appliedAt)
        ) {
          await tx.delete(venueHalls).where(eq(venueHalls.venueId, id));
          await tx.delete(venues).where(eq(venues.id, id));
        }
      }
      for (const entry of beforeHalls) {
        if (
          !isRecord(entry) ||
          typeof entry.id !== "string" ||
          !isRecord(entry.values)
        )
          continue;
        const [hall] = await tx
          .select()
          .from(venueHalls)
          .where(eq(venueHalls.id, entry.id))
          .limit(1);
        if (!hall) continue;
        if (this.recordEditedAfter(hall.sourceRecord, batch.appliedAt))
          continue;
        await tx
          .update(venueHalls)
          .set(entry.values)
          .where(eq(venueHalls.id, entry.id));
      }
      for (const entry of beforeVenues) {
        if (
          !isRecord(entry) ||
          typeof entry.id !== "string" ||
          !isRecord(entry.values)
        )
          continue;
        const [venue] = await tx
          .select()
          .from(venues)
          .where(eq(venues.id, entry.id))
          .limit(1);
        if (!venue) continue;
        const restore: Record<string, unknown> = {};
        const manualEdit =
          isRecord(venue.sourceRecord) &&
          isRecord(venue.sourceRecord.manualEdit)
            ? venue.sourceRecord.manualEdit
            : null;
        const changedFields =
          manualEdit && Array.isArray(manualEdit.changedFields)
            ? manualEdit.changedFields.filter(
                (field): field is string => typeof field === "string",
              )
            : [];
        for (const [field, value] of Object.entries(entry.values)) {
          if (
            field !== "updatedAt" &&
            field !== "updatedByUserId" &&
            !changedFields.includes(field)
          )
            restore[field] = value;
        }
        restore.updatedByUserId = actorId;
        restore.updatedAt = now;
        await tx.update(venues).set(restore).where(eq(venues.id, entry.id));
      }
      const [undone] = await tx
        .update(venueImportBatches)
        .set({
          status: "undone",
          undoneAt: now,
          undoneByUserId: actorId,
        })
        .where(eq(venueImportBatches.id, batch.id))
        .returning();
      if (!undone) throw new Error("CSV import batch could not be undone.");
      await tx.insert(adminAuditLogs).values({
        actorUserId: actorId,
        venueImportBatchId: batch.id,
        action: "undo_venue_import",
        createdAt: now,
      });
      return this.csvBatchDto(undone);
    });
  }

  private recordEditedAfter(
    sourceRecord: unknown,
    appliedAt: Date | null,
  ): boolean {
    if (
      !appliedAt ||
      !isRecord(sourceRecord) ||
      !isRecord(sourceRecord.manualEdit)
    )
      return false;
    const updatedAt = sourceRecord.manualEdit.updatedAt;
    if (typeof updatedAt !== "string") return false;
    const timestamp = new Date(updatedAt);
    return !Number.isNaN(timestamp.valueOf()) && timestamp >= appliedAt;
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
