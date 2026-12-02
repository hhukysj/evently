import { z } from "zod";

const venueCategorySchema = z.enum([
  "five_star",
  "four_star",
  "business_hotel",
  "resort",
]);
const nullableNonnegativeInt = z.number().int().nonnegative().nullable();
const nullableNonnegativeNumber = z.number().nonnegative().nullable();
const httpsUrl = z
  .string()
  .url()
  .refine((value) => new URL(value).protocol === "https:", {
    message: "URL must use HTTPS.",
  })
  .nullable();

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

export const adminVenueInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  city: z.string().trim().min(1).max(120),
  area: z.string().trim().min(1).max(300),
  category: venueCategorySchema,
  guestRooms: nullableNonnegativeInt.optional(),
  adjacentHotelRooms: nullableNonnegativeInt.optional(),
  maxEventCapacity: z.number().int().min(0).max(100_000).optional(),
  indicativeRateInr: nullableNonnegativeInt.optional(),
  hasBreakoutRooms: z.boolean().nullable().optional(),
  hasOutdoorSpace: z.boolean().optional(),
  venueSummary: z.string().trim().max(4000).nullable().optional(),
  sourceUrl: httpsUrl.optional(),
  roomsSourceUrl: httpsUrl.optional(),
  capacitySourceUrl: httpsUrl.optional(),
});

export const adminVenuePatchSchema = adminVenueInputSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one venue field is required.",
  });

export const adminVenueHallInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(240),
  lengthFt: nullableNonnegativeNumber.optional(),
  widthFt: nullableNonnegativeNumber.optional(),
  heightFt: nullableNonnegativeNumber.optional(),
  areaSqFt: nullableNonnegativeNumber.optional(),
  theatre: nullableNonnegativeInt.optional(),
  classroom: nullableNonnegativeInt.optional(),
  banquet: nullableNonnegativeInt.optional(),
  ushape: nullableNonnegativeInt.optional(),
  boardroom: nullableNonnegativeInt.optional(),
  conference: nullableNonnegativeInt.optional(),
  cluster: nullableNonnegativeInt.optional(),
  reception: nullableNonnegativeInt.optional(),
  level: z.string().trim().max(120).nullable().optional(),
  divisibilityNote: z.string().trim().max(2000).nullable().optional(),
  spaceType: z
    .enum(["hall", "outdoor_flexible", "prefunction_not_independent"])
    .optional(),
  hallSourceUrl: httpsUrl.optional(),
});

export const adminVenueHallPatchSchema = adminVenueHallInputSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one hall field is required.",
  });

export const adminVenueManagementQuerySchema = z.strictObject({
  q: z.string().trim().max(120).optional(),
});

export const adminVenueExportQuerySchema = z.strictObject({
  format: z.enum(["csv", "json"]).default("csv"),
  dataset: z.enum(["master", "cvent-audit"]).default("master"),
});

export const adminVenueHallDtoSchema = z.strictObject({
  id: z.uuid(),
  archivedAt: z.iso.datetime().nullable(),
  hallKey: z.string().min(1).max(32),
  name: z.string().min(1).max(240),
  lengthFt: nullableNonnegativeNumber,
  widthFt: nullableNonnegativeNumber,
  heightFt: nullableNonnegativeNumber,
  areaSqFt: nullableNonnegativeNumber,
  theatre: nullableNonnegativeInt,
  classroom: nullableNonnegativeInt,
  banquet: nullableNonnegativeInt,
  ushape: nullableNonnegativeInt,
  boardroom: nullableNonnegativeInt,
  conference: nullableNonnegativeInt,
  cluster: nullableNonnegativeInt,
  reception: nullableNonnegativeInt,
  level: z.string().nullable(),
  divisibilityNote: z.string().nullable(),
  spaceType: z.enum([
    "hall",
    "outdoor_flexible",
    "prefunction_not_independent",
  ]),
  verificationKind: z
    .enum([
      "official_chart",
      "official_schedule_pending",
      "cvent_secondary",
      "cvent_provisional",
      "manual",
    ])
    .nullable(),
  verificationLabel: z.string().nullable(),
  hallSourceUrl: z.string().nullable(),
  sourceSystem: z.string().nullable(),
  cventCrosscheckUrl: z.string().nullable(),
  manuallyEdited: z.boolean(),
  cventDisagreedFields: z.array(z.string()).nullable(),
  cventFallbackFields: z.array(z.string()).nullable(),
  cventProvisionalReplacements: z.array(z.string()).nullable(),
  duplicateOfHallId: z.uuid().nullable(),
  duplicateOfLabel: z.string().nullable(),
  sourceAnomaly: z.string().nullable(),
  dimensionNote: z.string().nullable(),
  dataQualityNote: z.string().nullable(),
});

