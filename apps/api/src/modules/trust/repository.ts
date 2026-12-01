import { and, count, desc, eq, exists, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type {
  ReportDto,
  ReportInput,
  AdminReviewDto,
  ReviewDto,
  ReviewInput,
  ReviewListQuery,
  ReviewModerationInput,
  ReportStatus,
} from "@evently/shared";
import { reportDtoSchema, reviewDtoSchema } from "@evently/shared";
import * as schema from "../../db/schema.js";
import {
  adminAuditLogs,
  bookingRequests,
  professionalProfiles,
  providerApplications,
  reports,
  reviews,
  serviceListings,
  users,
} from "../../db/schema.js";

type Database = NodePgDatabase<typeof schema>;

export type TrustMutationResult =
  | { type: "success"; review?: ReviewDto; report?: ReportDto }
  | { type: "missing" | "conflict" | "duplicate" | "actor_ineligible" };

export class PostgresTrustRepository {
  constructor(private readonly database: Database) {}

  async createReview(
    customerUserId: string,
    requestId: string,
    input: ReviewInput,
  ): Promise<TrustMutationResult> {
    return this.database
      .transaction(async (transaction): Promise<TrustMutationResult> => {
        const [request] = await transaction
          .select()
          .from(bookingRequests)
          .where(eq(bookingRequests.id, requestId))
          .for("update");
        if (!request || request.customerUserId !== customerUserId) {
          return { type: "missing" };
        }
        if (request.status !== "completed") return { type: "conflict" };

        const [customer] = await transaction
          .select({ id: users.id, status: users.status, role: users.role })
          .from(users)
          .where(eq(users.id, customerUserId))
          .for("update");
        if (
          !customer ||
          customer.status !== "active" ||
          customer.role !== "customer"
        ) {
          return { type: "actor_ineligible" };
        }

        const [profile] = await transaction
          .select({
            id: professionalProfiles.id,
            isSample: professionalProfiles.isSample,
          })
          .from(professionalProfiles)
          .where(eq(professionalProfiles.userId, request.professionalUserId))
          .limit(1);
        const [listing] = await transaction
          .select({
            id: serviceListings.id,
            isSample: serviceListings.isSample,
          })
          .from(serviceListings)
          .where(
            and(
              eq(serviceListings.id, request.submittedServiceListingIdSnapshot),
              eq(serviceListings.professionalProfileId, profile?.id ?? ""),
            ),
          )
          .limit(1);
        if (!profile || profile.isSample || !listing || listing.isSample) {
          return { type: "conflict" };
        }

        const [existing] = await transaction
          .select({ id: reviews.id })
          .from(reviews)
          .where(eq(reviews.bookingRequestId, request.id))
          .limit(1);
        if (existing) return { type: "duplicate" };

        const [created] = await transaction
          .insert(reviews)
          .values({
            bookingRequestId: request.id,
            customerUserId,
            professionalProfileId: profile.id,
            serviceListingId: listing.id,
            rating: input.rating,
            comment: input.comment ?? null,
          })
          .returning();
        if (!created) throw new Error("Review insert returned no record");
        return { type: "success", review: toReviewDto(created) };
      })
      .catch((error: unknown): TrustMutationResult => {
        if (isReviewUniqueViolation(error)) return { type: "duplicate" };
        throw error;
      });
  }

  async listPublicReviews(
    listingId: string,
    query: ReviewListQuery,
  ): Promise<{ reviews: ReviewDto[]; total: number } | undefined> {
    const [listing] = await this.database
      .select({
        id: serviceListings.id,
        isSample: serviceListings.isSample,
        profileIsSample: professionalProfiles.isSample,
      })
      .from(serviceListings)
      .innerJoin(
        professionalProfiles,
        eq(professionalProfiles.id, serviceListings.professionalProfileId),
      )
      .innerJoin(users, eq(users.id, professionalProfiles.userId))
      .where(
        and(
          eq(serviceListings.id, listingId),
          eq(serviceListings.publicationStatus, "published"),
          eq(serviceListings.moderationStatus, "visible"),
          eq(users.status, "active"),
          eq(users.role, "professional"),
          exists(
            this.database
              .select({ one: sql`1` })
              .from(providerApplications)
              .where(
                and(
                  eq(providerApplications.userId, users.id),
                  eq(providerApplications.status, "approved"),
                ),
              ),
          ),
        ),
      )
      .limit(1);
    if (!listing) return undefined;
    if (listing.isSample || listing.profileIsSample) {
      return { reviews: [], total: 0 };
    }

    const filter = and(
      eq(reviews.serviceListingId, listingId),
      eq(reviews.moderationStatus, "published"),
    );
    const [countRow, rows] = await Promise.all([
      this.database.select({ total: count() }).from(reviews).where(filter),
      this.database
        .select()
        .from(reviews)
        .where(filter)
        .orderBy(desc(reviews.createdAt), desc(reviews.id))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
    ]);
    return {
      reviews: rows.map(toReviewDto),
      total: countRow[0]?.total ?? 0,
    };
  }

  async listAdminReviews(
    page: number,
    pageSize: number,
  ): Promise<{ reviews: AdminReviewDto[]; total: number }> {
    const [countRow, rows] = await Promise.all([
      this.database.select({ total: count() }).from(reviews),
      this.database
        .select()
        .from(reviews)
        .orderBy(desc(reviews.createdAt), desc(reviews.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
    ]);
    return {
      reviews: rows.map((row) => ({
        ...toReviewDto(row),
        moderationStatus: row.moderationStatus,
      })),
      total: countRow[0]?.total ?? 0,
    };
  }

  async moderateReview(
    actorUserId: string,
    reviewId: string,
    action: "hide" | "restore",
    input: ReviewModerationInput,
  ): Promise<TrustMutationResult> {
    return this.database.transaction(async (transaction) => {
      const [review] = await transaction
        .select()
        .from(reviews)
        .where(eq(reviews.id, reviewId))
        .for("update");
      if (!review) return { type: "missing" };
      const [admin] = await transaction
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.id, actorUserId),
            eq(users.role, "admin"),
            eq(users.status, "active"),
          ),
        )
        .for("update");
      if (!admin) return { type: "actor_ineligible" };

      const targetStatus = action === "hide" ? "hidden" : "published";
      if (review.moderationStatus === targetStatus) return { type: "conflict" };
      const now = new Date();
      const [updated] = await transaction
        .update(reviews)
        .set({ moderationStatus: targetStatus, updatedAt: now })
        .where(eq(reviews.id, review.id))
        .returning();
      if (!updated) return { type: "conflict" };
      await transaction.insert(adminAuditLogs).values({
        actorUserId,
        reviewId: review.id,
        reviewModerationReason: input.reason,
        action: action === "hide" ? "hide_review" : "restore_review",
        createdAt: now,
      });
      return { type: "success", review: toReviewDto(updated) };
    });
  }

  async createReport(
    reporterUserId: string,
    input: ReportInput,
  ): Promise<ReportDto | undefined> {
    return this.database.transaction(async (transaction) => {
      const [reporter] = await transaction
        .select({ id: users.id, status: users.status })
        .from(users)
        .where(eq(users.id, reporterUserId))
        .for("update");
      if (!reporter || reporter.status !== "active") return undefined;
      if (input.targetType === "service_listing") {
        const [target] = await transaction
          .select({ id: serviceListings.id })
          .from(serviceListings)
          .where(eq(serviceListings.id, input.targetId!))
          .limit(1);
        if (!target) return undefined;
      } else if (input.targetType === "review") {
        const [target] = await transaction
          .select({ id: reviews.id })
          .from(reviews)
          .where(eq(reviews.id, input.targetId!))
          .limit(1);
        if (!target) return undefined;
      } else if (input.targetType === "user") {
        const [target] = await transaction
          .select({ id: users.id })
          .from(users)
          .where(eq(users.id, input.targetId!))
          .limit(1);
        if (!target) return undefined;
      }
      const [created] = await transaction
        .insert(reports)
        .values({
          reporterUserId,
          targetType: input.targetType,
          targetId: input.targetId ?? null,
          description: input.description,
        })
        .returning();
      return created ? toReportDto(created) : undefined;
    });
  }

  async listReports(
    page: number,
    pageSize: number,
  ): Promise<{ reports: ReportDto[]; total: number }> {
    const [countRow, rows] = await Promise.all([
      this.database.select({ total: count() }).from(reports),
      this.database
        .select()
        .from(reports)
        .orderBy(desc(reports.createdAt), desc(reports.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
    ]);
    return { reports: rows.map(toReportDto), total: countRow[0]?.total ?? 0 };
  }

  async setReportStatus(
    actorUserId: string,
    reportId: string,
    status: Extract<ReportStatus, "resolved" | "dismissed">,
  ): Promise<TrustMutationResult> {
    return this.database.transaction(async (transaction) => {
      const [report] = await transaction
        .select()
        .from(reports)
        .where(eq(reports.id, reportId))
        .for("update");
      if (!report) return { type: "missing" };
      const [admin] = await transaction
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.id, actorUserId),
            eq(users.role, "admin"),
            eq(users.status, "active"),
          ),
        )
        .for("update");
      if (!admin) return { type: "actor_ineligible" };
      if (report.status === status) {
        return { type: "success", report: toReportDto(report) };
      }
      if (report.status === "resolved" || report.status === "dismissed") {
        return { type: "conflict" };
      }
      const now = new Date();
      const [updated] = await transaction
        .update(reports)
        .set({
          status,
          reviewerUserId: actorUserId,
          reviewedAt: now,
          updatedAt: now,
        })
        .where(eq(reports.id, report.id))
        .returning();
      if (!updated) return { type: "conflict" };
      await transaction.insert(adminAuditLogs).values({
        actorUserId,
        reportId: report.id,
        action: status === "resolved" ? "resolve_report" : "dismiss_report",
        createdAt: now,
      });
      return { type: "success", report: toReportDto(updated) };
    });
  }
}

function toReviewDto(row: typeof reviews.$inferSelect): ReviewDto {
  return reviewDtoSchema.parse({
    id: row.id,
    rating: row.rating,
    comment: row.comment,
    createdAt: row.createdAt.toISOString(),
  });
}

function toReportDto(row: typeof reports.$inferSelect): ReportDto {
  return reportDtoSchema.parse({
    id: row.id,
    targetType: row.targetType,
    targetId: row.targetId,
    description: row.description,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  });
}

function isReviewUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4; depth += 1) {
    if (
      typeof current === "object" &&
      current !== null &&
      "code" in current &&
      current.code === "23505" &&
      "constraint" in current &&
      current.constraint === "reviews_booking_request_unique"
    ) {
      return true;
    }
    current =
      typeof current === "object" && current !== null && "cause" in current
        ? current.cause
        : undefined;
  }
  return false;
}
