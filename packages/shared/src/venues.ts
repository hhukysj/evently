import { z } from "zod";

const queryNumber = (schema: z.ZodNumber) =>
  z.preprocess((value) => {
    if (value === undefined || value === "") return undefined;
    if (typeof value === "string" && /^\d+$/.test(value)) {
      return Number(value);
    }
    return value;
  }, schema.optional());

const queryBoolean = z.preprocess((value) => {
  if (value === undefined || value === "") return undefined;
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return value;
}, z.boolean().optional());

const queryCategories = z.preprocess(
  (value) => {
    if (typeof value === "string") return value.split(",").filter(Boolean);
    return value;
  },
  z
    .array(z.enum(["five_star", "four_star", "business_hotel", "resort"]))
    .max(4)
    .optional(),
);

export const venueSearchQuerySchema = z
  .strictObject({
    q: z.string().trim().max(120).optional(),
    city: z.string().trim().min(1).max(120).optional(),
    segment: z.enum(["corporate", "social"]).optional(),
    // Venue data has no event-type compatibility field. This validated value
    // is planning context only; it does not imply availability or matching.
    eventType: z.string().trim().min(1).max(80).optional(),
    // This is planning context only, not an availability or search filter.
    eventDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((value) => {
        const parsed = new Date(`${value}T00:00:00.000Z`);
        return (
          Number.isFinite(parsed.getTime()) &&
          parsed.toISOString().slice(0, 10) === value
        );
      }, "Enter a valid event date")
      .optional(),
    minCapacity: queryNumber(z.number().int().min(0).max(9000)),
    maxRate: queryNumber(z.number().int().min(0).max(100_000_000)),
    categories: queryCategories,
    "categories[]": queryCategories,
    breakout: queryBoolean,
    minRooms: queryNumber(z.number().int().min(0).max(100_000)),
    rooms150: queryBoolean,
    needRooms: queryBoolean,
    sort: z
      .enum(["recommended", "price", "capacity", "rooms"])
      .default("recommended"),
    page: queryNumber(z.number().int().min(1).max(10_000)).default(1),
    pageSize: queryNumber(z.number().int().min(1).max(50)).default(15),
  })
  .transform(({ "categories[]": bracketCategories, maxRate, ...query }) => ({
    ...query,
    maxRateInr: maxRate,
    categories: query.categories ?? bracketCategories,
    minRooms:
      query.rooms150 || query.needRooms
        ? Math.max(query.minRooms ?? 0, query.rooms150 ? 150 : 1)
        : query.minRooms,
  }));

export const venueHallSearchQuerySchema = z.strictObject({
  q: z.string().trim().max(120).optional(),
  minTheatre: queryNumber(z.number().int().min(0).max(9000)),
  minArea: queryNumber(z.number().int().min(0).max(1_000_000)),
  minHeight: queryNumber(z.number().int().min(0).max(500)),
  page: queryNumber(z.number().int().min(1).max(10_000)).default(1),
  pageSize: queryNumber(z.number().int().min(1).max(50)).default(6),
});

export const venueCompareQuerySchema = z
  .strictObject({
    ids: z
      .string()
      .transform((value) => value.split(",").map((id) => id.trim()))
      .pipe(z.array(z.uuid()).min(2).max(3)),
  })
  .superRefine(({ ids }, context) => {
    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: "custom",
        path: ["ids"],
        message: "Venue IDs must be unique",
      });
    }
  });

export const venueIdParamsSchema = z.strictObject({ id: z.uuid() });

const venueCategorySchema = z.enum([
  "five_star",
  "four_star",
  "business_hotel",
  "resort",
]);
const capacitySchema = z
  .object({
    value: z.number().int().nonnegative().nullable(),
    status: z.enum(["verified", "indicative", "on_request"]),
    scope: z.literal("venue_total"),
  })
  .strict();

