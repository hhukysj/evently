import { describe, expect, it } from "vitest";
import {
  serviceListingVisibilitySchema,
  supplierGallerySchema,
  supplierPromotionSchema,
  supplierQuoteInputSchema,
  venueClaimInputSchema,
} from "./suppliers.js";

describe("supplier contracts", () => {
  it("accepts only bounded HTTPS gallery media and unique order values", () => {
    const item = {
      imageUrl: "https://cdn.example.test/gallery/one.jpg",
      caption: "Stage setup",
      altText: "A decorated stage at a conference",
      sortOrder: 0,
    };
    expect(supplierGallerySchema.safeParse([item]).success).toBe(true);
    expect(
      supplierGallerySchema.safeParse([
        item,
        { ...item, imageUrl: "http://example.test/image.jpg", sortOrder: 1 },
      ]).success,
    ).toBe(false);
    expect(supplierGallerySchema.safeParse([item, item]).success).toBe(false);
  });

  it("validates promotion dates and preserves the required indicative label", () => {
    const base = {
      title: "Conference catering",
      segment: "corporate",
      startsOn: "2027-01-01",
      endsOn: "2027-02-01",
      summary: "Indicative meal package; final scope is confirmed directly.",
      startingInr: 850,
      label: "Indicative offer — confirm directly with supplier",
    } as const;
    expect(supplierPromotionSchema.safeParse(base).success).toBe(true);
    expect(
      supplierPromotionSchema.safeParse({
        ...base,
        startsOn: "2027-03-01",
        endsOn: "2027-02-01",
      }).success,
    ).toBe(false);
    expect(
      supplierPromotionSchema.safeParse({ ...base, label: "Special deal" })
        .success,
    ).toBe(false);
  });

  it("validates venue claims, quote amount/status consistency, and reduced visibility", () => {
    expect(
      venueClaimInputSchema.safeParse({ businessRole: "Venue manager" })
        .success,
    ).toBe(true);
    expect(venueClaimInputSchema.safeParse({ businessRole: "x" }).success).toBe(
      false,
    );
    expect(
      supplierQuoteInputSchema.safeParse({
        status: "quoted",
        quoteAmountInr: 5000,
        responseNote: "Includes the requested room setup.",
      }).success,
    ).toBe(true);
    expect(
      supplierQuoteInputSchema.safeParse({
        status: "declined",
        quoteAmountInr: 5000,
        responseNote: "Unavailable for the requested date.",
      }).success,
    ).toBe(false);
    expect(serviceListingVisibilitySchema.parse("reduced")).toBe("reduced");
    expect(serviceListingVisibilitySchema.safeParse("hidden").success).toBe(
      false,
    );
  });
});
