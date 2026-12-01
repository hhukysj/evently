import {
  adminReviewDtoSchema,
  reportDtoSchema,
  reviewDtoSchema,
  type AdminReviewDto,
  type ReportDto,
  type ReportInput,
  type ReviewDto,
} from "@evently/shared";

export class TrustApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "TrustApiError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function request(path: string, init?: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, {
      credentials: "same-origin",
      ...init,
    });
  } catch {
    throw new TrustApiError(
      "Unable to reach Evently. Check your connection and try again.",
      0,
    );
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new TrustApiError("The server returned an unreadable response.", 502);
  }
  if (!response.ok) {
    const error =
      isRecord(payload) && isRecord(payload.error) ? payload.error : undefined;
    throw new TrustApiError(
      error && typeof error.message === "string"
        ? error.message
        : "The request could not be completed. Please try again.",
      response.status,
    );
  }
  if (!isRecord(payload) || !("data" in payload)) {
    throw new TrustApiError("The server returned an unexpected response.", 502);
  }
  return payload.data;
}

async function csrfHeaders(): Promise<Record<string, string>> {
  const data = await request("/api/v1/auth/csrf");
  if (!isRecord(data) || typeof data.csrfToken !== "string") {
    throw new TrustApiError("Could not prepare a secure request.", 502);
  }
  return {
    "Content-Type": "application/json",
    "X-CSRF-Token": data.csrfToken,
  };
}

export async function submitReport(input: ReportInput): Promise<ReportDto> {
  const data = await request("/api/v1/reports", {
    method: "POST",
    headers: await csrfHeaders(),
    body: JSON.stringify(input),
  });
  const parsed = isRecord(data)
    ? reportDtoSchema.safeParse(data.report)
    : undefined;
  if (!parsed?.success)
    throw new TrustApiError("The server returned an invalid report.", 502);
  return parsed.data;
}

export async function fetchAdminTrustQueues(): Promise<{
  reviews: AdminReviewDto[];
  reports: ReportDto[];
}> {
  const [reviewData, reportData] = await Promise.all([
    request("/api/v1/admin/trust/reviews?page=1&pageSize=25"),
    request("/api/v1/admin/trust/reports?page=1&pageSize=25"),
  ]);
  if (
    !isRecord(reviewData) ||
    !Array.isArray(reviewData.reviews) ||
    !isRecord(reportData) ||
    !Array.isArray(reportData.reports)
  ) {
    throw new TrustApiError(
      "The server returned invalid moderation queues.",
      502,
    );
  }
  const reviews = reviewData.reviews.map((review) =>
    adminReviewDtoSchema.parse(review),
  );
  const reports = reportData.reports.map((report) =>
    reportDtoSchema.parse(report),
  );
  return { reviews, reports };
}

export async function moderateReview(
  reviewId: string,
  action: "hide" | "restore",
  reason: string,
): Promise<ReviewDto> {
  const data = await request(
    `/api/v1/admin/trust/reviews/${encodeURIComponent(reviewId)}/${action}`,
    {
      method: "POST",
      headers: await csrfHeaders(),
      body: JSON.stringify({ reason }),
    },
  );
  const parsed = isRecord(data)
    ? reviewDtoSchema.safeParse(data.review)
    : undefined;
  if (!parsed?.success)
    throw new TrustApiError("The server returned an invalid review.", 502);
  return parsed.data;
}

export async function closeReport(
  reportId: string,
  status: "resolved" | "dismissed",
): Promise<ReportDto> {
  const data = await request(
    `/api/v1/admin/trust/reports/${encodeURIComponent(reportId)}/${status}`,
    {
      method: "POST",
      headers: await csrfHeaders(),
      body: "{}",
    },
  );
  const parsed = isRecord(data)
    ? reportDtoSchema.safeParse(data.report)
    : undefined;
  if (!parsed?.success)
    throw new TrustApiError("The server returned an invalid report.", 502);
  return parsed.data;
}
