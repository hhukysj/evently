import { describe, expect, it, vi } from "vitest";
import type { PostgresServiceListingRepository } from "./repository.js";
import { ServiceListingService } from "./service.js";

const publicListing = {
  id: "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447",
  title: "Community event planning",
  description: "Planning and coordination for local community events.",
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
    displayName: "Local Events",
    slug: "local-events",
    headline: null,
    reviewSummary: { averageRating: null, reviewCount: 0 },
  },
  reviewSummary: { averageRating: null, reviewCount: 0 },
};

describe("ServiceListingService public DTO boundary", () => {
  it("rejects internal provenance accidentally included in public listing rows", async () => {
    const repository = {
      listPublic: vi.fn().mockResolvedValue({
        listings: [{ ...publicListing, sourceKey: "internal-import" }],
        total: 1,
      }),
    } as unknown as PostgresServiceListingRepository;
    await expect(
      new ServiceListingService(repository).listPublic({
        page: 1,
        pageSize: 25,
      }),
    ).rejects.toThrow();
  });

  it("rejects internal contact and provenance fields on public listing details", async () => {
    const repository = {
      findPublic: vi.fn().mockResolvedValue({
        ...publicListing,
        reviews: [],
        provider: { ...publicListing.provider, email: "private@example.test" },
        venueImportBatchId: "private-batch-id",
      }),
    } as unknown as PostgresServiceListingRepository;
    await expect(
      new ServiceListingService(repository).findPublic(publicListing.id),
    ).rejects.toThrow();
  });
});
