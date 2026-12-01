import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  getVenueIqRateStatus,
  transformVenueIqDataset,
  transformVenueIqDemoSeed,
  transformVenueIqVenue,
  venueCostEstimatorInputSchema,
  venueIqCventDatasetSchema,
  venueIqDemoSeedSchema,
  venueIqDemoSupplierSeedSchema,
  venueIqFilterSchema,
  venueIqNormalizedHallSchema,
  venueIqNormalizedVenueSchema,
  venueIqRawDatasetSchema,
} from "./venueiq.js";

function readJson(relativePath: string): unknown {
  return JSON.parse(
    readFileSync(new URL(relativePath, import.meta.url), "utf8"),
  ) as unknown;
}

const rawVenues = venueIqRawDatasetSchema.parse(
  readJson("../../../apps/api/seed-data/venueiq/hotels_with_halls.json"),
);
const transformedVenues = transformVenueIqDataset(rawVenues);
const rawDemoSeed = venueIqDemoSeedSchema.parse(
  readJson("../../../apps/api/seed-data/venueiq/vendor_demo_seed.json"),
);

describe("VenueIQ source contracts and transforms", () => {
  it("validates the venue-level Cvent source map", () => {
    const cventSource = readJson(
      "../../../apps/api/seed-data/venueiq/cvent_venue_data.json",
    );
    expect(venueIqCventDatasetSchema.parse(cventSource)).toBeDefined();
    const merged = transformVenueIqDataset(rawVenues, cventSource);
    expect(merged).toHaveLength(101);
    expect(
      merged.some((venue) => venue.provenance.cventSourceUrl !== null),
    ).toBe(true);
  });

  it("transforms the supplied venue and hall dataset without losing rows", () => {
    expect(transformedVenues).toHaveLength(101);
    expect(
      transformedVenues.filter(
        (venue) => venue.dataConfidence === "indicative",
      ),
    ).toHaveLength(90);
    expect(
      transformedVenues.filter(
        (venue) => venue.dataConfidence === "hotel_published",
      ),
    ).toHaveLength(11);
    expect(
      transformedVenues.reduce((count, venue) => count + venue.hallCount, 0),
    ).toBe(378);
    expect(
      transformedVenues.reduce(
        (count, venue) => count + venue.nonDuplicateHallCount,
        0,
      ),
    ).toBe(373);
    expect(
      transformedVenues
        .flatMap((venue) => venue.halls)
        .filter((hall) => hall.isDuplicateSpace),
    ).toHaveLength(5);
    expect(
      transformedVenues.every(
        (venue) => venueIqNormalizedVenueSchema.safeParse(venue).success,
      ),
    ).toBe(true);
    expect(
      transformedVenues
        .flatMap((venue) => venue.halls)
        .every((hall) => venueIqNormalizedHallSchema.safeParse(hall).success),
    ).toBe(true);
  });

  it("preserves null and missing rates as quote-required instead of zero", () => {
    const publishedRateCount = transformedVenues.filter(
      (venue) => venue.rate.status === "published",
    ).length;
    const requestRateCount = transformedVenues.filter(
      (venue) => venue.rate.status === "on_request",
    ).length;
    expect(publishedRateCount).toBe(36);
    expect(requestRateCount).toBe(65);
    expect(getVenueIqRateStatus(null)).toEqual({
      status: "on_request",
      label: "Rate on request",
      amountInr: null,
    });
    expect(getVenueIqRateStatus(undefined).amountInr).toBeNull();

    const firstVenue = rawVenues.find((venue) => venue.id === 1);
    expect(firstVenue).toBeDefined();
    if (!firstVenue) return;
    const missingRateInput = Object.fromEntries(
      Object.entries(firstVenue).filter(([key]) => key !== "rate"),
    );
    const transformed = transformVenueIqVenue(missingRateInput);
    expect(transformed.rate.rawValue).toBeUndefined();
    expect(transformed.rate.amountInr).toBeNull();
    expect(transformed.rate.label).toBe("Rate on request");
    expect(transformed.raw).not.toHaveProperty("rate");
  });

  it("keeps zero venue capacity in raw source but normalizes it as unknown", () => {
    const zeroCapacityVenues = transformedVenues.filter(
      (venue) => venue.eventCapacity.rawValue === 0,
    );
    expect(zeroCapacityVenues).toHaveLength(49);
    expect(
      zeroCapacityVenues.every(
        (venue) =>
          venue.eventCapacity.normalizedValue === null &&
          venue.eventCapacity.hasVerifiedCapacity === false &&
          venue.raw.cap === 0,
      ),
    ).toBe(true);
  });

  it("classifies duplicate and auxiliary spaces separately from primary halls", () => {
    const halls = transformedVenues.flatMap((venue) => venue.halls);
    expect(halls.some((hall) => hall.spaceCategory === "pre_function")).toBe(
      true,
    );
    expect(
      halls.some((hall) => hall.spaceCategory === "outdoor_flexible"),
    ).toBe(true);
    expect(halls.some((hall) => hall.spaceCategory === "auxiliary")).toBe(true);
    expect(
      halls.filter((hall) => hall.countsTowardPrimaryHallCount),
    ).toHaveLength(
      halls.filter((hall) => hall.spaceCategory === "primary_hall").length,
    );
    expect(
      halls
        .filter((hall) => hall.isDuplicateSpace)
        .every((hall) => !hall.countsTowardPrimaryHallCount),
    ).toBe(true);
    expect(
      halls.find((hall) => hall.name === "Grand Ballroom - Pre Function Area")
        ?.spaceCategory,
    ).toBe("pre_function");
  });

  it("normalizes source conflicts and retains complex inventory caveats", () => {
    expect(
      transformedVenues.filter((venue) => venue.dataQuality.roomsConflict),
    ).toHaveLength(6);
    expect(
      transformedVenues.filter(
        (venue) => venue.dataQuality.meetingSpaceInconsistent,
      ),
    ).toHaveLength(8);
    expect(
      transformedVenues.some((venue) => venue.dataQuality.roomSourceIssue),
    ).toBe(true);

    const hicc = transformedVenues.find(
      (venue) => venue.name === "Hyderabad International Convention Centre",
    );
    expect(hicc).toMatchObject({
      guestRooms: null,
      adjacentHotelRooms: 287,
      roomDataSource: "adjacent",
    });
    expect(hicc?.provenance.roomSourceNote).toContain(
      "287 rooms belong to adjoining",
    );
    expect(
      transformedVenues
        .flatMap((venue) => venue.halls)
        .some((hall) => hall.provenance.discrepancies.includes("theatre")),
    ).toBe(true);
    expect(
      transformedVenues
        .flatMap((venue) => venue.halls)
        .some((hall) => hall.provenance.notes.length > 0),
    ).toBe(true);
  });

  it("retains hall divisibility and Cvent provenance in normalized records", () => {
    const venue = transformVenueIqVenue({
      id: 9001,
      name: "Provenance Test Venue",
      city: "Mumbai",
      cat: "Business Hotel",
      halls: [
        {
          name: "Meeting Room",
          divisible: "Can be split into two sections",
          sourceSystem: "official_hall_chart",
          cventCrosscheckUrl: "https://example.test/cvent/venue",
          cventCrosscheck: { theatre: 120 },
        },
      ],
    });

    expect(venue.halls[0]).toMatchObject({
      divisibilityNote: "Can be split into two sections",
      provenance: {
        sourceSystem: "official_hall_chart",
        cventCrosscheckUrl: "https://example.test/cvent/venue",
      },
      photo: {
        displayUrl: null,
        status: "unreviewed",
        sourceDomain: null,
      },
    });
    expect(venue.halls[0]?.raw.cventCrosscheck).toEqual({ theatre: 120 });
    expect(venueIqNormalizedHallSchema.safeParse(venue.halls[0]).success).toBe(
      true,
    );
  });

  it("withholds photos unless explicitly approved and preserves raw provenance", () => {
    const unreviewed = transformedVenues.find(
      (venue) => venue.photo.status === "unreviewed" && venue.raw.img,
    );
    expect(unreviewed?.photo.displayUrl).toBeNull();
    expect(unreviewed?.raw.img).toMatch(/^https:\/\//);
    expect(unreviewed?.provenance.sourceStatusLabel).toBe(
      unreviewed?.raw.sourceStatus,
    );
    const hallWithSourcePhoto = transformedVenues
      .flatMap((venue) => venue.halls)
      .find((hall) => hall.raw.img);
    expect(hallWithSourcePhoto?.photo).toEqual({
      displayUrl: null,
      status: "unreviewed",
      sourceDomain: null,
    });
    expect(hallWithSourcePhoto?.raw.img).toMatch(/^https?:\/\//);
  });

  it("does not mutate source input and produces deterministic output", () => {
    const before = JSON.stringify(rawVenues);
    const first = transformVenueIqDataset(rawVenues);
    const second = transformVenueIqDataset(rawVenues);
    expect(JSON.stringify(rawVenues)).toBe(before);
    expect(first).toEqual(second);
    expect(first).not.toBe(rawVenues);
  });

  it("marks fictional supplier records as sample-only and imports no reviews", () => {
    const demoSuppliers = transformVenueIqDemoSeed(rawDemoSeed);
    expect(demoSuppliers).toHaveLength(7);
    expect(
      demoSuppliers.every(
        (vendor) =>
          vendor.isSample &&
          !vendor.bookingEligible &&
          vendor.importedReviews.length === 0,
      ),
    ).toBe(true);
    expect(demoSuppliers[0]).not.toHaveProperty("reviews");
    expect(
      demoSuppliers.every(
        (vendor) => venueIqDemoSupplierSeedSchema.safeParse(vendor).success,
      ),
    ).toBe(true);
    expect(rawDemoSeed.vendorCategories.corporate).toHaveLength(8);
    expect(rawDemoSeed.socialCategoriesFull).toHaveLength(14);
  });

  it("bounds venue filters and estimator inputs", () => {
    expect(venueIqFilterSchema.parse({ page: 1, pageSize: 15 }).sort).toBe(
      "recommended",
    );
    expect(
      venueIqFilterSchema.safeParse({ page: 0, pageSize: 15 }).success,
    ).toBe(false);
    expect(venueIqFilterSchema.safeParse({ minCapacity: 9001 }).success).toBe(
      false,
    );
    expect(
      venueCostEstimatorInputSchema.safeParse({
        guests: 300,
        days: 2,
        nights: 1,
        roomCount: 150,
        roomRateInr: null,
        fbPerPersonPerDayInr: 2200,
        venueCostPerDayInr: 250000,
        contingencyPercent: 10,
      }).success,
    ).toBe(true);
    expect(
      venueCostEstimatorInputSchema.safeParse({
        guests: 300,
        days: 2,
        nights: 1,
        roomCount: 150,
        roomRateInr: -1,
        fbPerPersonPerDayInr: 2200,
        venueCostPerDayInr: 250000,
        contingencyPercent: 10,
      }).success,
    ).toBe(false);
  });
});
