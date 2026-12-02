import {
  adminVenueExportQuerySchema,
  adminVenueHallInputSchema,
  adminVenueHallPatchSchema,
  adminVenueInputSchema,
  adminVenueManagementQuerySchema,
  adminVenuePatchSchema,
  cventApplyInputSchema,
  venueCsvImportPreviewInputSchema,
  venueCsvImportApplyInputSchema,
  venueClaimReviewInputSchema,
  venueGovernanceInputSchema,
} from "@evently/shared";
import { Router, type Request, type Response } from "express";
import express from "express";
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

function csvCell(value: unknown): string {
  const raw =
    value === null || value === undefined
      ? ""
      : typeof value === "string"
        ? value
        : typeof value === "object"
          ? JSON.stringify(value)
          : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function csvDocument(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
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
    "/csv-import/preview",
    limiter(configuration, "admin-csv-import-preview", 10),
    csrf,
    (request, response, next) => {
      if (!request.is("application/json")) {
        sendError(
          response,
          415,
          "UNSUPPORTED_MEDIA_TYPE",
          "CSV preview requires an application/json request.",
        );
        return;
      }
      express.json({ limit: "6mb" })(request, response, next);
    },
    async (request, response, next) => {
      const input = venueCsvImportPreviewInputSchema.safeParse(request.body);
      if (!input.success) {
        sendError(
          response,
          400,
          "INVALID_CSV_IMPORT",
          "Provide a valid CSV file name and text.",
        );
        return;
      }
      try {
        const result = await configuration.service.previewCsvImport(
          (response.locals.authUser as AuthUser).id,
          input.data,
        );
        if (result === "ineligible") {
          sendError(
            response,
            403,
            "ADMIN_ACTION_REJECTED",
            "Administrator access is required.",
          );
        } else if (result.status === "rejected") {
          sendError(
            response,
            400,
            "INVALID_CSV_IMPORT",
            "The CSV header or structure is invalid.",
          );
        } else {
          response.status(201).json({ data: { preview: result } });
        }
      } catch (error) {
        next(error);
      }
    },
  );
  router.get(
    "/csv-import/batches",
    limiter(configuration, "admin-csv-import-batches", 30),
    async (_request, response, next) => {
      try {
        const result = await configuration.service.listCsvImportBatches(
          (response.locals.authUser as AuthUser).id,
        );
        if (result === "ineligible") {
          sendError(
            response,
            403,
            "ADMIN_ACTION_REJECTED",
            "Administrator access is required.",
          );
        } else {
          response.json({ data: { batches: result } });
        }
      } catch (error) {
        next(error);
      }
    },
  );
  router.post(
    "/csv-import/apply",
    limiter(configuration, "admin-csv-import-apply", 5),
    csrf,
    async (request, response, next) => {
      const input = venueCsvImportApplyInputSchema.safeParse(request.body);
      if (!input.success) {
        sendError(
          response,
          400,
          "INVALID_CSV_IMPORT",
          "Provide a valid preview ID.",
        );
        return;
      }
      try {
        const result = await configuration.service.applyCsvImport(
          (response.locals.authUser as AuthUser).id,
          input.data.id,
        );
        if (result === "ineligible") {
          sendError(
            response,
            403,
            "ADMIN_ACTION_REJECTED",
            "Administrator access is required.",
          );
        } else if (result === "missing") {
          sendError(
            response,
            404,
            "CSV_IMPORT_NOT_FOUND",
            "CSV import batch was not found.",
          );
        } else if (result === "conflict") {
          sendError(
            response,
            409,
            "CSV_IMPORT_CONFLICT",
            "The CSV import is not in previewed state.",
          );
        } else {
          response.json({ data: { batch: result } });
        }
      } catch (error) {
        next(error);
      }
    },
  );
  router.post(
    "/csv-import/:id/undo",
    limiter(configuration, "admin-csv-import-undo", 5),
    csrf,
    async (request, response, next) => {
      const params = idParams.safeParse(request.params);
      if (!params.success) {
        sendError(
          response,
          400,
          "INVALID_CSV_IMPORT",
          "Provide a valid batch ID.",
        );
        return;
      }
      try {
        const result = await configuration.service.undoCsvImport(
          (response.locals.authUser as AuthUser).id,
          params.data.id,
        );
        if (result === "ineligible") {
          sendError(
            response,
            403,
            "ADMIN_ACTION_REJECTED",
            "Administrator access is required.",
          );
        } else if (result === "missing") {
          sendError(
            response,
            404,
            "CSV_IMPORT_NOT_FOUND",
            "CSV import batch was not found.",
          );
        } else if (result === "conflict") {
          sendError(
            response,
            409,
            "CSV_IMPORT_CONFLICT",
            "Only applied imports can be undone.",
          );
        } else {
          response.json({ data: { batch: result } });
        }
      } catch (error) {
        next(error);
      }
    },
  );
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
  router.get("/venues/manage", async (request, response, next) => {
    const query = adminVenueManagementQuerySchema.safeParse(request.query);
    if (!query.success) {
      sendError(
        response,
        400,
        "INVALID_VENUE_SEARCH",
        "Check the venue search query.",
      );
      return;
    }
    try {
      response.json({
        data: {
          venues: await configuration.service.listVenueManagement(query.data.q),
        },
      });
    } catch (error) {
      next(error);
    }
  });
  router.get("/venues/overview", async (_request, response, next) => {
    try {
      response.json({ data: await configuration.service.venueOverview() });
    } catch (error) {
      next(error);
    }
  });
  router.get("/venues/export", async (request, response, next) => {
    const query = adminVenueExportQuerySchema.safeParse(request.query);
    if (!query.success) {
      sendError(
        response,
        400,
        "INVALID_VENUE_EXPORT",
        "Choose a supported export format and dataset.",
      );
      return;
    }
    try {
      const { format, dataset } = query.data;
      if (format === "json") {
        const data =
          dataset === "master"
            ? {
                venues: await configuration.service.listVenueManagement(),
              }
            : {
                discrepancies: await configuration.service.exportCventAudit(),
              };
        response
          .status(200)
          .type("application/json")
          .setHeader(
            "Content-Disposition",
            `attachment; filename="evently-venue-${dataset}.json"`,
          )
          .send(JSON.stringify(data));
        return;
      }

      if (dataset === "master") {
        const venues = await configuration.service.listVenueManagement();
        const rows = venues.flatMap((venue) => {
          const base = [
            venue.id,
            venue.legacyVenueIqId,
            venue.name,
            venue.city,
            venue.area,
            venue.category,
            venue.guestRooms,
            venue.roomDataSource,
            venue.adjacentHotelRooms,
            venue.maxEventCapacity,
            venue.capacityVerified,
            venue.indicativeRateInr,
            venue.dataConfidence,
            venue.isPublished,
            venue.moderationStatus,
            venue.governanceStatus,
          ];
          const halls = venue.halls.length > 0 ? venue.halls : [null];
          return halls.map((hall) => [
            ...base,
            hall?.id,
            hall?.archivedAt,
            hall?.hallKey,
            hall?.name,
            hall?.lengthFt,
            hall?.widthFt,
            hall?.heightFt,
            hall?.areaSqFt,
            hall?.theatre,
            hall?.classroom,
            hall?.banquet,
            hall?.ushape,
            hall?.boardroom,
            hall?.conference,
            hall?.cluster,
            hall?.reception,
            hall?.verificationKind,
            hall?.manuallyEdited,
          ]);
        });
        response
          .status(200)
          .type("text/csv")
          .setHeader(
            "Content-Disposition",
            'attachment; filename="evently-venue-master.csv"',
          )
          .send(
            csvDocument(
              [
                "venueId",
                "legacyVenueIqId",
                "venueName",
                "city",
                "area",
                "category",
                "guestRooms",
                "roomDataSource",
                "adjacentHotelRooms",
                "maxEventCapacity",
                "capacityVerified",
                "indicativeRateInr",
                "dataConfidence",
                "isPublished",
                "moderationStatus",
                "governanceStatus",
                "hallId",
                "hallArchivedAt",
                "hallKey",
                "hallName",
                "lengthFt",
                "widthFt",
                "heightFt",
                "areaSqFt",
                "theatre",
                "classroom",
                "banquet",
                "ushape",
                "boardroom",
                "conference",
                "cluster",
                "reception",
                "verificationKind",
                "manuallyEdited",
              ],
              rows,
            ),
          );
        return;
      }

      const discrepancies = await configuration.service.exportCventAudit();
      response
        .status(200)
        .type("text/csv")
        .setHeader(
          "Content-Disposition",
          'attachment; filename="evently-cvent-discrepancies.csv"',
        )
        .send(
          csvDocument(
            [
              "venueId",
              "legacyVenueIqId",
              "venueName",
              "city",
              "masterRooms",
              "cventRooms",
              "cventRoomsConflict",
              "cventMeetingSpaceSqFt",
              "cventMeetingRooms",
              "cventLargestRoomSqFt",
              "venueDisagreedFields",
              "hallDisagreements",
              "cventUrl",
              "cventNote",
            ],
            discrepancies.map((item) => [
              item.venueId,
              item.legacyVenueIqId,
              item.venueName,
              item.city,
              item.masterRooms,
              item.cventRooms,
              item.cventRoomsConflict,
              item.cventMeetingSpaceSqFt,
              item.cventMeetingRooms,
              item.cventLargestRoomSqFt,
              item.venueDisagreedFields,
              item.hallDisagreements,
              item.cventUrl,
              item.cventNote,
            ]),
          ),
        );
    } catch (error) {
      next(error);
    }
  });
  router.post(
    "/venues",
    limiter(configuration, "admin-venue-create", 20),
    csrf,
    async (request, response, next) => {
      const input = adminVenueInputSchema.safeParse(request.body);
      if (!input.success) {
        sendError(response, 400, "INVALID_VENUE", "Check the venue details.");
        return;
      }
      try {
        const result = await configuration.service.createVenue(
          (response.locals.authUser as AuthUser).id,
          input.data,
        );
        if (result === "ineligible") {
          sendError(
            response,
            403,
            "ADMIN_ACTION_REJECTED",
            "Administrator access is required.",
          );
          return;
        }
        response.status(201).json({ data: { venue: result } });
      } catch (error) {
        next(error);
      }
    },
  );
  router.patch(
    "/venues/:id",
    limiter(configuration, "admin-venue-update", 30),
    csrf,
    async (request, response, next) => {
      const params = idParams.safeParse(request.params);
      const input = adminVenuePatchSchema.safeParse(request.body);
      if (!params.success || !input.success) {
        sendError(
          response,
          400,
          "INVALID_VENUE",
          "Check the venue ID and editable fields.",
        );
        return;
      }
      try {
        const result = await configuration.service.updateVenue(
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
    "/venues/:id/halls",
    limiter(configuration, "admin-venue-hall-create", 30),
    csrf,
    async (request, response, next) => {
      const params = idParams.safeParse(request.params);
      const input = adminVenueHallInputSchema.safeParse(request.body);
      if (!params.success || !input.success) {
        sendError(
          response,
          400,
          "INVALID_VENUE_HALL",
          "Check the venue ID and hall details.",
        );
        return;
      }
      try {
        const hall = await configuration.service.createVenueHall(
          (response.locals.authUser as AuthUser).id,
          params.data.id,
          input.data,
        );
        if (hall === "ineligible") {
          sendError(
            response,
            403,
            "ADMIN_ACTION_REJECTED",
            "Administrator access is required.",
          );
        } else if (!hall) {
          sendError(response, 404, "VENUE_NOT_FOUND", "Venue was not found.");
        } else {
          response.status(201).json({ data: { hall } });
        }
      } catch (error) {
        next(error);
      }
    },
  );
  router.patch(
    "/halls/:id",
    limiter(configuration, "admin-venue-hall-update", 30),
    csrf,
    async (request, response, next) => {
      const params = idParams.safeParse(request.params);
      const input = adminVenueHallPatchSchema.safeParse(request.body);
      if (!params.success || !input.success) {
        sendError(
          response,
          400,
          "INVALID_VENUE_HALL",
          "Check the hall ID and editable fields.",
        );
        return;
      }
      try {
        const hall = await configuration.service.updateVenueHall(
          (response.locals.authUser as AuthUser).id,
          params.data.id,
          input.data,
        );
        if (hall === "ineligible") {
          sendError(
            response,
            403,
            "ADMIN_ACTION_REJECTED",
            "Administrator access is required.",
          );
        } else if (hall === "archived") {
          sendError(
            response,
            409,
            "VENUE_HALL_ARCHIVED",
            "Archived halls cannot be edited.",
          );
        } else if (!hall) {
          sendError(
            response,
            404,
            "VENUE_HALL_NOT_FOUND",
            "Hall was not found.",
          );
        } else {
          response.json({ data: { hall } });
        }
      } catch (error) {
        next(error);
      }
    },
  );
  router.delete(
    "/halls/:id",
    limiter(configuration, "admin-venue-hall-archive", 30),
    csrf,
    async (request, response, next) => {
      const params = idParams.safeParse(request.params);
      if (!params.success) {
        sendError(response, 400, "INVALID_VENUE_HALL", "Check the hall ID.");
        return;
      }
      try {
        const hall = await configuration.service.archiveVenueHall(
          (response.locals.authUser as AuthUser).id,
          params.data.id,
        );
        if (hall === "ineligible") {
          sendError(
            response,
            403,
            "ADMIN_ACTION_REJECTED",
            "Administrator access is required.",
          );
        } else if (hall === "missing") {
          sendError(
            response,
            404,
            "VENUE_HALL_NOT_FOUND",
            "Hall was not found.",
          );
        } else if (hall === "conflict") {
          sendError(
            response,
            409,
            "VENUE_HALL_ARCHIVE_CONFLICT",
            "The hall is already archived.",
          );
        } else {
          response.json({ data: { hall } });
        }
      } catch (error) {
        next(error);
      }
    },
  );
  router.post(
    "/halls/:id/restore",
    limiter(configuration, "admin-venue-hall-restore", 30),
    csrf,
    async (request, response, next) => {
      const params = idParams.safeParse(request.params);
      if (!params.success) {
        sendError(response, 400, "INVALID_VENUE_HALL", "Check the hall ID.");
        return;
      }
      try {
        const hall = await configuration.service.restoreVenueHall(
          (response.locals.authUser as AuthUser).id,
          params.data.id,
        );
        if (hall === "ineligible") {
          sendError(
            response,
            403,
            "ADMIN_ACTION_REJECTED",
            "Administrator access is required.",
          );
        } else if (hall === "missing") {
          sendError(
            response,
            404,
            "VENUE_HALL_NOT_FOUND",
            "Hall was not found.",
          );
        } else if (hall === "conflict") {
          sendError(
            response,
            409,
            "VENUE_HALL_RESTORE_CONFLICT",
            "The hall is not archived.",
          );
        } else {
          response.json({ data: { hall } });
        }
      } catch (error) {
        next(error);
      }
    },
  );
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
