import { describe, expect, it } from "vitest";
import {
  reportInputSchema,
  reportStatusInputSchema,
  reviewInputSchema,
  reviewSummaryDtoSchema,
} from "./trust.js";

describe("review and report contracts", () => {
  it("bounds review ratings and comments", () => {
    expect(reviewInputSchema.safeParse({ rating: 5 }).success).toBe(true);
    expect(
      reviewInputSchema.safeParse({ rating: 1, comment: "Good work." }).success,
    ).toBe(true);
    expect(reviewInputSchema.safeParse({ rating: 6 }).success).toBe(false);
    expect(reviewInputSchema.safeParse({ rating: 2.5 }).success).toBe(false);
    expect(
      reviewInputSchema.safeParse({ rating: 3, comment: "   " }).success,
    ).toBe(false);
  });

  it("requires consistent report targets and bounded descriptions", () => {
    expect(
      reportInputSchema.safeParse({
        targetType: "service_listing",
        targetId: "00000000-0000-4000-8000-000000000001",
        description: "This listing contains misleading information.",
      }).success,
    ).toBe(true);
    expect(
      reportInputSchema.safeParse({
        targetType: "support",
        description: "I need help with my account.",
      }).success,
    ).toBe(true);
    expect(
      reportInputSchema.safeParse({
        targetType: "review",
        description: "This review is abusive.",
      }).success,
    ).toBe(false);
    expect(
      reportInputSchema.safeParse({
        targetType: "support",
        targetId: "00000000-0000-4000-8000-000000000001",
        description: "I need help with my account.",
      }).success,
    ).toBe(false);
  });

  it("prevents zero-count ratings and permits only terminal report actions", () => {
    expect(
      reviewSummaryDtoSchema.safeParse({ averageRating: null, reviewCount: 0 })
        .success,
    ).toBe(true);
    expect(
      reviewSummaryDtoSchema.safeParse({ averageRating: 5, reviewCount: 0 })
        .success,
    ).toBe(false);
    expect(
      reportStatusInputSchema.safeParse({ status: "resolved" }).success,
    ).toBe(true);
    expect(
      reportStatusInputSchema.safeParse({ status: "pending" }).success,
    ).toBe(false);
  });
});