export const publicVenueCardSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    city: z.string(),
    area: z.string(),
    category: venueCategorySchema,
    guestRooms: z.number().int().nonnegative().nullable(),
    adjacentHotelRooms: z.number().int().nonnegative().nullable(),
    indicativeRateInr: z.number().int().nonnegative().nullable(),
    eventCapacity: capacitySchema,
    hasBreakoutRooms: z.boolean().nullable(),
    hasOutdoorSpace: z.boolean(),
    hallCount: z.number().int().nonnegative(),
    dataConfidence: z.enum(["hotel_published", "indicative"]),
    isSample: z.boolean(),
    photoUrl: z.string().url().nullable(),
    venueSummary: z.string().nullable(),
    needsVenueConfirmation: z.literal(true),
  })
  .strict();

export const publicVenueHallSchema = z
  .object({
    id: z.uuid(),
    hallKey: z.string(),
    name: z.string(),
    level: z.string().nullable(),
    dimensions: z
      .object({
        lengthFt: z.number().nonnegative().nullable(),
        widthFt: z.number().nonnegative().nullable(),
        heightFt: z.number().nonnegative().nullable(),
        areaSqFt: z.number().nonnegative().nullable(),
      })
      .strict(),
    capacities: z
      .object({
        theatre: z.number().int().nonnegative().nullable(),
        classroom: z.number().int().nonnegative().nullable(),
        banquet: z.number().int().nonnegative().nullable(),
        ushape: z.number().int().nonnegative().nullable(),
        boardroom: z.number().int().nonnegative().nullable(),
        conference: z.number().int().nonnegative().nullable(),
        cluster: z.number().int().nonnegative().nullable(),
        reception: z.number().int().nonnegative().nullable(),
      })
      .strict(),
    divisibilityNote: z.string().nullable(),
    spaceType: z.enum([
      "hall",
      "outdoor_flexible",
      "prefunction_not_independent",
    ]),
    hasPublishedCapacity: z.boolean(),
    needsVenueConfirmation: z.literal(true),
    photoUrl: z.string().url().nullable(),
  })
  .strict();

export const publicVenueDetailSchema = publicVenueCardSchema.extend({
  halls: z.array(publicVenueHallSchema),
});

export const publicVenueListResponseSchema = z
  .object({
    items: z.array(publicVenueCardSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
    stats: z
      .object({
        totalVenues: z.number().int().nonnegative(),
        totalCities: z.number().int().nonnegative(),
      })
      .strict(),
  })
  .strict();

export const publicVenueCitiesResponseSchema = z
  .object({
    cities: z.array(
      z
        .object({
          city: z.string(),
          venueCount: z.number().int().positive(),
        })
        .strict(),
    ),
  })
  .strict();

export const publicVenueCompareResponseSchema = z
  .object({ items: z.array(publicVenueDetailSchema).min(2).max(3) })
  .strict();

export const publicHallListResponseSchema = z
  .object({
    items: z.array(
      publicVenueHallSchema.extend({
        venue: z
          .object({ id: z.uuid(), name: z.string(), city: z.string() })
          .strict(),
      }),
    ),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  })
  .strict();

export type VenueSearchQuery = z.infer<typeof venueSearchQuerySchema>;
export type VenueHallSearchQuery = z.infer<typeof venueHallSearchQuerySchema>;
export type VenueCompareQuery = z.infer<typeof venueCompareQuerySchema>;
export type PublicVenueCard = z.infer<typeof publicVenueCardSchema>;
export type PublicVenueHall = z.infer<typeof publicVenueHallSchema>;
export type PublicVenueDetail = z.infer<typeof publicVenueDetailSchema>;
export type PublicVenueListResponse = z.infer<
  typeof publicVenueListResponseSchema
>;
export type PublicVenueCitiesResponse = z.infer<
  typeof publicVenueCitiesResponseSchema
>;
export type PublicVenueCompareResponse = z.infer<
  typeof publicVenueCompareResponseSchema
>;
export type PublicHallListResponse = z.infer<
  typeof publicHallListResponseSchema
>;
