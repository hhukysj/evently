import { describe, expect, it } from "vitest";
import {
  publicVenueCardSchema,
  venueCompareQuerySchema,
  venueHallSearchQuerySchema,
  venueSearchQuerySchema,
} from "./venues.js";
import {
  formatVenueIqINR,
  formatVenueIqNumber,
  venueIqFeetToMeters,
  venueIqMetersToFeet,
} from "./venueiq.js";

describe("public venue query contracts", () => {
  it("coerces bounded filters and supports repeated categories", () => {
    expect(
      venueSearchQuerySchema.parse({
        segment: "social",
        minCapacity: "300",
        maxRate: "250000",
        eventDate: "2027-02-01",
        categories: ["resort", "five_star"],
        rooms150: "true",
        page: "2",
      }),
    ).toMatchObject({
      segment: "social",
      minCapacity: 300,
      maxRateInr: 250000,
      eventDate: "2027-02-01",
      categories: ["resort", "five_star"],
      minRooms: 150,
      page: 2,
      pageSize: 15,
    });
  });

  it.each([
    { minCapacity: "9001" },
    { page: "0" },
    { pageSize: "51" },
    { eventDate: "2027-02-30" },
    { maxRate: "-1" },
    { breakout: "sometimes" },
    { categories: ["invented"] },
    { unknown: "ignored?" },
  ])("rejects invalid or unknown query data: %o", (query) => {
    expect(venueSearchQuerySchema.safeParse(query).success).toBe(false);
  });

  it("bounds hall finder filters and pagination", () => {
    expect(venueHallSearchQuerySchema.parse({}).pageSize).toBe(6);
    expect(
      venueHallSearchQuerySchema.safeParse({ minHeight: "501" }).success,
    ).toBe(false);
  });

  it("requires two or three distinct UUIDs for comparison", () => {
    const first = "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447";
    const second = "1d86fbde-a871-4d59-bf6b-9e4caee2b7a5";
    expect(
      venueCompareQuerySchema.parse({ ids: `${first},${second}` }).ids,
    ).toHaveLength(2);
    expect(
      venueCompareQuerySchema.safeParse({ ids: `${first},${first}` }).success,
    ).toBe(false);
    expect(
      venueCompareQuerySchema.safeParse({
        ids: `${first},${second},${first},${second}`,
      }).success,
    ).toBe(false);
  });
});

describe("public venue DTO privacy", () => {
  const safeCard = {
    id: "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447",
    name: "Sample Venue",
    city: "Mumbai",
    area: "Central Mumbai",
    category: "business_hotel",
    guestRooms: null,
    adjacentHotelRooms: 287,
    indicativeRateInr: null,
    eventCapacity: { value: null, status: "on_request", scope: "venue_total" },
    hasBreakoutRooms: null,
    hasOutdoorSpace: false,
    hallCount: 0,
    dataConfidence: "indicative",
    isSample: false,
    photoUrl: null,
    venueSummary: null,
    needsVenueConfirmation: true,
  };

  it("accepts explicit display fields, not private provenance fields", () => {
    expect(publicVenueCardSchema.parse(safeCard)).toEqual(safeCard);
    expect(
      publicVenueCardSchema.safeParse({
        ...safeCard,
        sourceStatusLabel: "unverified profile",
        sampleSetKey: "internal-only",
      }).success,
    ).toBe(false);
  });
});

describe("venue display helpers", () => {
  it("uses Indian grouping and keeps unknown prices as quote required", () => {
    expect(formatVenueIqNumber(1234567)).toBe("12,34,567");
    expect(formatVenueIqINR(null)).toBe("Rate on request");
    expect(formatVenueIqINR(1234567)).toContain("12,34,567");
  });

  it("converts feet to metres rounded to one decimal", () => {
    expect(venueIqFeetToMeters(10)).toBe(3);
    expect(venueIqFeetToMeters(33)).toBe(10.1);
    expect(venueIqFeetToMeters(null)).toBeNull();
  });

  it("converts metres to feet rounded to one decimal", () => {
    expect(venueIqMetersToFeet(3.048)).toBe(10);
    expect(venueIqMetersToFeet(10)).toBe(32.8);
    expect(venueIqMetersToFeet(null)).toBeNull();
  });
});
