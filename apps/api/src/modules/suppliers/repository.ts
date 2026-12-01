import { and, asc, count, desc, eq, exists, inArray } from "drizzle-orm";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { NodePgTransaction } from "drizzle-orm/node-postgres";
import type {
  SupplierBriefQuery,
  SupplierGalleryItem,
  SupplierProfilePreview,
  SupplierPromotion,
  SupplierQuoteInput,
  VenueClaimDto,
  VenueClaimInput,
} from "@evently/shared";
import * as schema from "../../db/schema.js";
import {
  eventBriefVenues,
  eventBriefs,
  notifications,
  professionalProfiles,
  providerApplications,
  serviceListings,
  users,
  venueClaims,
  venues,
} from "../../db/schema.js";

type Database = NodePgDatabase<typeof schema>;
type Transaction = NodePgTransaction<
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;
type ClaimStatus = typeof venueClaims.$inferSelect.status;

export type ClaimResult =
  | { type: "success"; claim: VenueClaimDto }
  | { type: "missing" | "ineligible" | "already_claimed" };

export type QuoteResult = "success" | "missing" | "ineligible" | "conflict";

const claimDto = (row: {
  id: string;
  venueId: string;
  venueName: string;
  city: string;
  status: ClaimStatus;
  businessRole: string;
  createdAt: Date;
  reviewedAt: Date | null;
}): VenueClaimDto => ({
  id: row.id,
  venueId: row.venueId,
  venueName: row.venueName,
  city: row.city,
  status: row.status,
  businessRole: row.businessRole,
  createdAt: row.createdAt.toISOString(),
  reviewedAt: row.reviewedAt?.toISOString() ?? null,
});

export class PostgresSupplierRepository {
  constructor(private readonly database: Database) {}

