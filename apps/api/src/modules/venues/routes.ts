import {
  venueCompareQuerySchema,
  venueHallSearchQuerySchema,
  venueIdParamsSchema,
  venueSearchQuerySchema,
} from "@evently/shared";
import { Router, type Request, type Response } from "express";
import { rateLimit, type Store } from "express-rate-limit";
import type { ApiErrorResponse } from "@evently/shared";
import type { VenueService } from "./service.js";

interface PublicVenueRouteConfiguration {
  service: VenueService;
  rateLimitStoreFactory?: (scope: string) => Store;
}

function sendError(
  response: Response,
  status: number,
  code: string,
  message: string,
): Response<ApiErrorResponse> {
  return response.status(status).json({
    error: {
      code,
      message,
      requestId: response.locals.requestId as string,
    },
  });
}

function publicReadRateLimit(
  configuration: PublicVenueRouteConfiguration,
  scope: string,
) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 120,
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

function cachePublicVenueResponse(
  _request: Request,
  response: Response,
  next: () => void,
) {
  response.setHeader("Cache-Control", "public, max-age=60");
  next();
}

export function createPublicVenueRouter(
  configuration: PublicVenueRouteConfiguration,
) {
  const router = Router();
  router.use(cachePublicVenueResponse);

  router.get(
    "/",
    publicReadRateLimit(configuration, "venue-public-search"),
    async (request, response, next) => {
      const parsed = venueSearchQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        sendError(
          response,
          400,
          "INVALID_REQUEST",
          "Invalid venue search filters",
        );
        return;
      }
      try {
        response.json({ data: await configuration.service.list(parsed.data) });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    "/cities",
    publicReadRateLimit(configuration, "venue-public-cities"),
    async (_request, response, next) => {
      try {
        response.json({ data: await configuration.service.cities() });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    "/compare",
    publicReadRateLimit(configuration, "venue-public-compare"),
    async (request, response, next) => {
      const parsed = venueCompareQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        sendError(
          response,
          400,
          "INVALID_REQUEST",
          "Choose two or three distinct venues to compare",
        );
        return;
      }
      try {
        const result = await configuration.service.compare(parsed.data);
        if (!result) {
          sendError(
            response,
            404,
            "VENUES_NOT_FOUND",
            "One or more venues were not found",
          );
          return;
        }
        response.json({ data: result });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    "/:id",
    publicReadRateLimit(configuration, "venue-public-detail"),
    async (request, response, next) => {
      const parsed = venueIdParamsSchema.safeParse(request.params);
      if (!parsed.success) {
        sendError(response, 400, "INVALID_REQUEST", "Invalid venue ID");
        return;
      }
      try {
        const venue = await configuration.service.find(parsed.data.id);
        if (!venue) {
          sendError(response, 404, "VENUE_NOT_FOUND", "Venue was not found");
          return;
        }
        response.json({ data: { venue } });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}

export function createPublicHallRouter(
  configuration: PublicVenueRouteConfiguration,
) {
  const router = Router();
  router.use(cachePublicVenueResponse);
  router.get(
    "/",
    publicReadRateLimit(configuration, "venue-public-halls"),
    async (request, response, next) => {
      const parsed = venueHallSearchQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        sendError(
          response,
          400,
          "INVALID_REQUEST",
          "Invalid hall search filters",
        );
        return;
      }
      try {
        response.json({ data: await configuration.service.halls(parsed.data) });
      } catch (error) {
        next(error);
      }
    },
  );
  return router;
}
