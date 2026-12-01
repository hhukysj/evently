import {
  reportInputSchema,
  reviewInputSchema,
  reviewListQuerySchema,
  reviewModerationInputSchema,
} from "@evently/shared";
import { Router, type Request, type Response } from "express";
import { rateLimit, type Store } from "express-rate-limit";
import type { ApiErrorResponse } from "@evently/shared";
import {
  requireAuthentication,
  requireRole,
} from "../../middleware/authorization.js";
import { createCsrfMiddleware } from "../../middleware/csrf.js";
import type { AuthService } from "../auth/service.js";
import type { AuthUser } from "../auth/repository.js";
import type { TrustService } from "./service.js";
import { z } from "zod";

interface TrustRouteConfiguration {
  authService: AuthService;
  trustService: TrustService;
  appOrigin: string;
  cookieName: string;
  secureCookies: boolean;
  rateLimitStoreFactory?: (scope: string) => Store;
}

const idSchema = z.strictObject({ id: z.uuid() });
const emptyActionSchema = z.strictObject({});

function sendError(
  response: Response,
  status: number,
  code: string,
  message: string,
): Response<ApiErrorResponse> {
  return response.status(status).json({
    error: { code, message, requestId: response.locals.requestId as string },
  });
}

function limiter(
  configuration: TrustRouteConfiguration,
  scope: string,
  limit: number,
) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    passOnStoreError: false,
    standardHeaders: true,
    legacyHeaders: false,
    ...(configuration.rateLimitStoreFactory
      ? { store: configuration.rateLimitStoreFactory(scope) }
      : {}),
    handler: (_request: Request, response: Response) => {
      sendError(
        response,
        429,
        "REQUEST_RATE_LIMITED",
        "Too many attempts. Please try again later.",
      );
    },
  });
}

function authenticate(configuration: TrustRouteConfiguration) {
  return requireAuthentication(
    configuration.authService,
    configuration.cookieName,
    configuration.secureCookies,
  );
}

