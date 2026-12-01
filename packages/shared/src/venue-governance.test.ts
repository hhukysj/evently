import { describe, expect, it } from "vitest";
import {
  cventImportPreviewDtoSchema,
  venueClaimReviewInputSchema,
  venueGovernanceInputSchema,
} from "./venue-governance.js";

describe("venue governance contracts", () => {
  it("accepts only reviewed claim decisions with a bounded note", () => {
    expect(
      venueClaimReviewInputSchema.safeParse({
        status: "approved",
        reviewNote: "Business details verified.",
      }).success,
    ).toBe(true);
    expect(
      venueClaimReviewInputSchema.safeParse({
        status: "pending",
        reviewNote: "No",
      }).success,
    ).toBe(false);
  });

  it("requires at least one safe governance update", () => {
    expect(venueGovernanceInputSchema.safeParse({}).success).toBe(false);
    expect(
      venueGovernanceInputSchema.safeParse({
        isFeatured: true,
        governanceStatus: "hidden",
      }).success,
    ).toBe(true);
    expect(
      venueGovernanceInputSchema.safeParse({
        isFeatured: true,
        ownerUserId: "forbidden",
      }).success,
    ).toBe(false);
  });

  it("validates preview counts and keeps internal import values out of its DTO", () => {
    const dto = {
      id: "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447",
      status: "previewed",
      sourceVenueCount: 1,
      matchedVenueCount: 1,
      updatedVenueCount: 0,
      matchedHallCount: 0,
      discrepancies: [
        {
          venueId: "1d86fbde-a871-4d59-bf6b-9e4caee2b7a5",
          legacyVenueIqId: 10,
          venueName: "Example Venue",
          status: "matched",
          disagreedFields: ["rooms"],
        },
      ],
      createdAt: "2026-11-28T00:00:00.000Z",
    };
    expect(cventImportPreviewDtoSchema.parse(dto)).toEqual(dto);
    expect(
      cventImportPreviewDtoSchema.safeParse({ ...dto, privateSource: {} })
        .success,
    ).toBe(false);
  });
});
