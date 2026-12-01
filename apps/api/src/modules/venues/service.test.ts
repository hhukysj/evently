import { describe, expect, it, vi } from "vitest";
import type { PostgresVenueRepository } from "./repository.js";
import { VenueService } from "./service.js";

describe("VenueService public projections", () => {
  it("omits provenance and unlicensed photos from public venue and hall DTOs", async () => {
    const row = {
      id: "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447",
      name: "Harbour Convention Centre",
      city: "Mumbai",
      area: "Bandra",
      category: "business_hotel",
      guestRooms: 180,
      roomDataSource: "hotel",
      adjacentHotelRooms: null,
      indicativeRateInr: null,
      maxEventCapacity: 900,
      capacityVerified: false,
      hasBreakoutRooms: true,
      hasOutdoorSpace: false,
      hallCount: 1,
      dataConfidence: "indicative",
      isSample: false,
      photoUrl: "https://images.example.test/venue.jpg",
      photoLicenseStatus: "unreviewed",
      venueSummary: "Public summary",
      sourceStatusLabel: "internal label",
      cventCrosscheck: { hidden: "provenance" },
      halls: [
        {
          id: "1d86fbde-a871-4d59-bf6b-9e4caee2b7a5",
          hallKey: "H1-001",
          name: "Harbour Hall",
          level: "First floor",
          lengthFt: 30,
          widthFt: 20,
          heightFt: null,
          areaSqFt: 600,
          theatre: 250,
          classroom: null,
          banquet: null,
          ushape: null,
          boardroom: null,
          conference: null,
          cluster: null,
          reception: null,
          divisibilityNote: null,
          spaceType: "hall",
          verificationKind: "internal_only",
          isCventRecord: true,
          cventCrosscheck: { private: true },
          cventDisagreedFields: ["capacity"],
          cventProvisionalReplacements: ["area"],
          manuallyEdited: true,
          photoUrl: "https://images.example.test/hall.jpg",
          photoLicenseStatus: "unreviewed",
        },
      ],
    } as unknown as NonNullable<
      Awaited<ReturnType<PostgresVenueRepository["findPublic"]>>
    >;
    const repository = {
      findPublic: vi.fn().mockResolvedValue(row),
    } as unknown as PostgresVenueRepository;

    const venue = await new VenueService(repository).find(row.id);
    const serialized = JSON.stringify(venue);

    expect(venue?.photoUrl).toBeNull();
    expect(venue?.halls[0]?.photoUrl).toBeNull();
    expect(venue?.halls[0]?.hasPublishedCapacity).toBe(true);
    expect(serialized).not.toContain("internal label");
    expect(serialized).not.toContain("provenance");
    expect(serialized).not.toContain("internal_only");
    expect(serialized).not.toContain("cventDisagreedFields");
  });

  it("returns the actual sample marker rather than implying sample data is verified", async () => {
    const row = {
      id: "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447",
      name: "Demonstration Venue",
      city: "Mumbai",
      area: null,
      category: "resort",
      guestRooms: null,
      roomDataSource: "unverified",
      adjacentHotelRooms: null,
      indicativeRateInr: null,
      maxEventCapacity: 0,
      capacityVerified: false,
      hasBreakoutRooms: null,
      hasOutdoorSpace: false,
      hallCount: 0,
      dataConfidence: "indicative",
      isSample: true,
      photoUrl: null,
      photoLicenseStatus: "unreviewed",
      venueSummary: null,
      halls: [],
    } as unknown as NonNullable<
      Awaited<ReturnType<PostgresVenueRepository["findPublic"]>>
    >;
    const repository = {
      findPublic: vi.fn().mockResolvedValue(row),
    } as unknown as PostgresVenueRepository;
    const venue = await new VenueService(repository).find(row.id);
    expect(venue?.isSample).toBe(true);
    expect(venue?.eventCapacity.value).toBeNull();
    expect(venue?.needsVenueConfirmation).toBe(true);
  });
});
