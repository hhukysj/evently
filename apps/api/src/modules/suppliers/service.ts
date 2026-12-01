import {
  supplierBriefItemSchema,
  supplierBriefListDtoSchema,
  supplierProfilePreviewSchema,
  venueClaimDtoSchema,
  type SupplierBriefQuery,
  type SupplierGalleryItem,
  type SupplierPromotion,
  type SupplierQuoteInput,
  type VenueClaimInput,
} from "@evently/shared";
import type { PostgresSupplierRepository } from "./repository.js";

export class SupplierService {
  constructor(private readonly repository: PostgresSupplierRepository) {}

  async claimVenue(userId: string, venueId: string, input: VenueClaimInput) {
    const result = await this.repository.claimVenue(userId, venueId, input);
    return result.type === "success"
      ? { ...result, claim: venueClaimDtoSchema.parse(result.claim) }
      : result;
  }

  async listOwnClaims(userId: string) {
    return (await this.repository.listOwnClaims(userId)).map((claim) =>
      venueClaimDtoSchema.parse(claim),
    );
  }

  async listBriefs(userId: string, query: SupplierBriefQuery) {
    const page = await this.repository.listBriefs(userId, query);
    return supplierBriefListDtoSchema.parse({
      items: page.items.map((item) => supplierBriefItemSchema.parse(item)),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total: page.total,
      },
    });
  }

  respondToBrief(
    userId: string,
    briefId: string,
    venueId: string,
    input: SupplierQuoteInput,
  ) {
    return this.repository.respondToBrief(userId, briefId, venueId, input);
  }

  updateProfile(
    userId: string,
    gallery: SupplierGalleryItem[] | undefined,
    promotions: SupplierPromotion[] | undefined,
  ) {
    return this.repository.updateProfile(userId, gallery, promotions);
  }

  async ownPreview(userId: string) {
    const preview = await this.repository.ownPreview(userId);
    return preview ? supplierProfilePreviewSchema.parse(preview) : undefined;
  }

  async listPublicProfiles(page: number, pageSize: number) {
    const result = await this.repository.listPublicProfiles(page, pageSize);
    return {
      items: result.items.map((profile) =>
        supplierProfilePreviewSchema.parse(profile),
      ),
      pagination: { page, pageSize, total: result.total },
    };
  }

  async findPublicProfile(slug: string) {
    const profile = await this.repository.findPublicProfile(slug);
    return profile ? supplierProfilePreviewSchema.parse(profile) : undefined;
  }
}
