import { describe, expect, it } from "vitest";
import { eventBriefDtoSchema } from "./event-briefs.js";
import { publicServiceListingDtoSchema } from "./service-listings.js";
import { supplierProfilePreviewSchema } from "./suppliers.js";
import { publicVenueHallSchema } from "./venues.js";

const hall = {
  id: "1d86fbde-a871-4d59-bf6b-9e4caee2b7a5",
  hallKey: "H1-001",
  name: "Main hall",
  level: null,
  dimensions: {
    lengthFt: null,
    widthFt: null,
    heightFt: null,
    areaSqFt: null,
  },
  capacities: {
    theatre: null,
    classroom: null,
    banquet: null,
    ushape: null,
    boardroom: null,
    conference: null,
    cluster: null,
    reception: null,
  },
  divisibilityNote: null,
  spaceType: "hall",
  hasPublishedCapacity: false,
  needsVenueConfirmation: true,
  photoUrl: null,
};

const venue = {
  id: "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447",
  name: "Central Hall",
  city: "Pune",
  area: "Central",
  category: "business_hotel",
  guestRooms: null,
  adjacentHotelRooms: null,
  indicativeRateInr: null,
  eventCapacity: { value: null, status: "on_request", scope: "venue_total" },
  hasBreakoutRooms: null,
  hasOutdoorSpace: false,
  hallCount: 1,
  dataConfidence: "indicative",
  isSample: false,
  photoUrl: null,
  venueSummary: null,
  needsVenueConfirmation: true,
};

describe("public DTO privacy contracts", () => {
  it("rejects provenance keys on public halls", () => {
    expect(
      publicVenueHallSchema.safeParse({
        ...hall,
        cventCrosscheck: { capacity: 100 },
        sourceSystem: "internal",
      }).success,
    ).toBe(false);
  });

  it("rejects supplier owner contact and provenance fields", () => {
    expect(
      supplierProfilePreviewSchema.safeParse({
        profile: {
          displayName: "Public Supplier",
          slug: "public-supplier",
          headline: null,
          bio: null,
          city: "Pune",
          region: null,
          country: "India",
          status: "published",
          isSample: false,
          gallery: [],
          promotions: [],
          email: "private@example.test",
          sourceKey: "import-1",
        },
        listings: [],
      }).success,
    ).toBe(false);
  });

  it("rejects import/audit fields on public event briefs and service listings", () => {
    const brief = {
      id: "488018f7-44ba-4a48-9d7d-fba94932de2a",
      title: "Annual meeting",
      segment: "corporate",
      eventType: "Conference",
      city: "Pune",
      eventDate: "2027-03-20",
      timezone: "Asia/Kolkata",
      dateFlexible: false,
      delegateCount: 80,
      guestRoomsNeeded: null,
      roomNights: null,
      budgetInr: null,
      cateringPreference: null,
      avRequirements: null,
      notes: null,
      status: "draft",
      adminStatus: "new",
      submittedAt: null,
      withdrawnAt: null,
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T10:00:00.000Z",
      venues: [
        {
          venueId: venue.id,
          sortOrder: 1,
          status: "shortlisted",
          statusUpdatedAt: "2026-12-01T10:00:00.000Z",
          venue,
          response: null,
        },
      ],
      venueImportBatchId: "private-batch",
    };
    const listing = {
      id: venue.id,
      title: "Event coordination",
      description: "Professional planning and event coordination support.",
      category: {
        slug: "planning_coordination",
        name: "Planning and coordination",
      },
      city: "Pune",
      region: null,
      pricingMethod: "quote_only",
      priceAmountPaise: null,
      currency: "INR",
      isSample: false,
      visibility: "standard",
      provider: {
        displayName: "Public Supplier",
        slug: "public-supplier",
        headline: null,
        reviewSummary: { averageRating: null, reviewCount: 0 },
      },
      reviewSummary: { averageRating: null, reviewCount: 0 },
      cventSourceKey: "private-source",
    };
    expect(eventBriefDtoSchema.safeParse(brief).success).toBe(false);
    expect(publicServiceListingDtoSchema.safeParse(listing).success).toBe(
      false,
    );
  });
});
