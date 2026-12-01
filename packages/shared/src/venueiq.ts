import { z } from "zod";

const optionalNullableNumber = z.number().finite().min(0).nullable().optional();
const optionalNullableInteger = z.number().int().min(0).nullable().optional();
const normalizedNullableNumber = z.number().finite().min(0).nullable();
const normalizedNullableInteger = z.number().int().min(0).nullable();

export const venueIqCategoryValues = [
  "five_star",
  "four_star",
  "business_hotel",
  "resort",
] as const;

export const venueIqCategorySchema = z.enum(venueIqCategoryValues);
export const venueIqCategoryOrUnclassifiedSchema = z.enum([
  ...venueIqCategoryValues,
  "unclassified",
]);

export const venueIqRoomDataSourceValues = [
  "hotel",
  "cvent",
  "manual",
  "adjacent",
  "unverified",
] as const;
export const venueIqRoomDataSourceSchema = z.enum(venueIqRoomDataSourceValues);

export const venueIqSegmentSchema = z.enum(["corporate", "social"]);
export const venueIqRateStatusSchema = z.enum(["published", "on_request"]);
export const venueIqDataConfidenceSchema = z.enum([
  "hotel_published",
  "indicative",
]);
export const venueIqSpaceCategorySchema = z.enum([
  "primary_hall",
  "outdoor_flexible",
  "pre_function",
  "auxiliary",
  "duplicate",
]);

const cventVenueRawSchema = z
  .object({
    url: z.string().nullable().optional(),
    retrievedOn: z.string().nullable().optional(),
    rooms: optionalNullableInteger,
    meetingSpaceSqFt: optionalNullableNumber,
    meetingRooms: optionalNullableInteger,
    largestRoomSqFt: optionalNullableNumber,
    dataQualityNote: z.string().nullable().optional(),
    roomsConflict: z.boolean().optional(),
    meetingSpaceInconsistent: z.boolean().optional(),
  })
  .passthrough();

export const venueIqRawHallSchema = z
  .object({
    name: z.string().trim().min(1).max(240),
    img: z.string().nullable().optional(),
    l: optionalNullableNumber,
    w: optionalNullableNumber,
    h: optionalNullableNumber,
    area: optionalNullableNumber,
    theatre: optionalNullableInteger,
    classroom: optionalNullableInteger,
    banquet: optionalNullableInteger,
    ushape: optionalNullableInteger,
    boardroom: optionalNullableInteger,
    conference: optionalNullableInteger,
    cluster: optionalNullableInteger,
    reception: optionalNullableInteger,
    level: z.string().nullable().optional(),
    divisible: z.string().nullable().optional(),
    spaceType: z.string().nullable().optional(),
    duplicateOf: z.string().nullable().optional(),
    hallSourceUrl: z.string().nullable().optional(),
    cventCrosscheckUrl: z.string().nullable().optional(),
    sourceSystem: z.string().nullable().optional(),
    hallVerification: z.string().nullable().optional(),
    verifiedAt: z.string().nullable().optional(),
    sourceAnomaly: z.string().nullable().optional(),
    dataQualityNote: z.string().nullable().optional(),
    dimensionNote: z.string().nullable().optional(),
    cventCrosscheck: z.unknown().nullable().optional(),
    cventFallbackFields: z.array(z.string()).optional(),
    cventDataDiscrepancies: z.array(z.string()).optional(),
    cventProvisionalReplacements: z.array(z.string()).optional(),
    cventRecord: z.boolean().optional(),
  })
  .passthrough();

export const venueIqRawVenueSchema = z
  .object({
    id: z.number().int().positive(),
    name: z.string().trim().min(1).max(300),
    city: z.string().trim().min(1).max(160),
    area: z.string().trim().max(300).nullable().optional(),
    cat: z.string().trim().min(1).max(100),
    rooms: optionalNullableInteger,
    cap: optionalNullableInteger,
    rate: optionalNullableInteger,
    breakout: z.boolean().nullable().optional(),
    tag: z.string().nullable().optional(),
    venue: z.string().nullable().optional(),
    sourceStatus: z.string().nullable().optional(),
    sourceUrl: z.string().nullable().optional(),
    img: z.string().nullable().optional(),
    photoReviewStatus: z.string().nullable().optional(),
    photoSourceDomain: z.string().nullable().optional(),
    halls: z.array(venueIqRawHallSchema),
    roomsVerified: z.boolean().optional(),
    roomsSourceUrl: z.string().nullable().optional(),
    roomsSourceNote: z.string().nullable().optional(),
    capVerified: z.boolean().optional(),
    capSourceUrl: z.string().nullable().optional(),
    capNote: z.string().nullable().optional(),
    roomDataSource: z.string().nullable().optional(),
    roomSourceIssue: z.boolean().optional(),
    adjacentHotelRooms: optionalNullableInteger,
    cvent: cventVenueRawSchema.nullable().optional(),
  })
  .passthrough();