export function createPublicReviewRouter(
  configuration: TrustRouteConfiguration,
) {
  const router = Router();
  router.get(
    "/:id/reviews",
    limiter(configuration, "public-review-list", 120),
    async (request, response, next) => {
      const params = idSchema.safeParse(request.params);
      const query = reviewListQuerySchema.safeParse(request.query);
      if (!params.success || !query.success) {
        sendError(response, 400, "INVALID_REQUEST", "Invalid review request");
        return;
      }
      try {
        const result = await configuration.trustService.listPublicReviews(
          params.data.id,
          query.data,
        );
        if (!result) {
          sendError(
            response,
            404,
            "SERVICE_LISTING_NOT_FOUND",
            "Service listing was not found",
          );
          return;
        }
        response.json({
          data: {
            reviews: result.reviews,
            pagination: {
              page: query.data.page,
              pageSize: query.data.pageSize,
              total: result.total,
            },
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );
  return router;
}

export function createCustomerReviewRouter(
  configuration: TrustRouteConfiguration,
) {
  const router = Router();
  router.use(authenticate(configuration), requireRole("customer"));
  const csrf = createCsrfMiddleware(configuration.appOrigin);
  router.post(
    "/:id/review",
    limiter(configuration, "booking-review-create", 10),
    csrf,
    async (request, response, next) => {
      const params = idSchema.safeParse(request.params);
      const input = reviewInputSchema.safeParse(request.body);
      if (!params.success || !input.success) {
        sendError(
          response,
          400,
          "INVALID_REVIEW",
          "Provide a rating from 1 to 5 and a valid comment",
        );
        return;
      }
      try {
        const result = await configuration.trustService.createReview(
          (response.locals.authUser as AuthUser).id,
          params.data.id,
          input.data,
        );
        if (result.type === "success") {
          response.status(201).json({ data: { review: result.review } });
        } else if (result.type === "missing") {
          sendError(
            response,
            404,
            "BOOKING_REQUEST_NOT_FOUND",
            "Booking request was not found",
          );
        } else if (result.type === "duplicate") {
          sendError(
            response,
            409,
            "REVIEW_ALREADY_EXISTS",
            "A review has already been submitted for this booking",
          );
        } else if (result.type === "actor_ineligible") {
          sendError(
            response,
            403,
            "CUSTOMER_NOT_ELIGIBLE",
            "An active customer account is required",
          );
        } else {
          sendError(
            response,
            409,
            "REVIEW_NOT_ELIGIBLE",
            "Only a completed booking with an available service can be reviewed",
          );
        }
      } catch (error) {
        next(error);
      }
    },
  );
  return router;
}

export function createReportRouter(configuration: TrustRouteConfiguration) {
  const router = Router();
  router.use(authenticate(configuration));
  const csrf = createCsrfMiddleware(configuration.appOrigin);
  router.post(
    "/",
    limiter(configuration, "report-submit", 5),
    csrf,
    async (request, response, next) => {
      const input = reportInputSchema.safeParse(request.body);
      if (!input.success) {
        sendError(
          response,
          400,
          "INVALID_REPORT",
          "Provide a valid report description and target",
        );
        return;
      }
      try {
        const report = await configuration.trustService.createReport(
          (response.locals.authUser as AuthUser).id,
          input.data,
        );
        if (!report) {
          sendError(
            response,
            404,
            "REPORT_TARGET_NOT_FOUND",
            "The selected item was not found",
          );
          return;
        }
        response.status(201).json({ data: { report } });
      } catch (error) {
        next(error);
      }
    },
  );
  return router;
}

export function createAdminTrustRouter(configuration: TrustRouteConfiguration) {
  const router = Router();
  router.use(
    authenticate(configuration),
    requireRole("admin"),
    (_request, response, next) => {
      response.setHeader("Cache-Control", "no-store");
      next();
    },
  );
  const csrf = createCsrfMiddleware(configuration.appOrigin);
  router.get("/reviews", async (request, response, next) => {
    const query = reviewListQuerySchema.safeParse(request.query);
    if (!query.success) {
      sendError(
        response,
        400,
        "INVALID_REQUEST",
        "Invalid review queue filters",
      );
      return;
    }
    try {
      const page = await configuration.trustService.listAdminReviews(
        query.data.page,
        query.data.pageSize,
      );
      response.json({
        data: {
          reviews: page.reviews,
          pagination: { ...query.data, total: page.total },
        },
      });
    } catch (error) {
      next(error);
    }
  });
  for (const action of ["hide", "restore"] as const) {
    router.post(
      `/reviews/:id/${action}`,
      limiter(configuration, "review-moderation", 30),
      csrf,
      async (request, response, next) => {
        const params = idSchema.safeParse(request.params);
        const input = reviewModerationInputSchema.safeParse(request.body);
        if (!params.success || !input.success) {
          sendError(
            response,
            400,
            "INVALID_MODERATION_REASON",
            "Provide a moderation reason of at least eight characters",
          );
          return;
        }
        try {
          const result = await configuration.trustService.moderateReview(
            (response.locals.authUser as AuthUser).id,
            params.data.id,
            action,
            input.data,
          );
          if (result.type === "success") {
            response.json({ data: { review: result.review } });
          } else if (result.type === "missing") {
            sendError(
              response,
              404,
              "REVIEW_NOT_FOUND",
              "Review was not found",
            );
          } else if (result.type === "actor_ineligible") {
            sendError(
              response,
              403,
              "ADMIN_ACTION_REJECTED",
              "Administrator access is required",
            );
          } else {
            sendError(
              response,
              409,
              "REVIEW_MODERATION_CONFLICT",
              "The review is already in that state",
            );
          }
        } catch (error) {
          next(error);
        }
      },
    );
  }
  router.get("/reports", async (request, response, next) => {
    const query = reviewListQuerySchema.safeParse(request.query);
    if (!query.success) {
      sendError(
        response,
        400,
        "INVALID_REQUEST",
        "Invalid report queue filters",
      );
      return;
    }
    try {
      const page = await configuration.trustService.listReports(
        query.data.page,
        query.data.pageSize,
      );
      response.json({
        data: {
          reports: page.reports,
          pagination: { ...query.data, total: page.total },
        },
      });
    } catch (error) {
      next(error);
    }
  });
  for (const status of ["resolved", "dismissed"] as const) {
    router.post(
      `/reports/:id/${status}`,
      limiter(configuration, "report-moderation", 30),
      csrf,
      async (request, response, next) => {
        const params = idSchema.safeParse(request.params);
        if (
          !params.success ||
          !emptyActionSchema.safeParse(request.body).success
        ) {
          sendError(response, 400, "INVALID_REQUEST", "Expected an empty body");
          return;
        }
        try {
          const result = await configuration.trustService.setReportStatus(
            (response.locals.authUser as AuthUser).id,
            params.data.id,
            status,
          );
          if (result.type === "success") {
            response.json({ data: { report: result.report } });
          } else if (result.type === "missing") {
            sendError(
              response,
              404,
              "REPORT_NOT_FOUND",
              "Report was not found",
            );
          } else if (result.type === "actor_ineligible") {
            sendError(
              response,
              403,
              "ADMIN_ACTION_REJECTED",
              "Administrator access is required",
            );
          } else {
            sendError(
              response,
              409,
              "REPORT_STATUS_CONFLICT",
              "This report has already been closed",
            );
          }
        } catch (error) {
          next(error);
        }
      },
    );
  }
  return router;
}
