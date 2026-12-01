import { z } from "zod";

const httpsUrl = z
  .url()
  .refine((value) => new URL(value).protocol === "https:", {
    message: "Use an HTTPS image URL.",
  });

export const supplierGalleryItemSchema = z.strictObject({
  imageUrl: httpsUrl,
  caption: z.string().trim().max(180),
  altText: z.string().trim().min(1).max(240),
  sortOrder: z.number().int().min(0).max(11),
});

export const supplierGallerySchema = z
  .array(supplierGalleryItemSchema)
  .max(12)
  .superRefine((items, context) => {
    const orders = items.map((item) => item.sortOrder);
    if (new Set(orders).size !== orders.length) {
      context.addIssue({
        code: "custom",
        message: "Gallery order must be unique.",
      });
    }
  });

export const supplierPromotionSchema = z
  .strictObject({
    title: z.string().trim().min(2).max(120),
    segment: z.enum(["corporate", "social", "both"]),
    startsOn: z.iso.date().nullable(),
    endsOn: z.iso.date().nullable(),
    summary: z.string().trim().min(10).max(600),
    startingInr: z.number().int().positive().max(100_000_000).nullable(),
    label: z.literal("Indicative offer — confirm directly with supplier"),
  })
  .superRefine((promotion, context) => {
    if (
      promotion.startsOn &&
      promotion.endsOn &&
      promotion.startsOn > promotion.endsOn
    ) {
      context.addIssue({
        code: "custom",
        path: ["endsOn"],
        message: "Promotion end date must not be before its start date.",
      });
    }
  });

export const supplierPromotionsSchema = z
  .array(supplierPromotionSchema)
  .max(20);
export const serviceListingVisibilitySchema = z.enum(["standard", "reduced"]);

export const venueClaimInputSchema = z.strictObject({
  businessRole: z.string().trim().min(2).max(120),
  verificationNote: z.string().trim().max(1000).optional(),
});

export const venueClaimDtoSchema = z.strictObject({
  id: z.uuid(),
  venueId: z.uuid(),
  venueName: z.string().min(1).max(200),
  city: z.string().min(1).max(120),
  status: z.enum(["pending", "approved", "rejected", "revoked"]),
  businessRole: z.string().min(2).max(120),
  createdAt: z.iso.datetime(),
  reviewedAt: z.iso.datetime().nullable(),
});

export const supplierBriefQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const supplierBriefItemSchema = z.strictObject({
  eventBriefId: z.uuid(),
  venueId: z.uuid(),
  venueName: z.string().min(1).max(200),
  city: z.string().min(1).max(120),
  status: z.enum(["sent", "quoted", "declined"]),
  responseAt: z.iso.datetime().nullable(),
  quoteAmountInr: z.number().int().positive().nullable(),
  responseNote: z.string().max(2000).nullable(),
  brief: z.strictObject({
    title: z.string().min(1).max(160),
    segment: z.enum(["corporate", "social"]),
    eventType: z.string().max(120).nullable(),
    city: z.string().min(1).max(120),
    eventDate: z.iso.date(),
    timezone: z.string().min(1).max(100),
    dateFlexible: z.boolean(),
    expectedGuests: z.number().int().positive(),
    guestRoomsNeeded: z.number().int().nonnegative().nullable(),
    roomNights: z.number().int().nonnegative().nullable(),
    budgetInr: z.number().int().nonnegative().nullable(),
    cateringPreference: z.string().max(500).nullable(),
    avRequirements: z.string().max(1000).nullable(),
  }),
});

export const supplierBriefListDtoSchema = z.strictObject({
  items: z.array(supplierBriefItemSchema),
  pagination: z.strictObject({
    page: z.number().int().min(1).max(1000),
    pageSize: z.number().int().min(1).max(50),
    total: z.number().int().nonnegative(),
  }),
});

export const supplierQuoteInputSchema = z
  .strictObject({
    status: z.enum(["quoted", "declined"]),
    quoteAmountInr: z.number().int().positive().max(100_000_000).nullable(),
    responseNote: z.string().trim().min(1).max(2000),
  })
  .refine(
    (value) =>
      value.status === "quoted"
        ? value.quoteAmountInr !== null
        : value.quoteAmountInr === null,
    { message: "A quote requires an amount; a decline must not include one." },
  );

export const supplierProfilePreviewSchema = z.strictObject({
  profile: z.strictObject({
    displayName: z.string(),
    slug: z.string(),
    headline: z.string().nullable(),
    bio: z.string().nullable(),
    city: z.string(),
    region: z.string().nullable(),
    country: z.string(),
    status: z.enum(["draft", "published"]),
    isSample: z.boolean(),
    gallery: supplierGallerySchema,
    promotions: supplierPromotionsSchema,
  }),
  listings: z.array(
    z.strictObject({
      id: z.uuid(),
      title: z.string(),
      description: z.string(),
      city: z.string(),
      region: z.string().nullable(),
      visibility: serviceListingVisibilitySchema,
      publicationStatus: z.enum(["draft", "published"]),
      pricingMethod: z.enum(["fixed", "starting_at", "quote_only"]),
      priceAmountPaise: z.number().int().nonnegative().nullable(),
      currency: z.literal("INR"),
      isSample: z.boolean(),
    }),
  ),
});

export type SupplierGalleryItem = z.infer<typeof supplierGalleryItemSchema>;
export type SupplierPromotion = z.infer<typeof supplierPromotionSchema>;
export type ServiceListingVisibility = z.infer<
  typeof serviceListingVisibilitySchema
>;
export type VenueClaimInput = z.infer<typeof venueClaimInputSchema>;
export type VenueClaimDto = z.infer<typeof venueClaimDtoSchema>;
export type SupplierBriefQuery = z.infer<typeof supplierBriefQuerySchema>;
export type SupplierBriefItem = z.infer<typeof supplierBriefItemSchema>;
export type SupplierQuoteInput = z.infer<typeof supplierQuoteInputSchema>;
export type SupplierProfilePreview = z.infer<
  typeof supplierProfilePreviewSchema
>;
