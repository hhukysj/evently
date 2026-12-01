import { z } from "zod";

export const venueClaimReviewInputSchema = z.strictObject({
  status: z.enum(["approved", "rejected", "revoked"]),
  reviewNote: z.string().trim().min(8).max(1000),
});

export const adminVenueClaimDtoSchema = z.strictObject({
  id: z.uuid(),
  venueId: z.uuid(),
  venueName: z.string().min(1).max(200),
  city: z.string().min(1).max(120),
  professionalProfileId: z.uuid(),
  professionalName: z.string().min(1).max(120),
  professionalSlug: z.string().min(1).max(120),
  status: z.enum(["pending", "approved", "rejected", "revoked"]),
  businessRole: z.string().min(2).max(120),
  verificationNote: z.string().max(1000).nullable(),
  reviewNote: z.string().max(1000).nullable(),
  createdAt: z.iso.datetime(),
});

export const adminVenueDtoSchema = z.strictObject({
  id: z.uuid(),
  name: z.string().min(1).max(200),
  city: z.string().min(1).max(120),
  area: z.string().max(300),
  category: z.enum(["five_star", "four_star", "business_hotel", "resort"]),
  isPublished: z.boolean(),
  isFeatured: z.boolean(),
  governanceStatus: z.enum(["active", "hidden", "flagged"]),
  governanceNote: z.string().max(1000).nullable(),
});

export const venueGovernanceInputSchema = z
  .strictObject({
    isFeatured: z.boolean().optional(),
    governanceStatus: z.enum(["active", "hidden", "flagged"]).optional(),
    governanceNote: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

export const cventDiscrepancySchema = z.strictObject({
  venueId: z.uuid().nullable(),
  legacyVenueIqId: z.number().int().positive(),
  venueName: z.string().min(1).max(200),
  status: z.enum(["matched", "unmatched"]),
  disagreedFields: z.array(z.string().max(60)).max(10),
});

export const cventImportPreviewDtoSchema = z.strictObject({
  id: z.uuid(),
  status: z.enum(["previewed", "applied", "failed"]),
  sourceVenueCount: z.number().int().nonnegative(),
  matchedVenueCount: z.number().int().nonnegative(),
  updatedVenueCount: z.number().int().nonnegative(),
  matchedHallCount: z.number().int().nonnegative(),
  discrepancies: z.array(cventDiscrepancySchema).max(1000),
  createdAt: z.iso.datetime(),
});

export const cventApplyInputSchema = z.strictObject({ id: z.uuid() });

export type VenueClaimReviewInput = z.infer<typeof venueClaimReviewInputSchema>;
export type AdminVenueClaimDto = z.infer<typeof adminVenueClaimDtoSchema>;
export type AdminVenueDto = z.infer<typeof adminVenueDtoSchema>;
export type VenueGovernanceInput = z.infer<typeof venueGovernanceInputSchema>;
export type CventImportPreviewDto = z.infer<typeof cventImportPreviewDtoSchema>;
