import { z } from "zod";
import { publicVenueCardSchema } from "./venues.js";

export const eventBriefStatuses = ["draft", "submitted", "withdrawn"] as const;
export const eventBriefAdminStatuses = ["new", "in_review", "closed"] as const;
export const eventBriefVenueStatuses = [
  "shortlisted",
  "sent",
  "quoted",
  "declined",
  "withdrawn",
] as const;

export const eventBriefStatusSchema = z.enum(eventBriefStatuses);
export const eventBriefAdminStatusSchema = z.enum(eventBriefAdminStatuses);
export const eventBriefVenueStatusSchema = z.enum(eventBriefVenueStatuses);

const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((timezone) => {
    if (timezone === "UTC") return true;
    if (/^[+-]/.test(timezone)) return false;
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: timezone });
      return true;
    } catch {
      return false;
    }
  }, "Use a valid IANA timezone identifier.");

const venueIdsSchema = z
  .array(z.uuid())
  .min(1)
  .max(3)
  .refine((ids) => new Set(ids).size === ids.length, {
    message: "Choose each venue only once.",
  });

const eventBriefFields = z.strictObject({
  title: z.string().trim().min(1).max(160),
  segment: z.enum(["corporate", "social"]),
  eventType: z.string().trim().min(1).max(120),
  city: z.string().trim().min(1).max(120),
  eventDate: z.iso.date(),
  timezone: timezoneSchema,
  dateFlexible: z.boolean().default(false),
  delegateCount: z.number().int().min(1).max(100_000),
  guestRoomsNeeded: z.number().int().min(0).max(100_000).nullable().optional(),
  roomNights: z.number().int().min(0).max(365_000).nullable().optional(),
  budgetInr: z.number().int().min(0).max(2_147_483_647).nullable().optional(),
  cateringPreference: z.string().trim().max(500).nullable().optional(),
  avRequirements: z.string().trim().max(1000).nullable().optional(),
  notes: z.string().trim().max(3000).nullable().optional(),
  shortlistedVenueIds: venueIdsSchema,
});

export const eventBriefCreateInputSchema = eventBriefFields.extend({
  idempotencyKey: z.uuid(),
  submitImmediately: z.boolean().default(false),
});

export const eventBriefUpdateInputSchema = eventBriefFields;

export const eventBriefListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  status: eventBriefStatusSchema.optional(),
});

export const adminEventBriefListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  adminStatus: eventBriefAdminStatusSchema.optional(),
});

export const adminEventBriefStatusInputSchema = z.strictObject({
  status: eventBriefAdminStatusSchema,
});

export const eventBriefVenueDtoSchema = z.strictObject({
  venueId: z.uuid(),
  sortOrder: z.number().int().min(1).max(3),
  status: eventBriefVenueStatusSchema,
  statusUpdatedAt: z.iso.datetime(),
  venue: publicVenueCardSchema.nullable(),
  response: z
    .strictObject({
      amountInr: z.number().int().min(0).nullable(),
      note: z.string().max(2000).nullable(),
      receivedAt: z.iso.datetime().nullable(),
    })
    .nullable(),
});

export const eventBriefDtoSchema = z.strictObject({
  id: z.uuid(),
  title: z.string().min(1).max(160),
  segment: z.enum(["corporate", "social"]),
  eventType: z.string().min(1).max(120).nullable(),
  city: z.string().min(1).max(120),
  eventDate: z.iso.date(),
  timezone: timezoneSchema,
  dateFlexible: z.boolean(),
  delegateCount: z.number().int().min(1).max(100_000),
  guestRoomsNeeded: z.number().int().min(0).max(100_000).nullable(),
  roomNights: z.number().int().min(0).max(365_000).nullable(),
  budgetInr: z.number().int().min(0).nullable(),
  cateringPreference: z.string().max(500).nullable(),
  avRequirements: z.string().max(1000).nullable(),
  notes: z.string().max(3000).nullable(),
  status: eventBriefStatusSchema,
  adminStatus: eventBriefAdminStatusSchema,
  submittedAt: z.iso.datetime().nullable(),
  withdrawnAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  venues: z.array(eventBriefVenueDtoSchema).max(3),
});

export const eventBriefListResponseSchema = z.strictObject({
  eventBriefs: z.array(eventBriefDtoSchema),
  pagination: z.strictObject({
    page: z.number().int().min(1).max(1000),
    pageSize: z.number().int().min(1).max(50),
    total: z.number().int().min(0),
  }),
});

export const eventBriefCreateResultSchema = z.strictObject({
  eventBrief: eventBriefDtoSchema,
  replayed: z.boolean(),
});

export const adminEventBriefListResponseSchema = z.strictObject({
  eventBriefs: z.array(eventBriefDtoSchema),
  pagination: z.strictObject({
    page: z.number().int().min(1).max(1000),
    pageSize: z.number().int().min(1).max(50),
    total: z.number().int().min(0),
  }),
});

export function canTransitionEventBriefStatus(
  current: z.infer<typeof eventBriefStatusSchema>,
  next: z.infer<typeof eventBriefStatusSchema>,
): boolean {
  return (
    (current === "draft" && (next === "submitted" || next === "withdrawn")) ||
    (current === "submitted" && next === "withdrawn")
  );
}

export function canTransitionEventBriefAdminStatus(
  current: z.infer<typeof eventBriefAdminStatusSchema>,
  next: z.infer<typeof eventBriefAdminStatusSchema>,
): boolean {
  return (
    (current === "new" && (next === "in_review" || next === "closed")) ||
    (current === "in_review" && next === "closed")
  );
}

export type EventBriefStatus = z.infer<typeof eventBriefStatusSchema>;
export type EventBriefAdminStatus = z.infer<typeof eventBriefAdminStatusSchema>;
export type EventBriefVenueStatus = z.infer<typeof eventBriefVenueStatusSchema>;
export type EventBriefCreateInput = z.infer<typeof eventBriefCreateInputSchema>;
export type EventBriefUpdateInput = z.infer<typeof eventBriefUpdateInputSchema>;
export type EventBriefListQuery = z.infer<typeof eventBriefListQuerySchema>;
export type AdminEventBriefListQuery = z.infer<
  typeof adminEventBriefListQuerySchema
>;
export type AdminEventBriefStatusInput = z.infer<
  typeof adminEventBriefStatusInputSchema
>;
export type EventBriefDto = z.infer<typeof eventBriefDtoSchema>;