export const venueIqRawDatasetSchema = z.array(venueIqRawVenueSchema);
export const venueIqCventDatasetSchema = z.record(
  z.string().regex(/^\d+$/),
  cventVenueRawSchema.passthrough(),
);

const categoryPairSchema = z.tuple([z.string().trim().min(1), z.string()]);
const venueIqDemoVendorRawSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().trim().min(1),
    category: z.string().trim().min(1),
    city: z.string().trim().min(1),
    description: z.string().max(1200).optional(),
    eventCategory: z.string().optional(),
    serviceAreas: z.string().optional(),
    tagline: z.string().max(180).optional(),
    specialties: z.string().optional(),
    priceNote: z.string().max(300).optional(),
    region: z.string().max(120).optional(),
    services: z
      .array(
        z
          .object({
            name: z.string().min(1).max(120),
            price: z.number().finite().min(0).optional(),
            unit: z.string().max(80).optional(),
            description: z.string().max(1200).optional(),
          })
          .passthrough(),
      )
      .optional(),
    demo: z.literal(true),
    demoSeed: z.literal(true),
  })
  .passthrough();

export const venueIqDemoSeedSchema = z
  .object({
    vendorCategories: z
      .object({
        corporate: z.array(categoryPairSchema),
        social: z.array(categoryPairSchema),
      })
      .passthrough(),
    socialCategoriesFull: z.array(categoryPairSchema),
    demoVendors: z.array(venueIqDemoVendorRawSchema),
  })
  .passthrough();

export const venueIqFilterSchema = z.object({
  q: z.string().trim().max(120).optional(),
  city: z.string().trim().min(1).max(120).optional(),
  segment: venueIqSegmentSchema.optional(),
  minCapacity: z.number().int().min(0).max(9000).optional(),
  maxRateInr: z.number().int().min(0).max(100_000_000).optional(),
  categories: z.array(venueIqCategorySchema).max(4).optional(),
  breakout: z.boolean().optional(),
  minRooms: z.number().int().min(0).max(100_000).optional(),
  needRooms: z.boolean().optional(),
  sort: z
    .enum(["recommended", "price", "capacity", "rooms"])
    .default("recommended"),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(50).default(15),
});

const estimatorInteger = (maximum: number) =>
  z.number().int().min(0).max(maximum);

export const venueCostEstimatorInputSchema = z
  .object({
    guests: z.number().int().min(1).max(100_000),
    days: z.number().int().min(1).max(365),
    nights: z.number().int().min(0).max(365),
    roomCount: estimatorInteger(100_000),
    roomRateInr: estimatorInteger(100_000_000).nullable(),
    fbPerPersonPerDayInr: estimatorInteger(100_000_000),
    venueCostPerDayInr: estimatorInteger(1_000_000_000),
    contingencyPercent: z.number().min(0).max(100),
  })
  .strict();

export type VenueIqCategory = z.infer<typeof venueIqCategorySchema>;
export type VenueIqCategoryOrUnclassified = z.infer<
  typeof venueIqCategoryOrUnclassifiedSchema
>;
export type VenueIqRoomDataSource = z.infer<typeof venueIqRoomDataSourceSchema>;
export type VenueIqSegment = z.infer<typeof venueIqSegmentSchema>;
export type VenueIqRateStatus = z.infer<typeof venueIqRateStatusSchema>;
export type VenueIqDataConfidence = z.infer<typeof venueIqDataConfidenceSchema>;
export type VenueIqSpaceCategory = z.infer<typeof venueIqSpaceCategorySchema>;
export type VenueIqRawHall = z.infer<typeof venueIqRawHallSchema>;
export type VenueIqRawVenue = z.infer<typeof venueIqRawVenueSchema>;
export type VenueIqRawDataset = z.infer<typeof venueIqRawDatasetSchema>;
export type VenueIqCventDataset = z.infer<typeof venueIqCventDatasetSchema>;
export type VenueIqDemoSeed = z.infer<typeof venueIqDemoSeedSchema>;
export type VenueIqFilter = z.infer<typeof venueIqFilterSchema>;
export type VenueCostEstimatorInput = z.infer<
  typeof venueCostEstimatorInputSchema
