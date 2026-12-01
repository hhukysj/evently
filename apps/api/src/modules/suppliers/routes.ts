import { z } from "zod";
import {
  supplierGallerySchema,
  supplierPromotionsSchema,
  supplierQuoteInputSchema,
  venueClaimInputSchema,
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
import type { SupplierService } from "./service.js";

interface SupplierRouteConfiguration {
  authService: AuthService;
  supplierService: SupplierService;
  appOrigin: string;
  cookieName: string;
  secureCookies: boolean;
  rateLimitStoreFactory?: (scope: string) => Store;
}

function sendError(
  response: Response,
  status: number,
  code: string,
  message: string,
) {
  return response.status(status).json({
    error: {
      code,
      message,
      requestId: response.locals.requestId as string,
    },
  } satisfies ApiErrorResponse);
}

function limit(
  configuration: SupplierRouteConfiguration,
  scope: string,
  maximum: number,
) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: maximum,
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

const idParamsSchema = z.strictObject({ venueId: z.uuid() });
const quoteParamsSchema = z.strictObject({
  briefId: z.uuid(),
  venueId: z.uuid(),
});
const slugParamsSchema = z.strictObject({
  slug: z.string().trim().min(1).max(120),
});
const listQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
const profilePatchSchema = z
  .strictObject({
    supplierGallery: supplierGallerySchema.optional(),
    supplierPromotions: supplierPromotionsSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0);
export function createVenueClaimRouter(
  configuration: SupplierRouteConfiguration,
) {
  const router = Router();
  router.use(
    requireAuthentication(
      configuration.authService,
      configuration.cookieName,
      configuration.secureCookies,
    ),
    requireRole("professional"),
  );
  router.post(
    "/:venueId/claim",
    limit(configuration, "venue-claim", 10),
    createCsrfMiddleware(configuration.appOrigin),
    async (request, response, next) => {
      const params = idParamsSchema.safeParse(request.params);
      const input = venueClaimInputSchema.safeParse(request.body);
      if (!params.success || !input.success) {
        sendError(
          response,
          400,
          "INVALID_VENUE_CLAIM",
          "Check the venue claim details",
        );
        return;
      }
      try {
        const result = await configuration.supplierService.claimVenue(
          (response.locals.authUser as AuthUser).id,
          params.data.venueId,
          input.data,
        );
        if (result.type === "success") {
          response.status(201).json({ data: { claim: result.claim } });
        } else if (result.type === "missing") {
          sendError(response, 404, "VENUE_NOT_FOUND", "Venue was not found");
        } else if (result.type === "ineligible") {
          sendError(
            response,
            403,
            "PROFESSIONAL_NOT_ELIGIBLE",
            "An active approved professional account is required",
          );
        } else {
          sendError(
            response,
            409,
            "VENUE_ALREADY_CLAIMED",
            "This venue already has a claim for this professional or an approved manager",
          );
        }
      } catch (error) {
        next(error);
      }
    },
  );
  return router;
}

export function createSupplierPortalRouter(
  configuration: SupplierRouteConfiguration,
) {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });
  router.use(
    requireAuthentication(
      configuration.authService,
      configuration.cookieName,
      configuration.secureCookies,
    ),
    requireRole("professional"),
  );
  const csrf = createCsrfMiddleware(configuration.appOrigin);

  router.get("/me/venues", async (_request, response, next) => {
    try {
      response.json({
        data: {
          venues: await configuration.supplierService.listOwnClaims(
            (response.locals.authUser as AuthUser).id,
          ),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  router.get(
    "/me/event-briefs",
    limit(configuration, "supplier-brief-list", 60),
    async (request, response, next) => {
      const query = listQuerySchema.safeParse(request.query);
      if (!query.success) {
        sendError(response, 400, "INVALID_REQUEST", "Invalid brief pagination");
        return;
      }
      try {
        response.json({
          data: await configuration.supplierService.listBriefs(
            (response.locals.authUser as AuthUser).id,
            query.data,
          ),
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    "/me/event-briefs/:briefId/venues/:venueId/respond",
    limit(configuration, "supplier-brief-respond", 20),
    csrf,
    async (request, response, next) => {
      const params = quoteParamsSchema.safeParse(request.params);
      const input = supplierQuoteInputSchema.safeParse(request.body);
      if (!params.success || !input.success) {
        sendError(
          response,
          400,
          "INVALID_QUOTE",
          "Check the quotation response",
        );
        return;
      }
      try {
        const result = await configuration.supplierService.respondToBrief(
          (response.locals.authUser as AuthUser).id,
          params.data.briefId,
          params.data.venueId,
          input.data,
        );
        if (result === "success")
          response.json({ data: { status: input.data.status } });
        else if (result === "ineligible")
          sendError(
            response,
            403,
            "PROFESSIONAL_NOT_ELIGIBLE",
            "An active approved professional account is required",
          );
        else if (result === "missing")
          sendError(
            response,
            404,
            "BRIEF_NOT_FOUND",
            "Event brief was not found",
          );
        else
          sendError(
            response,
            409,
            "BRIEF_RESPONSE_CONFLICT",
            "This event brief can no longer be answered",
          );
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    "/me/profile",
    limit(configuration, "supplier-profile-update", 30),
    csrf,
    async (request, response, next) => {
      const input = profilePatchSchema.safeParse(request.body);
      if (!input.success) {
        sendError(
          response,
          400,
          "INVALID_SUPPLIER_PROFILE",
          "Check gallery and promotion details",
        );
        return;
      }
      try {
        const updated = await configuration.supplierService.updateProfile(
          (response.locals.authUser as AuthUser).id,
          input.data.supplierGallery,
          input.data.supplierPromotions,
        );
        if (!updated)
          sendError(
            response,
            404,
            "PROFESSIONAL_PROFILE_NOT_FOUND",
            "Professional profile was not found",
          );
        else response.json({ data: { updated: true } });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    "/me/preview",
    limit(configuration, "supplier-preview", 60),
    async (_request, response, next) => {
      try {
        const preview = await configuration.supplierService.ownPreview(
          (response.locals.authUser as AuthUser).id,
        );
        if (!preview)
          sendError(
            response,
            404,
            "PROFESSIONAL_PROFILE_NOT_FOUND",
            "Professional profile was not found",
          );
        else response.json({ data: { preview } });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}

export function createPublicSupplierRouter(
  configuration: SupplierRouteConfiguration,
) {
  const router = Router();
  router.get(
    "/",
    limit(configuration, "supplier-public-list", 120),
    async (request, response, next) => {
      const query = listQuerySchema.safeParse(request.query);
      if (!query.success) {
        sendError(
          response,
          400,
          "INVALID_REQUEST",
          "Invalid supplier pagination",
        );
        return;
      }
      try {
        response.json({
          data: await configuration.supplierService.listPublicProfiles(
            query.data.page,
            query.data.pageSize,
          ),
        });
      } catch (error) {
        next(error);
      }
    },
  );
  router.get(
    "/:slug",
    limit(configuration, "supplier-public-detail", 120),
    async (request, response, next) => {
      const params = slugParamsSchema.safeParse(request.params);
      if (!params.success) {
        sendError(response, 400, "INVALID_REQUEST", "Invalid supplier profile");
        return;
      }
      try {
        const profile = await configuration.supplierService.findPublicProfile(
          params.data.slug,
        );
        if (!profile)
          sendError(
            response,
            404,
            "SUPPLIER_NOT_FOUND",
            "Supplier was not found",
          );
        else response.json({ data: { profile } });
      } catch (error) {
        next(error);
      }
    },
  );
  return router;
}
