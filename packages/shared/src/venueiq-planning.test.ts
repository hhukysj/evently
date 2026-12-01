import { describe, expect, it } from "vitest";
import {
  calculateGroupTravelEstimate,
  calculateMiceEstimate,
  deserializePlanState,
  deserializeVenueFilters,
  formatPlanRupees,
  miceEstimatorInputSchema,
  serializePlanState,
} from "./venueiq-planning.js";

const estimateInput = {
  city: "Mumbai",
  cityTier: "tier_1" as const,
  segment: "corporate" as const,
  venueCategory: "business_hotel" as const,
  guests: 300,
  days: 2,
  roomNights: 0,
  guestRoomsNeeded: 0,
  cateringTier: "standard" as const,
  productionLevel: "standard" as const,
  indicativeRateInr: null,
  roomRateInr: 5_000,
};

describe("VenueIQ planning calculations and share state", () => {
  it("uses a documented planning fallback when no venue rate is supplied", () => {
    const estimate = calculateMiceEstimate(estimateInput);
    expect(estimate.lines[0]?.amountInr).toBe(432_000);
    expect(
      estimate.lines.find((line) => line.label === "Guest room block")
        ?.amountInr,
    ).toBe(0);
    expect(estimate.totalInr).toBeGreaterThan(estimate.subtotalInr);
    expect(estimate.perGuestInr).toBe(Math.round(estimate.totalInr / 300));
    expect(estimate.disclaimer).toMatch(/Indicative planning estimate/);
    expect(estimate.assumptions.join(" ")).toMatch(/not supplier quotes/);
  });

  it("uses a selected rate and bounds unusually large estimates", () => {
    const result = calculateMiceEstimate({
      ...estimateInput,
      guests: 100_000,
      days: 365,
      roomNights: 0,
      indicativeRateInr: 900_000,
    });
    expect(result.lines[0]?.amountInr).toBe(900_000);
    expect(result.totalInr).toBeGreaterThan(0);
    expect(
      miceEstimatorInputSchema.safeParse({
        ...estimateInput,
        guests: 100_001,
      }).success,
    ).toBe(false);
    expect(formatPlanRupees(result.totalInr)).toContain("₹");
  });

  it("calculates travel delegate splits and itemized transport assumptions", () => {
    const result = calculateGroupTravelEstimate({
      origin: "Pune",
      destination: "Mumbai",
      delegates: 101,
      outOfTownPercent: 50,
      flightPercent: 25,
      railRoadPercent: 75,
      transferMode: "shuttle",
      localShuttleDays: 2,
    });
    expect(result.counts).toEqual({ outOfTown: 51, flights: 13, railRoad: 38 });
    expect(result.totalInr).toBe(13 * 5_000 + 38 * 1_800 + 51 * 2 * 350);
    expect(result.disclaimer).toMatch(/not live prices/);
  });

  it("round-trips validated URL state and rejects malformed values", () => {
    const query = serializePlanState({
      comparisonIds: ["f2d6a75d-5ac2-45e2-bcec-3dca23dc7447"],
      estimator: estimateInput,
      travel: {
        origin: "Pune",
        destination: "Mumbai",
        delegates: 80,
        outOfTownPercent: 50,
        flightPercent: 30,
        railRoadPercent: 70,
        transferMode: "bus",
        localShuttleDays: 1,
      },
    });
    const decoded = deserializePlanState(new URLSearchParams(query));
    expect(decoded.success).toBe(true);
    if (decoded.success) {
      expect(decoded.data.estimator).toEqual(estimateInput);
      expect(decoded.data.venueFilters).toBeUndefined();
      expect(decoded.data.travel?.destination).toBe("Mumbai");
      expect(decoded.data.comparisonIds).toEqual([
        "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447",
      ]);
    }
    expect(
      deserializePlanState(new URLSearchParams("guests=-1&days=2")).success,
    ).toBe(false);
  });

  it("round-trips venue filters without losing repeated category values", () => {
    const query = serializePlanState({
      venueFilters: {
        q: "ballroom",
        city: "Mumbai",
        maxRate: 250_000,
        eventType: "Conference",
        eventDate: "2027-05-18",
        rooms150: true,
        categories: ["business_hotel", "resort"],
        page: 2,
        pageSize: 10,
        sort: "capacity",
      },
    });
    expect(query.get("maxRate")).toBe("250000");
    expect(query.has("maxRateInr")).toBe(false);
    expect(query.get("eventType")).toBe("Conference");
    expect(query.get("eventDate")).toBe("2027-05-18");
    expect(query.get("rooms150")).toBe("true");
    const decoded = deserializePlanState(new URLSearchParams(query));
    expect(decoded.success).toBe(true);
    if (decoded.success) {
      expect(decoded.data.venueFilters?.city).toBe("Mumbai");
      expect(decoded.data.venueFilters?.maxRateInr).toBe(250_000);
      expect(decoded.data.venueFilters?.eventType).toBe("Conference");
      expect(decoded.data.venueFilters?.eventDate).toBe("2027-05-18");
      expect(decoded.data.venueFilters?.rooms150).toBe(true);
      expect(decoded.data.venueFilters?.minRooms).toBe(150);
      expect(decoded.data.venueFilters?.categories).toEqual([
        "business_hotel",
        "resort",
      ]);
      expect(decoded.data.venueFilters?.page).toBe(2);
    }
    const directFilters = deserializeVenueFilters(
      new URLSearchParams(
        "maxRate=250000&eventType=Conference&eventDate=2027-05-18&rooms150=true",
      ),
    );
    expect(directFilters.success).toBe(true);
    if (directFilters.success) {
      expect(directFilters.data.maxRateInr).toBe(250_000);
      expect(directFilters.data.rooms150).toBe(true);
    }
  });
});