>;

export const venueIqHallCapacityFields = [
  "theatre",
  "classroom",
  "banquet",
  "ushape",
  "boardroom",
  "conference",
  "cluster",
  "reception",
] as const;

export type VenueIqHallCapacityField =
  (typeof venueIqHallCapacityFields)[number];

export interface VenueIqNormalizedHall {
  hallKey: string;
  sourceIndex: number;
  name: string;
  divisibilityNote: string | null;
  dimensions: {
    lengthFt: number | null;
    widthFt: number | null;
    heightFt: number | null;
    areaSqFt: number | null;
  };
  capacities: Record<VenueIqHallCapacityField, number | null>;
  hasPublishedCapacity: boolean;
  spaceCategory: VenueIqSpaceCategory;
  isDuplicateSpace: boolean;
  duplicateOf: string | null;
  countsTowardPrimaryHallCount: boolean;
  photo: {
    displayUrl: null;
    status: "unreviewed";
    sourceDomain: null;
  };
  provenance: {
    sourceSystem: string | null;
    cventCrosscheckUrl: string | null;
    verificationLabel: string | null;
    sourceUrl: string | null;
    discrepancies: readonly string[];
    fallbackFields: readonly string[];
    provisionalReplacementFields: readonly string[];
    notes: readonly string[];
    inventoryNotes: readonly VenueIqSourceNote[];
  };
  raw: VenueIqRawHall;
}

export interface VenueIqSourceNote {
  field: "dataQualityNote" | "dimensionNote" | "sourceAnomaly";
  text: string;
}

export interface VenueIqNormalizedVenue {
  legacyVenueIqId: number;
  name: string;
  city: string;
  area: string | null;
  category: VenueIqCategoryOrUnclassified;
  rawCategory: string;
  dataConfidence: VenueIqDataConfidence;
  guestRooms: number | null;
  adjacentHotelRooms: number | null;
  roomDataSource: VenueIqRoomDataSource;
  hasVerifiedRoomCount: boolean;
  eventCapacity: {
    rawValue: number | null;
    normalizedValue: number | null;
    hasVerifiedCapacity: boolean;
    status: "verified" | "indicative" | "on_request";
  };
  rate: {
    rawValue: number | null | undefined;
    amountInr: number | null;
    status: VenueIqRateStatus;
    label: "Indicative rate" | "Rate on request";
  };
  hasBreakoutRooms: boolean | null;
  hasOutdoorSpace: boolean;
  outdoorSpaceEvidence: readonly string[];
  hallCount: number;
  nonDuplicateHallCount: number;
  primaryHallCount: number;
  halls: readonly VenueIqNormalizedHall[];
  photo: {
    displayUrl: string | null;
    status: "approved" | "unreviewed" | "blocked";
    sourceDomain: string | null;
  };
  provenance: {
    sourceStatusLabel: string | null;
    venueSourceUrl: string | null;
    roomSourceUrl: string | null;
    roomSourceNote: string | null;
    capacitySourceUrl: string | null;
    capacityNote: string | null;
    venueNote: string | null;
    cventSourceUrl: string | null;
    cventRetrievedOn: string | null;
    cventNote: string | null;
    inventoryNotes: readonly VenueIqSourceNote[];
  };
  dataQuality: {
    roomsConflict: boolean;
    meetingSpaceInconsistent: boolean;
    roomSourceIssue: boolean;
    caveats: readonly string[];
  };
  raw: VenueIqRawVenue;
}

export interface VenueIqDemoSupplierSeed {
  sourceId: string;
  name: string;
  categoryLabel: string;
  city: string;
  isSample: true;
  sampleSetKey: "venueiq_demo_supplier_catalog_v14_20261120";
  bookingEligible: false;
  importedReviews: readonly [];
  raw: VenueIqDemoSeed["demoVendors"][number];
}

