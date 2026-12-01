import type {
  ReportInput,
  ReportStatus,
  ReviewInput,
  ReviewListQuery,
  ReviewModerationInput,
} from "@evently/shared";
import type { PostgresTrustRepository } from "./repository.js";

export class TrustService {
  constructor(private readonly trust: PostgresTrustRepository) {}

  createReview(customerId: string, requestId: string, input: ReviewInput) {
    return this.trust.createReview(customerId, requestId, input);
  }

  listPublicReviews(listingId: string, query: ReviewListQuery) {
    return this.trust.listPublicReviews(listingId, query);
  }

  listAdminReviews(page: number, pageSize: number) {
    return this.trust.listAdminReviews(page, pageSize);
  }

  moderateReview(
    adminId: string,
    reviewId: string,
    action: "hide" | "restore",
    input: ReviewModerationInput,
  ) {
    return this.trust.moderateReview(adminId, reviewId, action, input);
  }

  createReport(reporterId: string, input: ReportInput) {
    return this.trust.createReport(reporterId, input);
  }

  listReports(page: number, pageSize: number) {
    return this.trust.listReports(page, pageSize);
  }

  setReportStatus(
    adminId: string,
    reportId: string,
    status: Extract<ReportStatus, "resolved" | "dismissed">,
  ) {
    return this.trust.setReportStatus(adminId, reportId, status);
  }
}
