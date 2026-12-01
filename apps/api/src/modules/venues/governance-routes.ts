import {
  cventApplyInputSchema,
  venueClaimReviewInputSchema,
  venueGovernanceInputSchema,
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
import type { VenueGovernanceService } from "./governance-service.js";
import { z } from "zod";

interface Configuration {
  authService: AuthService;
  service: VenueGovernanceService;
  appOrigin: string;
  cookieName: string;
  secureCookies: boolean;
  rateLimitStoreFactory?: (scope: string) => Store;
}

const idParams = z.strictObject({ id: z.uuid() });
const emptyBody = z.strictObject({});

function sendError(
  response: Response,
  status: number,
  code: string,
  message: string,
) {
  return response.status(status).json({
    error: { code, message, requestId: response.locals.requestId as string },
  } satisfies ApiErrorResponse);
}

function limiter(configuration: Configuration, scope: string, limit: number) {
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

export function createAdminVenueGovernanceRouter(configuration: Configuration) {
  const router = Router();
  router.use(
    requireAuthentication(
      configuration.authService,
      configuration.cookieName,
      configuration.secureCookies,
    ),
    requireRole("admin"),
    (_request, response, next) => {
      response.setHeader("Cache-Control", "no-store");
      next();
    },
  );
  const csrf = createCsrfMiddleware(configuration.appOrigin);

  router.get("/venue-claims", async (_request, response, next) => {
    try {
      response.json({
        data: { claims: await configuration.service.listClaims() },
      });
    } catch (error) {
      next(error);
    }
  });
  router.post(
    "/venue-claims/:id/review",
    limiter(configuration, "admin-venue-claim-review", 20),
    csrf,
    async (request, response, next) => {
      const params = idParams.safeParse(request.params);
      const input = venueClaimReviewInputSchema.safeParse(request.body);
      if (!params.success || !input.success) {
        sendError(
          response,
          400,
          "INVALID_VENUE_CLAIM_REVIEW",
          "Check the claim review details.",
        );
        return;
      }
      try {
        const result = await configuration.service.reviewClaim(
          (response.locals.authUser as AuthUser).id,
          params.data.id,
          input.data,
        );
        if (result.type === "success") {
          response.json({ data: { claim: result.claim } });
        } else if (result.type === "missing") {
          sendError(
            response,
            404,
            "VENUE_CLAIM_NOT_FOUND",
            "Venue claim was not found.",
          );
        } else if (result.type === "ineligible") {
          sendError(
            response,
            403,
            "ADMIN_ACTION_REJECTED",
            "An eligible administrator and professional are required.",
          );
        } else if (result.type === "owner_exists") {
          sendError(
            response,
            409,
            "VENUE_ALREADY_CLAIMED",
            "Another approved supplier owns this venue.",
          );
        } else {
          sendError(
            response,
            409,
            "VENUE_CLAIM_CONFLICT",
            "The claim cannot make that transition.",
          );
        }
      } catch (error) {
        next(error);
      }
    },
  );
  router.get("/venues", async (_request, response, next) => {
    try {
      response.json({
        data: { venues: await configuration.service.listVenues() },
      });
    } catch (error) {
      next(error);
    }
  });
  router.patch(
    "/venues/:id/governance",
    limiter(configuration, "admin-venue-governance", 30),
    csrf,
    async (request, response, next) => {
      const params = idParams.safeParse(request.params);
      const input = venueGovernanceInputSchema.safeParse(request.body);
      if (!params.success || !input.success) {
        sendError(
          response,
          400,
          "INVALID_VENUE_GOVERNANCE",
          "Check the venue governance values.",
        );
        return;
      }
      try {
        const result = await configuration.service.updateGovernance(
          (response.locals.authUser as AuthUser).id,
          params.data.id,
          input.data,
        );
        if (result === "ineligible") {
          sendError(
            response,
            403,
            "ADMIN_ACTION_REJECTED",
            "Administrator access is required.",
          );
        } else if (!result) {
          sendError(response, 404, "VENUE_NOT_FOUND", "Venue was not found.");
        } else {
          response.json({ data: { venue: result } });
        }
      } catch (error) {
        next(error);
      }
    },
  );
  router.post(
    "/cvent-import/preview",
    limiter(configuration, "admin-cvent-preview", 10),
    csrf,
    async (request, response, next) => {
      if (!emptyBody.safeParse(request.body).success) {
        sendError(response, 400, "INVALID_REQUEST", "Expected an empty body.");
        return;
      }
      try {
        const preview = await configuration.service.previewCvent(
          (response.locals.authUser as AuthUser).id,
        );
        if (preview === "ineligible") {
          sendError(
            response,
            403,
            "ADMIN_ACTION_REJECTED",
            "Administrator access is required.",
          );
          return;
        }
        response.status(201).json({
          data: { preview },
        });
      } catch (error) {
        next(error);
      }
    },
  );
  router.post(
    "/cvent-import/apply",
    limiter(configuration, "admin-cvent-apply", 5),
    csrf,
    async (request, response, next) => {
      const input = cventApplyInputSchema.safeParse(request.body);
      if (!input.success) {
        sendError(
          response,
          400,
          "INVALID_CVENT_IMPORT",
          "Provide a valid preview ID.",
        );
        return;
      }
      try {
        const result = await configuration.service.applyCvent(
          (response.locals.authUser as AuthUser).id,
          input.data.id,
        );
        if (result === "missing") {
          sendError(
            response,
            404,
            "CVENT_PREVIEW_NOT_FOUND",
            "Cvent preview was not found.",
          );
        } else if (result === "conflict") {
          sendError(
            response,
            409,
            "CVENT_PREVIEW_CONFLICT",
            "This preview is no longer applicable.",
          );
        } else if (result === "ineligible") {
          sendError(
            response,
            403,
            "ADMIN_ACTION_REJECTED",
            "Administrator access is required.",
          );
        } else {
          response.json({ data: { importRun: result } });
        }
      } catch (error) {
        next(error);
      }
    },
  );
  return router;
}