export const venueIqSourceNoteSchema = z
  .object({
    field: z.enum(["dataQualityNote", "dimensionNote", "sourceAnomaly"]),
    text: z.string().min(1),
  })
  .strict();

export const venueIqNormalizedHallSchema = z
  .object({
    hallKey: z.string().regex(/^H\d+-\d{3}$/),
    sourceIndex: z.number().int().min(0),
    name: z.string().min(1),
    divisibilityNote: z.string().nullable(),
    dimensions: z
      .object({
        lengthFt: normalizedNullableNumber,
        widthFt: normalizedNullableNumber,
        heightFt: normalizedNullableNumber,
        areaSqFt: normalizedNullableNumber,
      })
      .strict(),
    capacities: z
      .object({
        theatre: normalizedNullableInteger,
        classroom: normalizedNullableInteger,
        banquet: normalizedNullableInteger,
        ushape: normalizedNullableInteger,
        boardroom: normalizedNullableInteger,
        conference: normalizedNullableInteger,
        cluster: normalizedNullableInteger,
        reception: normalizedNullableInteger,
      })
      .strict(),
    hasPublishedCapacity: z.boolean(),
    spaceCategory: venueIqSpaceCategorySchema,
    isDuplicateSpace: z.boolean(),
    duplicateOf: z.string().nullable(),
    countsTowardPrimaryHallCount: z.boolean(),
    photo: z
      .object({
        displayUrl: z.null(),
        status: z.literal("unreviewed"),
        sourceDomain: z.null(),
      })
      .strict(),
    provenance: z
      .object({
        sourceSystem: z.string().nullable(),
        cventCrosscheckUrl: z.string().url().nullable(),
        verificationLabel: z.string().nullable(),
        sourceUrl: z.string().url().nullable(),
        discrepancies: z.array(z.string()),
        fallbackFields: z.array(z.string()),
        provisionalReplacementFields: z.array(z.string()),
        notes: z.array(z.string()),
        inventoryNotes: z.array(venueIqSourceNoteSchema),
      })
      .strict(),
    raw: venueIqRawHallSchema,
  })
  .strict();

export const venueIqNormalizedVenueSchema = z
  .object({
    legacyVenueIqId: z.number().int().positive(),
    name: z.string().min(1),
    city: z.string().min(1),
    area: z.string().nullable(),
    category: venueIqCategoryOrUnclassifiedSchema,
    rawCategory: z.string().min(1),
    dataConfidence: venueIqDataConfidenceSchema,
    guestRooms: normalizedNullableInteger,
    adjacentHotelRooms: normalizedNullableInteger,
    roomDataSource: venueIqRoomDataSourceSchema,
    hasVerifiedRoomCount: z.boolean(),
    eventCapacity: z
      .object({
        rawValue: normalizedNullableInteger,
        normalizedValue: normalizedNullableInteger,
        hasVerifiedCapacity: z.boolean(),
        status: z.enum(["verified", "indicative", "on_request"]),
      })
      .strict(),
    rate: z
      .object({
        rawValue: z.number().int().min(0).nullable().optional(),
        amountInr: normalizedNullableInteger,
        status: venueIqRateStatusSchema,
        label: z.enum(["Indicative rate", "Rate on request"]),
      })
      .strict(),
    hasBreakoutRooms: z.boolean().nullable(),
    hasOutdoorSpace: z.boolean(),
    outdoorSpaceEvidence: z.array(z.string()),
    hallCount: z.number().int().min(0),
    nonDuplicateHallCount: z.number().int().min(0),
    primaryHallCount: z.number().int().min(0),
    halls: z.array(venueIqNormalizedHallSchema),
    photo: z
      .object({
        displayUrl: z.string().url().nullable(),
        status: z.enum(["approved", "unreviewed", "blocked"]),
        sourceDomain: z.string().nullable(),
      })
      .strict(),
    provenance: z
      .object({
        sourceStatusLabel: z.string().nullable(),
        venueSourceUrl: z.string().url().nullable(),
        roomSourceUrl: z.string().url().nullable(),
        roomSourceNote: z.string().nullable(),
        capacitySourceUrl: z.string().url().nullable(),
        capacityNote: z.string().nullable(),
        venueNote: z.string().nullable(),
        cventSourceUrl: z.string().url().nullable(),
        cventRetrievedOn: z.string().nullable(),
        cventNote: z.string().nullable(),
        inventoryNotes: z.array(venueIqSourceNoteSchema),
      })
      .strict(),
    dataQuality: z
      .object({
        roomsConflict: z.boolean(),
        meetingSpaceInconsistent: z.boolean(),
        roomSourceIssue: z.boolean(),
        caveats: z.array(z.string()),
      })
      .strict(),
    raw: venueIqRawVenueSchema,
  })
  .strict();