export const adminVenueManagementDtoSchema = z.strictObject({
  id: z.uuid(),
  legacyVenueIqId: z.number().int().positive().nullable(),
  name: z.string().min(1).max(200),
  city: z.string().min(1).max(120),
  area: z.string().max(300),
  category: venueCategorySchema,
  guestRooms: nullableNonnegativeInt,
  roomDataSource: z.enum([
    "hotel",
    "cvent",
    "manual",
    "adjacent",
    "unverified",
  ]),
  adjacentHotelRooms: nullableNonnegativeInt,
  maxEventCapacity: z.number().int().nonnegative(),
  capacityVerified: z.boolean(),
  indicativeRateInr: nullableNonnegativeInt,
  hasBreakoutRooms: z.boolean().nullable(),
  hasOutdoorSpace: z.boolean(),
  venueSummary: z.string().nullable(),
  photoUrl: z.string().nullable(),
  photoLicenseStatus: z.enum(["unreviewed", "approved", "blocked"]),
  sourceStatusLabel: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  roomsSourceUrl: z.string().nullable(),
  roomsSourceNote: z.string().nullable(),
  roomsVerified: z.boolean(),
  capacitySourceUrl: z.string().nullable(),
  dataConfidence: z.enum(["hotel_published", "indicative"]),
  cventUrl: z.string().nullable(),
  cventRetrievedOn: z.string().nullable(),
  cventRooms: nullableNonnegativeInt,
  cventMeetingSpaceSqFt: nullableNonnegativeNumber,
  cventMeetingRooms: nullableNonnegativeInt,
  cventLargestRoomSqFt: nullableNonnegativeNumber,
  cventNote: z.string().nullable(),
  cventRoomsConflict: z.boolean(),
  cventMeetingSpaceInconsistent: z.boolean(),
  roomSourceIssue: z.boolean(),
  isSample: z.boolean(),
  isPublished: z.boolean(),
  moderationStatus: z.enum(["visible", "hidden"]),
  isFeatured: z.boolean(),
  governanceStatus: z.enum(["active", "hidden", "flagged"]),
  governanceNote: z.string().nullable(),
  halls: z.array(adminVenueHallDtoSchema).max(1000),
});

export const adminVenueOverviewDtoSchema = z.strictObject({
  venues: z.number().int().nonnegative(),
  visibleHalls: z.number().int().nonnegative(),
  hiddenHalls: z.number().int().nonnegative(),
  flaggedDuplicates: z.number().int().nonnegative(),
  cventDiscrepancies: z.number().int().nonnegative(),
  pendingClaims: z.number().int().nonnegative(),
  pendingBriefs: z.number().int().nonnegative(),
});

export type AdminVenueInput = z.infer<typeof adminVenueInputSchema>;
export type AdminVenuePatch = z.infer<typeof adminVenuePatchSchema>;
export type AdminVenueHallInput = z.infer<typeof adminVenueHallInputSchema>;
export type AdminVenueHallPatch = z.infer<typeof adminVenueHallPatchSchema>;
export type AdminVenueManagementDto = z.infer<
  typeof adminVenueManagementDtoSchema
>;
export type AdminVenueOverviewDto = z.infer<typeof adminVenueOverviewDtoSchema>;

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

export const venueImportCsvHeaders = [
  "Hotel ID",
  "Hotel Name",
  "City",
  "Locality",
  "Property Category",
  "Guest Rooms",
  "Room Data Source",
  "Hotel Data Status",
  "Max Event Capacity (Pax)",
  "Indicative Room Rate (INR)",
  "Breakout Rooms",
  "Venue Summary",
  "Hotel Photo URL",
  "Hall Key",
  "Hall / Space",
  "Length (ft)",
  "Width (ft)",
  "Height (ft)",
  "Area (sq ft)",
  "Theatre",
  "Classroom",
  "Banquet",
  "U-Shape",
  "Conference",
  "Boardroom",
  "Cluster",
  "Reception",
  "Floor / Level",
  "Divisibility / Notes",
  "Hall Verification Status",
  "Customer Hall Display",
  "Hall Photo URL",
  "Official Hotel Source URL",
  "Room Inventory Source URL",
  "Hall Source URL",
  "Cvent Venue URL",
  "Cvent Hall URL",
  "Internal Verification Notes",
] as const;

export const venueCsvImportPreviewInputSchema = z.strictObject({
  fileName: z.string().trim().min(1).max(255),
  csvText: z.string().max(5_242_880),
});

export const venueCsvImportRowErrorSchema = z.strictObject({
  rowNumber: z.number().int().positive(),
  message: z.string().min(1).max(500),
});

export const venueCsvImportPreviewRowSchema = z.strictObject({
  rowNumber: z.number().int().positive(),
  hotelId: z.string().nullable(),
  venueName: z.string().min(1).max(200),
  hallKey: z.string().nullable(),
  action: z.enum([
    "create_venue",
    "update_venue",
    "create_hall",
    "update_hall",
  ]),
  manualEditProtectedFields: z.array(z.string().max(80)).max(100),
});

export const venueCsvImportPreviewDtoSchema = z.strictObject({
  id: z.uuid(),
  status: z.enum(["previewed", "applied", "undone", "rejected"]),
  fileName: z.string().min(1).max(255),
  fileSha256: z.string().length(64),
  validRowCount: z.number().int().nonnegative(),
  rowErrorCount: z.number().int().nonnegative(),
  manualEditProtectedFieldCount: z.number().int().nonnegative(),
  manualEditConflictCount: z.number().int().nonnegative(),
  createdVenueCount: z.number().int().nonnegative(),
  updatedVenueCount: z.number().int().nonnegative(),
  createdHallCount: z.number().int().nonnegative(),
  updatedHallCount: z.number().int().nonnegative(),
  rows: z.array(venueCsvImportPreviewRowSchema).max(1000),
  rowErrors: z.array(venueCsvImportRowErrorSchema).max(1000),
  createdAt: z.iso.datetime(),
  appliedAt: z.iso.datetime().nullable(),
  undoneAt: z.iso.datetime().nullable(),
});

export const venueCsvImportApplyInputSchema = z.strictObject({
  id: z.uuid(),
});
export const venueCsvImportBatchListDtoSchema = z.object({
  batches: z.array(venueCsvImportPreviewDtoSchema).max(100),
});

export type VenueCsvImportPreviewInput = z.infer<
  typeof venueCsvImportPreviewInputSchema
>;
export type VenueCsvImportPreviewDto = z.infer<
  typeof venueCsvImportPreviewDtoSchema
>;
export type VenueCsvImportPreviewRow = z.infer<
  typeof venueCsvImportPreviewRowSchema
>;
