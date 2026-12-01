import { z } from "zod";

export const reviewInputSchema = z.strictObject({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(1).max(2000).optional(),
});

export const reviewDtoSchema = z.strictObject({
  id: z.uuid(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().min(1).max(2000).nullable(),
  createdAt: z.iso.datetime(),
});

export const adminReviewDtoSchema = reviewDtoSchema.extend({
  moderationStatus: z.enum(["published", "hidden"]),
});

export const reviewSummaryDtoSchema = z
  .strictObject({
    averageRating: z.number().min(1).max(5).nullable(),
    reviewCount: z.number().int().min(0),
  })
  .refine(
    ({ averageRating, reviewCount }) =>
      (reviewCount === 0) === (averageRating === null),
    { message: "Average rating must match the published review count." },
  );

export const reviewModerationInputSchema = z.strictObject({
  reason: z.string().trim().min(8).max(500),
});

export const reviewListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(25),
});

export const reportTargetTypes = [
  "service_listing",
  "review",
  "user",
  "support",
] as const;
export const reportStatuses = ["pending", "resolved", "dismissed"] as const;

export const reportInputSchema = z
  .strictObject({
    targetType: z.enum(reportTargetTypes),
    targetId: z.uuid().nullable().optional(),
    description: z.string().trim().min(10).max(2000),
  })
  .refine(
    ({ targetType, targetId }) =>
      targetType === "support" ? targetId == null : targetId !== undefined,
    {
      message: "Support requests have no target; other reports require one.",
      path: ["targetId"],
    },
  );

export const reportStatusInputSchema = z.strictObject({
  status: z.enum(["resolved", "dismissed"]),
});

export const reportDtoSchema = z.strictObject({
  id: z.uuid(),
  targetType: z.enum(reportTargetTypes),
  targetId: z.uuid().nullable(),
  description: z.string().min(10).max(2000),
  status: z.enum(reportStatuses),
  createdAt: z.iso.datetime(),
});

export type ReviewInput = z.infer<typeof reviewInputSchema>;
export type ReviewDto = z.infer<typeof reviewDtoSchema>;
export type AdminReviewDto = z.infer<typeof adminReviewDtoSchema>;
export type ReviewSummaryDto = z.infer<typeof reviewSummaryDtoSchema>;
export type ReviewModerationInput = z.infer<typeof reviewModerationInputSchema>;
export type ReviewListQuery = z.infer<typeof reviewListQuerySchema>;
export type ReportTargetType = (typeof reportTargetTypes)[number];
export type ReportStatus = (typeof reportStatuses)[number];
export type ReportInput = z.infer<typeof reportInputSchema>;
export type ReportStatusInput = z.infer<typeof reportStatusInputSchema>;
export type ReportDto = z.infer<typeof reportDtoSchema>;