export const venueIqDemoSupplierSeedSchema = z
  .object({
    sourceId: z.string().min(1),
    name: z.string().min(1),
    categoryLabel: z.string().min(1),
    city: z.string().min(1),
    isSample: z.literal(true),
    sampleSetKey: z.literal("venueiq_demo_supplier_catalog_v14_20261120"),
    bookingEligible: z.literal(false),
    importedReviews: z.tuple([]),
    raw: venueIqDemoSeedSchema.shape.demoVendors.element,
  })
  .strict();

export function getVenueIqRateStatus(rate: number | null | undefined):
  | { status: "published"; label: "Indicative rate"; amountInr: number }
  | {
      status: "on_request";
      label: "Rate on request";
      amountInr: null;
    } {
  if (rate === null || rate === undefined) {
    return { status: "on_request", label: "Rate on request", amountInr: null };
  }
  return { status: "published", label: "Indicative rate", amountInr: rate };
}

export function formatVenueIqNumber(value: number | null): string {
  return value === null ? "—" : new Intl.NumberFormat("en-IN").format(value);
}

export function formatVenueIqINR(value: number | null): string {
  return value === null
    ? "Rate on request"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
      }).format(value);
}

export function venueIqFeetToMeters(value: number | null): number | null {
  return value === null ? null : Math.round(value * 0.3048 * 10) / 10;
}

export function venueIqMetersToFeet(value: number | null): number | null {
  return value === null ? null : Math.round((value / 0.3048) * 10) / 10;
}

function sourceNotes(
  fields: readonly (readonly [
    VenueIqSourceNote["field"],
    string | null | undefined,
  ])[],
): VenueIqSourceNote[] {
  return fields
    .filter((entry): entry is readonly [VenueIqSourceNote["field"], string] =>
      Boolean(entry[1]?.trim()),
    )
    .map(([field, text]) => ({ field, text: text.trim() }));
}

function extractAdjacentHotelRooms(venue: VenueIqRawVenue): number | null {
  if (
    venue.adjacentHotelRooms !== undefined &&
    venue.adjacentHotelRooms !== null
  ) {
    return venue.adjacentHotelRooms;
  }
  const note = [venue.roomsSourceNote, venue.cvent?.dataQualityNote]
    .filter((value): value is string => Boolean(value))
    .join(" ");
  const match = note.match(
    /\b(\d+)\s+(?:guest\s+)?rooms?\s+(?:belong(?:s)? to|at)\s+(?:the\s+)?(?:adjoining|adjacent|nearby)\b/i,
  );
  return match ? Number(match[1]) : null;
}

function normalizeCategory(value: string): VenueIqCategoryOrUnclassified {
  switch (value.trim().toLowerCase()) {
    case "5 star":
      return "five_star";
    case "4 star":
      return "four_star";
    case "business hotel":
      return "business_hotel";
    case "resort":
      return "resort";
    default:
      return "unclassified";
  }
}

function normalizeDataConfidence(
  sourceStatus: string | null | undefined,
): VenueIqDataConfidence {
  return sourceStatus?.toLowerCase().includes("unverified") ||
    sourceStatus?.toLowerCase().includes("indicative")
    ? "indicative"
    : "hotel_published";
}

function normalizeRoomDataSource(
  value: string | null | undefined,
): VenueIqRoomDataSource {
  const parsed = venueIqRoomDataSourceSchema.safeParse(value);
  return parsed.success ? parsed.data : "unverified";
}

function safeHttpsUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

function nullableValue(value: number | null | undefined): number | null {
  return value === undefined || value === null ? null : value;
}

function normalizedHallCapacity(
  value: number | null | undefined,
): number | null {
  return value === undefined || value === null || value === 0 ? null : value;
}

