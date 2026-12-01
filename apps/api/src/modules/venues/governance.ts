import { and, asc, desc, eq, exists } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";
import type {
  AdminVenueClaimDto,
  AdminVenueDto,
  CventImportPreviewDto,
  VenueClaimReviewInput,
  VenueGovernanceInput,
  VenueIqCventDataset,
} from "@evently/shared";
import * as schema from "../../db/schema.js";
import {
  adminAuditLogs,
  cventImportRuns,
  notifications,
  professionalProfiles,
  providerApplications,
  venueClaims,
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
