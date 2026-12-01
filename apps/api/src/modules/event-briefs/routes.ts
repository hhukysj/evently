import {
  eventBriefCreateInputSchema,
  eventBriefListQuerySchema,
  eventBriefUpdateInputSchema,
} from "@evently/shared";
import { Router, type Request, type Response } from "express";
import { rateLimit, type Store } from "express-rate-limit";
import type { ApiErrorResponse } from "@evently/shared";
import {
  requireAuthentication,
  requireRole,
} from "../../middleware/authorization.js";
import { createCsrfMiddleware } from "../../middleware/csrf.js";
import type { AuthUser } from "../auth/repository.js";
import type { AuthService } from "../auth/service.js";
import type { EventBriefService } from "./service.js";
import { z } from "zod";

interface EventBriefRouteConfiguration {
  authService: AuthService;
  eventBriefService: EventBriefService;
  appOrigin: string;
  cookieName: string;
  secureCookies: boolean;
  rateLimitStoreFactory?: (scope: string) => Store;
}

const briefParamsSchema = z.strictObject({ briefId: z.uuid() });
const emptyBodySchema = z.strictObject({});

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
  configuration: EventBriefRouteConfiguration,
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

function readBriefId(request: Request, response: Response): string | undefined {
  const parsed = briefParamsSchema.safeParse(request.params);
  if (!parsed.success) {
    sendError(response, 400, "INVALID_REQUEST", "Invalid event brief ID");
    return undefined;
  }
  return parsed.data.briefId;
}

export function createEventBriefRouter(
  configuration: EventBriefRouteConfiguration,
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
    requireRole("customer"),
  );
  const csrf = createCsrfMiddleware(configuration.appOrigin);

  router.get(
    "/",
    limiter(configuration, "event-brief-list", 120),
    async (request, response, next) => {
      const query = eventBriefListQuerySchema.safeParse(request.query);
      if (!query.success) {
        sendError(
          response,
          400,
          "INVALID_REQUEST",
          "Invalid event brief filters",
        );
        return;
      }
      try {
        const result = await configuration.eventBriefService.list(
          (response.locals.authUser as AuthUser).id,
          query.data,
        );
        response.json({
          data: {
            eventBriefs: result.eventBriefs,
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

  router.post(
    "/",
    limiter(configuration, "event-brief-create", 10),
    csrf,
    async (request, response, next) => {
      const user = response.locals.authUser as AuthUser;
      if (!user.emailVerifiedAt) {
        sendError(
          response,
          403,
          "EMAIL_VERIFICATION_REQUIRED",
          "Verify your email before creating an event brief",
        );
        return;
      }
      const input = eventBriefCreateInputSchema.safeParse(request.body);
      if (!input.success) {
        sendError(
          response,
          400,
          "INVALID_EVENT_BRIEF",
          "Check the event brief details",
        );
        return;
      }
      try {
        const result = await configuration.eventBriefService.create(
          user.id,
          input.data,
        );
        if (result.type === "created" || result.type === "replayed") {
          response.status(result.type === "created" ? 201 : 200).json({
            data: {
              eventBrief: result.value,
              replayed: result.type === "replayed",
            },
          });
        } else if (result.type === "unavailable_venue") {
          sendError(
            response,
            404,
            "VENUE_NOT_AVAILABLE",
            "One or more selected venues are unavailable",
          );
        } else {
          sendError(
            response,
            409,
            "IDEMPOTENCY_KEY_REUSED",
            "This request key was already used with different details",
          );
        }
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    "/:briefId",
    limiter(configuration, "event-brief-detail", 120),
    async (request, response, next) => {
      const briefId = readBriefId(request, response);
      if (!briefId) return;
      try {
        const eventBrief = await configuration.eventBriefService.find(
          (response.locals.authUser as AuthUser).id,
          briefId,
        );
        if (!eventBrief) {
          sendError(
            response,
            404,
            "EVENT_BRIEF_NOT_FOUND",
            "Event brief was not found",
          );
          return;
        }
        response.json({ data: { eventBrief } });
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    "/:briefId",
    limiter(configuration, "event-brief-update", 30),
    csrf,
    async (request, response, next) => {
      const briefId = readBriefId(request, response);
      if (!briefId) return;
      const input = eventBriefUpdateInputSchema.safeParse(request.body);
      if (!input.success) {
        sendError(
          response,
          400,
          "INVALID_EVENT_BRIEF",
          "Check the event brief details",
        );
        return;
      }
      try {
        const result = await configuration.eventBriefService.updateDraft(
          (response.locals.authUser as AuthUser).id,
          briefId,
          input.data,
        );
        if (result.type === "success") {
          response.json({ data: { eventBrief: result.value } });
        } else if (result.type === "missing") {
          sendError(
            response,
            404,
            "EVENT_BRIEF_NOT_FOUND",
            "Event brief was not found",
          );
        } else if (result.type === "unavailable_venue") {
          sendError(
            response,
            404,
            "VENUE_NOT_AVAILABLE",
            "One or more selected venues are unavailable",
          );
        } else {
          sendError(
            response,
            409,
            "EVENT_BRIEF_CONFLICT",
            "Only a draft event brief can be edited",
          );
        }
      } catch (error) {
        next(error);
      }
    },
  );

  for (const action of ["submit", "withdraw"] as const) {
    router.post(
      `/:briefId/${action}`,
      limiter(configuration, `event-brief-${action}`, 20),
      csrf,
      async (request, response, next) => {
        const briefId = readBriefId(request, response);
        if (!briefId) return;
        if (!emptyBodySchema.safeParse(request.body).success) {
          sendError(
            response,
            400,
            "INVALID_REQUEST",
            "Expected an empty request body",
          );
          return;
        }
        try {
          const user = response.locals.authUser as AuthUser;
          if (action === "submit" && !user.emailVerifiedAt) {
            sendError(
              response,
              403,
              "EMAIL_VERIFICATION_REQUIRED",
              "Verify your email before submitting an event brief",
            );
            return;
          }
          const result = await configuration.eventBriefService[action](
            user.id,
            briefId,
          );
          if (result.type === "success") {
            response.json({ data: { eventBrief: result.value } });
          } else if (result.type === "missing") {
            sendError(
              response,
              404,
              "EVENT_BRIEF_NOT_FOUND",
              "Event brief was not found",
            );
          } else if (result.type === "unavailable_venue") {
            sendError(
              response,
              404,
              "VENUE_NOT_AVAILABLE",
              "One or more shortlisted venues are no longer available",
            );
          } else {
            sendError(
              response,
              409,
              "EVENT_BRIEF_CONFLICT",
              action === "submit"
                ? "Only a draft event brief with shortlisted venues can be submitted"
                : "This event brief can no longer be withdrawn",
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