function hallSpaceCategory(hall: VenueIqRawHall): VenueIqSpaceCategory {
  if (hall.duplicateOf) return "duplicate";

  const explicitType = hall.spaceType?.toLowerCase() ?? "";
  if (explicitType.includes("pre-function")) return "pre_function";
  if (explicitType.includes("outdoor") || explicitType.includes("flexible")) {
    return "outdoor_flexible";
  }

  if (/\bpre[\s-]?function\b/i.test(hall.name)) return "pre_function";
  if (
    /\blounge\b|\blawn\b|\bdeck\b|\bterrace\b|\bfoyer\b|\bpoolside\b/i.test(
      hall.name,
    )
  ) {
    return "auxiliary";
  }
  return "primary_hall";
}

function normalizeHall(
  venueId: number,
  hall: VenueIqRawHall,
  sourceIndex: number,
): VenueIqNormalizedHall {
  const spaceCategory = hallSpaceCategory(hall);
  const capacities: Record<VenueIqHallCapacityField, number | null> = {
    theatre: normalizedHallCapacity(hall.theatre),
    classroom: normalizedHallCapacity(hall.classroom),
    banquet: normalizedHallCapacity(hall.banquet),
    ushape: normalizedHallCapacity(hall.ushape),
    boardroom: normalizedHallCapacity(hall.boardroom),
    conference: normalizedHallCapacity(hall.conference),
    cluster: normalizedHallCapacity(hall.cluster),
    reception: normalizedHallCapacity(hall.reception),
  };
  const inventoryNotes = sourceNotes([
    ["dataQualityNote", hall.dataQualityNote],
    ["dimensionNote", hall.dimensionNote],
    ["sourceAnomaly", hall.sourceAnomaly],
  ]);

  return {
    hallKey: `H${venueId}-${String(sourceIndex + 1).padStart(3, "0")}`,
    sourceIndex,
    name: hall.name,
    divisibilityNote: hall.divisible ?? null,
    dimensions: {
      lengthFt: nullableValue(hall.l),
      widthFt: nullableValue(hall.w),
      heightFt: nullableValue(hall.h),
      areaSqFt: nullableValue(hall.area),
    },
    capacities,
    hasPublishedCapacity: Object.values(capacities).some(
      (capacity) => capacity !== null,
    ),
    spaceCategory,
    isDuplicateSpace: spaceCategory === "duplicate",
    duplicateOf: hall.duplicateOf ?? null,
    countsTowardPrimaryHallCount: spaceCategory === "primary_hall",
    photo: { displayUrl: null, status: "unreviewed", sourceDomain: null },
    provenance: {
      sourceSystem: hall.sourceSystem ?? null,
      cventCrosscheckUrl: safeHttpsUrl(hall.cventCrosscheckUrl),
      verificationLabel: hall.hallVerification ?? null,
      sourceUrl: safeHttpsUrl(hall.hallSourceUrl),
      discrepancies: [...(hall.cventDataDiscrepancies ?? [])],
      fallbackFields: [...(hall.cventFallbackFields ?? [])],
      provisionalReplacementFields: [
        ...(hall.cventProvisionalReplacements ?? []),
      ],
      notes: inventoryNotes.map(({ text }) => text),
      inventoryNotes,
    },
    raw: hall,
  };
}

function outdoorEvidence(venue: VenueIqRawVenue): string[] {
  const evidence: string[] = [];
  const venueText = [venue.name, venue.venue]
    .filter((part): part is string => Boolean(part))
    .join(" ");
  if (
    /\b(lawn|garden|outdoor|terrace|beach|poolside|deck)\b/i.test(venueText)
  ) {
    evidence.push("venue_text");
  }
  if (normalizeCategory(venue.cat) === "resort") {
    evidence.push("resort_category");
  }
  return evidence;
}

function venueCaveats(venue: VenueIqRawVenue): string[] {
  return [
    venue.roomsSourceNote,
    venue.capNote,
    venue.venue,
    venue.cvent?.dataQualityNote,
  ]
    .filter((note): note is string => Boolean(note))
    .map((note) => note.trim())
    .filter(Boolean);
}

