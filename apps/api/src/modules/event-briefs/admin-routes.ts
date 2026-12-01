import {
  adminEventBriefListQuerySchema,
  adminEventBriefStatusInputSchema,
  type ApiErrorResponse,
} from "@evently/shared";
import { Router, type Request, type Response } from "express";
import { rateLimit, type Store } from "express-rate-limit";
import { z } from "zod";
import {
  requireAuthentication,
  requireRole,
} from "../../middleware/authorization.js";
import { createCsrfMiddleware } from "../../middleware/csrf.js";
import type { AuthUser } from "../auth/repository.js";
import type { AuthService } from "../auth/service.js";
import type { EventBriefService } from "./service.js";

interface AdminEventBriefRouteConfiguration {
  authService: AuthService;
  eventBriefService: EventBriefService;
  appOrigin: string;
  cookieName: string;
  secureCookies: boolean;
  rateLimitStoreFactory?: (scope: string) => Store;
}

const briefParamsSchema = z.strictObject({ briefId: z.uuid() });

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
  configuration: AdminEventBriefRouteConfiguration,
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

function briefIdFromRequest(
  request: Request,
  response: Response,
): string | undefined {
  const parsed = briefParamsSchema.safeParse(request.params);
  if (!parsed.success) {
    sendError(response, 400, "INVALID_REQUEST", "Invalid event brief ID");
    return undefined;
  }
  return parsed.data.briefId;
}

export function createAdminEventBriefRouter(
  configuration: AdminEventBriefRouteConfiguration,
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
    requireRole("admin"),
  );
  const csrf = createCsrfMiddleware(configuration.appOrigin);

  router.get(
    "/",
    limiter(configuration, "admin-event-brief-list", 120),
    async (request, response, next) => {
      const query = adminEventBriefListQuerySchema.safeParse(request.query);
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
        const result = await configuration.eventBriefService.listAdmin(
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

  router.get(
    "/:briefId",
    limiter(configuration, "admin-event-brief-detail", 120),
    async (request, response, next) => {
      const briefId = briefIdFromRequest(request, response);
      if (!briefId) return;
      try {
        const eventBrief =
          await configuration.eventBriefService.findAdmin(briefId);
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

  router.post(
    "/:briefId/status",
    limiter(configuration, "admin-event-brief-status", 30),
    csrf,
    async (request, response, next) => {
      const briefId = briefIdFromRequest(request, response);
      if (!briefId) return;
      const input = adminEventBriefStatusInputSchema.safeParse(request.body);
      if (!input.success) {
        sendError(
          response,
          400,
          "INVALID_EVENT_BRIEF_STATUS",
          "Choose a valid event brief status",
        );
        return;
      }
      try {
        const result = await configuration.eventBriefService.updateAdminStatus(
          (response.locals.authUser as AuthUser).id,
          briefId,
          input.data.status,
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
        } else if (result.type === "ineligible") {
          sendError(
            response,
            403,
            "ADMIN_ACTION_REJECTED",
            "An active administrator account is required",
          );
        } else {
          sendError(
            response,
            409,
            "EVENT_BRIEF_STATUS_CONFLICT",
            "This event brief status can no longer be changed",
          );
        }
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