  private async eligibleProfile(userId: string) {
    const [profile] = await this.database
      .select({ id: professionalProfiles.id, userId: users.id })
      .from(professionalProfiles)
      .innerJoin(users, eq(users.id, professionalProfiles.userId))
      .where(
        and(
          eq(users.id, userId),
          eq(users.role, "professional"),
          eq(users.status, "active"),
          exists(
            this.database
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
      )
      .limit(1);
    return profile;
  }

  async claimVenue(
    userId: string,
    venueId: string,
    input: VenueClaimInput,
  ): Promise<ClaimResult> {
    return this.database.transaction(async (transaction) => {
      const [profile] = await transaction
        .select({ id: professionalProfiles.id })
        .from(professionalProfiles)
        .innerJoin(users, eq(users.id, professionalProfiles.userId))
        .where(
          and(
            eq(professionalProfiles.userId, userId),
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
        )
        .for("update");
      if (!profile) return { type: "ineligible" };

      const [venue] = await transaction
        .select()
        .from(venues)
        .where(
          and(
            eq(venues.id, venueId),
            eq(venues.isPublished, true),
            eq(venues.moderationStatus, "visible"),
            eq(venues.governanceStatus, "active"),
          ),
        )
        .for("update");
      if (!venue) return { type: "missing" };

      const [existing] = await transaction
        .select()
        .from(venueClaims)
        .where(
          and(
            eq(venueClaims.venueId, venueId),
            eq(venueClaims.professionalProfileId, profile.id),
          ),
        )
        .for("update");
      if (existing) {
        return { type: "already_claimed" };
      }

      const [approvedClaim] = await transaction
        .select({ id: venueClaims.id })
        .from(venueClaims)
        .where(
          and(
            eq(venueClaims.venueId, venueId),
            eq(venueClaims.status, "approved"),
          ),
        )
        .limit(1);
      if (approvedClaim) return { type: "already_claimed" };

      const demoApproved = venue.isSample && venue.sampleSetKey !== null;
      const now = new Date();
      const [claim] = await transaction
        .insert(venueClaims)
        .values({
          venueId,
          professionalProfileId: profile.id,
          status: demoApproved ? "approved" : "pending",
          businessRole: input.businessRole,
          verificationNote: input.verificationNote ?? null,
          isDemoAutoApproved: demoApproved,
          reviewedAt: demoApproved ? now : null,
        })
        .returning();
      if (!claim) throw new Error("Venue claim insert returned no row.");

      if (demoApproved) {
        await this.dispatchSubmittedBriefs(transaction, venueId, userId);
      }
      return {
        type: "success",
        claim: claimDto({ ...claim, venueName: venue.name, city: venue.city }),
      };
    });
  }

  async listOwnClaims(userId: string): Promise<VenueClaimDto[]> {
    const profile = await this.eligibleProfile(userId);
    if (!profile) return [];
    const rows = await this.database
      .select({ claim: venueClaims, venueName: venues.name, city: venues.city })
      .from(venueClaims)
      .innerJoin(venues, eq(venues.id, venueClaims.venueId))
      .where(eq(venueClaims.professionalProfileId, profile.id))
      .orderBy(desc(venueClaims.createdAt), desc(venueClaims.id));
    return rows.map(({ claim, venueName, city }) =>
      claimDto({ ...claim, venueName, city }),
    );
  }

  async listBriefs(userId: string, query: SupplierBriefQuery) {
    const profile = await this.eligibleProfile(userId);
    if (!profile) return { items: [], total: 0 };
    const filter = and(
      eq(venueClaims.professionalProfileId, profile.id),
      eq(venueClaims.status, "approved"),
      eq(eventBriefs.status, "submitted"),
      inArray(eventBriefVenues.status, ["sent", "quoted", "declined"]),
      eq(venues.isPublished, true),
      eq(venues.moderationStatus, "visible"),
      eq(venues.governanceStatus, "active"),
    );
    const [totalRow, rows] = await Promise.all([
      this.database
        .select({ total: count() })
        .from(eventBriefVenues)
        .innerJoin(
          eventBriefs,
          eq(eventBriefs.id, eventBriefVenues.eventBriefId),
        )
        .innerJoin(
          venueClaims,
          eq(venueClaims.venueId, eventBriefVenues.venueId),
        )
        .innerJoin(venues, eq(venues.id, eventBriefVenues.venueId))
        .where(filter),
      this.database
        .select({ item: eventBriefVenues, brief: eventBriefs, venue: venues })
        .from(eventBriefVenues)
        .innerJoin(
          eventBriefs,
          eq(eventBriefs.id, eventBriefVenues.eventBriefId),
        )
        .innerJoin(venues, eq(venues.id, eventBriefVenues.venueId))
        .innerJoin(venueClaims, eq(venueClaims.venueId, venues.id))
        .where(filter)
        .orderBy(desc(eventBriefs.submittedAt), asc(eventBriefVenues.sortOrder))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
    ]);
    return {
      total: Number(totalRow[0]?.total ?? 0),
      items: rows.map(({ item, brief, venue }) => ({
        eventBriefId: brief.id,
        venueId: venue.id,
        venueName: venue.name,
        city: venue.city,
        status: item.status as "sent" | "quoted" | "declined",
        responseAt: item.responseAt?.toISOString() ?? null,
        quoteAmountInr: item.quoteAmountInr,
        responseNote: item.responseNote,
        brief: {
          title: brief.eventName,
          segment: brief.segment,
          eventType: brief.eventType,
          city: brief.city,
          eventDate: brief.eventDate,
          timezone: brief.timezone,
          dateFlexible: brief.dateFlexible,
          expectedGuests: brief.expectedGuests,
          guestRoomsNeeded: brief.guestRoomsNeeded,
          roomNights: brief.roomNights,
          budgetInr: brief.budgetInr,
          cateringPreference: brief.cateringPreference,
          avRequirements: brief.avRequirements,
        },
      })),
    };
  }

  async respondToBrief(
    userId: string,
    briefId: string,
    venueId: string,
    input: SupplierQuoteInput,
  ): Promise<QuoteResult> {
    return this.database.transaction(async (transaction) => {
      const [profile] = await transaction
        .select({ id: professionalProfiles.id })
        .from(professionalProfiles)
        .innerJoin(users, eq(users.id, professionalProfiles.userId))
        .where(
          and(
            eq(professionalProfiles.userId, userId),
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
        )
        .limit(1);
      if (!profile) return "ineligible";

      const [claim] = await transaction
        .select({ id: venueClaims.id })
        .from(venueClaims)
        .innerJoin(venues, eq(venues.id, venueClaims.venueId))
        .where(
          and(
            eq(venueClaims.venueId, venueId),
            eq(venueClaims.professionalProfileId, profile.id),
            eq(venueClaims.status, "approved"),
            eq(venues.isPublished, true),
            eq(venues.moderationStatus, "visible"),
            eq(venues.governanceStatus, "active"),
          ),
        )
        .for("update");
      if (!claim) return "missing";

      const [brief] = await transaction
        .select({ id: eventBriefs.id, customerId: eventBriefs.customerId })
        .from(eventBriefs)
        .where(
          and(eq(eventBriefs.id, briefId), eq(eventBriefs.status, "submitted")),
        )
        .for("update");
      if (!brief) return "missing";
      const [item] = await transaction
        .select()
        .from(eventBriefVenues)
        .where(
          and(
            eq(eventBriefVenues.eventBriefId, briefId),
            eq(eventBriefVenues.venueId, venueId),
          ),
        )
        .for("update");
      if (!item) return "missing";
      if (item.status === "withdrawn") return "conflict";

      await transaction
        .update(eventBriefVenues)
        .set({
          status: input.status,
          quoteAmountInr: input.quoteAmountInr,
          responseNote: input.responseNote,
          responseAt: new Date(),
          statusUpdatedAt: new Date(),
        })
        .where(
          and(
            eq(eventBriefVenues.eventBriefId, briefId),
            eq(eventBriefVenues.venueId, venueId),
          ),
        );
      await transaction
        .insert(notifications)
        .values({
          recipientUserId: brief.customerId,
          eventBriefId: briefId,
          eventBriefVenueId: venueId,
          type: "event_brief_quote_received",
        })
        .onConflictDoNothing();
      return "success";
    });
  }

  private async dispatchSubmittedBriefs(
    transaction: Transaction,
    venueId: string,
    recipientUserId: string,
  ) {
    const pending = await transaction
      .select({ eventBriefId: eventBriefVenues.eventBriefId })
      .from(eventBriefVenues)
      .innerJoin(eventBriefs, eq(eventBriefs.id, eventBriefVenues.eventBriefId))
      .where(
        and(
          eq(eventBriefVenues.venueId, venueId),
          eq(eventBriefs.status, "submitted"),
          eq(eventBriefVenues.status, "shortlisted"),
        ),
      );
    if (pending.length === 0) return;
    const ids = [...new Set(pending.map(({ eventBriefId }) => eventBriefId))];
    await transaction
      .update(eventBriefVenues)
      .set({ status: "sent", statusUpdatedAt: new Date() })
      .where(
        and(
          inArray(eventBriefVenues.eventBriefId, ids),
          eq(eventBriefVenues.venueId, venueId),
          eq(eventBriefVenues.status, "shortlisted"),
        ),
      );
    await transaction
      .insert(notifications)
      .values(
        ids.map((eventBriefId) => ({
          recipientUserId,
          eventBriefId,
          eventBriefVenueId: venueId,
          type: "event_brief_submitted" as const,
        })),
      )
      .onConflictDoNothing();
  }

  async updateProfile(
    userId: string,
    gallery: SupplierGalleryItem[] | undefined,
    promotions: SupplierPromotion[] | undefined,
  ) {
    const eligible = await this.eligibleProfile(userId);
    if (!eligible) return false;
    const [updated] = await this.database
      .update(professionalProfiles)
      .set({
        ...(gallery === undefined ? {} : { supplierGallery: gallery }),
        ...(promotions === undefined ? {} : { supplierPromotions: promotions }),
        updatedAt: new Date(),
      })
      .where(eq(professionalProfiles.id, eligible.id))
      .returning({ id: professionalProfiles.id });
    return updated !== undefined;
  }

  async ownPreview(
    userId: string,
  ): Promise<SupplierProfilePreview | undefined> {
    const eligible = await this.eligibleProfile(userId);
    if (!eligible) return undefined;
    const [profile] = await this.database
      .select()
      .from(professionalProfiles)
      .innerJoin(users, eq(users.id, professionalProfiles.userId))
      .where(
        and(
          eq(professionalProfiles.userId, userId),
          eq(users.status, "active"),
          eq(users.role, "professional"),
        ),
      )
      .limit(1);
    if (!profile) return undefined;
    const listings = await this.database
      .select()
      .from(serviceListings)
      .where(
        eq(
          serviceListings.professionalProfileId,
          profile.professional_profiles.id,
        ),
      )
      .orderBy(desc(serviceListings.updatedAt), desc(serviceListings.id));
    return {
      profile: {
        displayName: profile.professional_profiles.displayName,
        slug: profile.professional_profiles.slug,
        headline: profile.professional_profiles.headline,
        bio: profile.professional_profiles.bio,
        city: profile.professional_profiles.city,
        region: profile.professional_profiles.region,
        country: profile.professional_profiles.country,
        status: profile.professional_profiles.status,
        isSample: profile.professional_profiles.isSample,
        gallery: profile.professional_profiles.supplierGallery,
        promotions: profile.professional_profiles.supplierPromotions,
      },
      listings: listings.map((listing) => ({
        id: listing.id,
        title: listing.title,
        description: listing.description,
        city: listing.city,
        region: listing.region,
        visibility: listing.visibility,
        publicationStatus: listing.publicationStatus,
        pricingMethod: listing.pricingMethod,
        priceAmountPaise: listing.priceAmountPaise,
        currency: "INR" as const,
        isSample: listing.isSample,
      })),
    };
  }

  async listPublicProfiles(page: number, pageSize: number) {
    const filter = and(
      eq(professionalProfiles.status, "published"),
      eq(users.role, "professional"),
      eq(users.status, "active"),
      exists(
        this.database
          .select({ one: providerApplications.id })
          .from(providerApplications)
          .where(
            and(
              eq(providerApplications.userId, users.id),
              eq(providerApplications.status, "approved"),
            ),
          ),
      ),
    );
    const [totalRow, rows] = await Promise.all([
      this.database
        .select({ total: count() })
        .from(professionalProfiles)
        .innerJoin(users, eq(users.id, professionalProfiles.userId))
        .where(filter),
      this.database
        .select()
        .from(professionalProfiles)
        .innerJoin(users, eq(users.id, professionalProfiles.userId))
        .where(filter)
        .orderBy(
          asc(professionalProfiles.displayName),
          asc(professionalProfiles.id),
        )
        .limit(pageSize)
        .offset((page - 1) * pageSize),
    ]);
    return {
      total: Number(totalRow[0]?.total ?? 0),
      items: rows.map(({ professional_profiles: profile }) => ({
        profile: {
          displayName: profile.displayName,
          slug: profile.slug,
          headline: profile.headline,
          bio: profile.bio,
          city: profile.city,
          region: profile.region,
          country: profile.country,
          status: profile.status,
          isSample: profile.isSample,
          gallery: profile.supplierGallery,
          promotions: profile.supplierPromotions,
        },
        listings: [],
      })),
    };
  }

  async findPublicProfile(slug: string) {
    const [row] = await this.database
      .select()
      .from(professionalProfiles)
      .innerJoin(users, eq(users.id, professionalProfiles.userId))
      .where(
        and(
          eq(professionalProfiles.slug, slug),
          eq(professionalProfiles.status, "published"),
          eq(users.status, "active"),
          eq(users.role, "professional"),
          exists(
            this.database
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
      )
      .limit(1);
    if (!row) return undefined;
    const listings = await this.database
      .select()
      .from(serviceListings)
      .where(
        and(
          eq(
            serviceListings.professionalProfileId,
            row.professional_profiles.id,
          ),
          eq(serviceListings.publicationStatus, "published"),
          eq(serviceListings.moderationStatus, "visible"),
        ),
      )
      .orderBy(desc(serviceListings.createdAt));
    return {
      profile: {
        displayName: row.professional_profiles.displayName,
        slug: row.professional_profiles.slug,
        headline: row.professional_profiles.headline,
        bio: row.professional_profiles.bio,
        city: row.professional_profiles.city,
        region: row.professional_profiles.region,
        country: row.professional_profiles.country,
        status: row.professional_profiles.status,
        isSample: row.professional_profiles.isSample,
        gallery: row.professional_profiles.supplierGallery,
        promotions: row.professional_profiles.supplierPromotions,
      },
      listings: listings.map((listing) => ({
        id: listing.id,
        title: listing.title,
        description: listing.description,
        city: listing.city,
        region: listing.region,
        visibility: listing.visibility,
        publicationStatus: listing.publicationStatus,
        pricingMethod: listing.pricingMethod,
        priceAmountPaise: listing.priceAmountPaise,
        currency: "INR" as const,
        isSample: listing.isSample,
      })),
    };
  }
}