export function transformVenueIqVenue(input: unknown): VenueIqNormalizedVenue {
  const venue = venueIqRawVenueSchema.parse(input);
  const halls = venue.halls.map((hall, index) =>
    normalizeHall(venue.id, hall, index),
  );
  const rawCapacity = nullableValue(venue.cap);
  const normalizedCapacity =
    rawCapacity === null || rawCapacity === 0 ? null : rawCapacity;
  const roomDataSource = normalizeRoomDataSource(venue.roomDataSource);
  const rate = getVenueIqRateStatus(venue.rate);
  const inventoryNotes = sourceNotes([
    ["dataQualityNote", venue.cvent?.dataQualityNote],
  ]);
  const photoStatus =
    venue.photoReviewStatus === "approved"
      ? "approved"
      : venue.photoReviewStatus === "blocked"
        ? "blocked"
        : "unreviewed";
  const evidence = outdoorEvidence(venue);

  return {
    legacyVenueIqId: venue.id,
    name: venue.name,
    city: venue.city,
    area: venue.area ?? null,
    category: normalizeCategory(venue.cat),
    rawCategory: venue.cat,
    dataConfidence: normalizeDataConfidence(venue.sourceStatus),
    guestRooms:
      roomDataSource === "adjacent" && venue.rooms === 0
        ? null
        : nullableValue(venue.rooms),
    adjacentHotelRooms: extractAdjacentHotelRooms(venue),
    roomDataSource,
    hasVerifiedRoomCount: venue.roomsVerified === true,
    eventCapacity: {
      rawValue: rawCapacity,
      normalizedValue: normalizedCapacity,
      hasVerifiedCapacity:
        normalizedCapacity !== null && venue.capVerified === true,
      status:
        normalizedCapacity === null
          ? "on_request"
          : venue.capVerified === true
            ? "verified"
            : "indicative",
    },
    rate: { rawValue: venue.rate, ...rate },
    hasBreakoutRooms: venue.breakout ?? null,
    hasOutdoorSpace: evidence.length > 0,
    outdoorSpaceEvidence: evidence,
    hallCount: halls.length,
    nonDuplicateHallCount: halls.filter((hall) => !hall.isDuplicateSpace)
      .length,
    primaryHallCount: halls.filter((hall) => hall.countsTowardPrimaryHallCount)
      .length,
    halls,
    photo: {
      displayUrl: photoStatus === "approved" ? safeHttpsUrl(venue.img) : null,
      status: photoStatus,
      sourceDomain: venue.photoSourceDomain ?? null,
    },
    provenance: {
      sourceStatusLabel: venue.sourceStatus ?? null,
      venueSourceUrl: safeHttpsUrl(venue.sourceUrl),
      roomSourceUrl: safeHttpsUrl(venue.roomsSourceUrl),
      roomSourceNote: venue.roomsSourceNote ?? null,
      capacitySourceUrl: safeHttpsUrl(venue.capSourceUrl),
      capacityNote: venue.capNote ?? null,
      venueNote: venue.venue ?? null,
      cventSourceUrl: safeHttpsUrl(venue.cvent?.url),
      cventRetrievedOn: venue.cvent?.retrievedOn ?? null,
      cventNote: venue.cvent?.dataQualityNote ?? null,
      inventoryNotes,
    },
    dataQuality: {
      roomsConflict: venue.cvent?.roomsConflict === true,
      meetingSpaceInconsistent: venue.cvent?.meetingSpaceInconsistent === true,
      roomSourceIssue: venue.roomSourceIssue === true,
      caveats: venueCaveats(venue),
    },
    raw: venue,
  };
}

export function transformVenueIqDataset(
  input: unknown,
  cventInput?: unknown,
): VenueIqNormalizedVenue[] {
  const raw = venueIqRawDatasetSchema.parse(input);
  const cvent =
    cventInput === undefined
      ? undefined
      : venueIqCventDatasetSchema.parse(cventInput);
  return raw.map((venue) => {
    const secondary = cvent?.[String(venue.id)];
    return transformVenueIqVenue({
      ...venue,
      cvent: secondary ? { ...secondary, ...venue.cvent } : venue.cvent,
    });
  });
}

export function transformVenueIqDemoSeed(
  input: unknown,
): VenueIqDemoSupplierSeed[] {
  const seed = venueIqDemoSeedSchema.parse(input);
  return seed.demoVendors.map((vendor) => ({
    sourceId: vendor.id,
    name: vendor.name,
    categoryLabel: vendor.category,
    city: vendor.city,
    isSample: true,
    sampleSetKey: "venueiq_demo_supplier_catalog_v14_20261120",
    bookingEligible: false,
    importedReviews: [],
    raw: vendor,
  }));
}
