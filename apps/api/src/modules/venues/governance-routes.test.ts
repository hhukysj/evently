import express from "express";
import session from "express-session";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { AuthService } from "../auth/service.js";
import type { AuthUser } from "../auth/repository.js";
import { authSession } from "../../middleware/sessions.js";
import type { VenueGovernanceService } from "./governance-service.js";
import { createAdminVenueGovernanceRouter } from "./governance-routes.js";

const admin: AuthUser = {
  id: "b5c52f75-5cc3-40e7-b28b-ff7399bb3b19",
  email: "admin@example.test",
  passwordHash: "unused",
  role: "admin",
  authVersion: 0,
  status: "active",
  emailVerifiedAt: new Date("2026-10-20T08:00:00.000Z"),
  createdAt: new Date("2026-10-20T08:00:00.000Z"),
};

function testApp(service: VenueGovernanceService) {
  const app = express();
  app.use(express.json());
  app.use(
    session({
      secret: "venue-governance-route-test-secret-at-least-32-characters",
      resave: false,
      saveUninitialized: true,
    }),
  );
  app.use((req, response, next) => {
    response.locals.requestId = "78fc8701-e636-4dc9-aac8-54bcc986ed19";
    if (req.get("x-test-user")) {
      authSession(req).userId = admin.id;
      authSession(req).authVersion = 0;
      authSession(req).csrfToken = "csrf-test";
    }
    next();
  });
  const authService = {
    findActiveUser: vi.fn(async (id: string) =>
      id === admin.id ? admin : undefined,
    ),
  } as unknown as AuthService;
  app.use(
    "/api/v1/admin",
    createAdminVenueGovernanceRouter({
      authService,
      service,
      appOrigin: "http://127.0.0.1:5173",
      cookieName: "evently.sid",
      secureCookies: false,
    }),
  );
  return app;
}

const csrfHeaders = {
  Origin: "http://127.0.0.1:5173",
  "X-CSRF-Token": "csrf-test",
  "x-test-user": admin.id,
};

describe("admin venue governance routes", () => {
  it("returns an authorization error when Cvent preview eligibility fails", async () => {
    const previewCvent = vi.fn().mockResolvedValue("ineligible");
    const app = testApp({ previewCvent } as unknown as VenueGovernanceService);

    const response = await request(app)
      .post("/api/v1/admin/cvent-import/preview")
      .set(csrfHeaders)
      .send({});

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("ADMIN_ACTION_REJECTED");
    expect(previewCvent).toHaveBeenCalledWith(admin.id);
  });

  it("preserves the Cvent apply ineligible and conflict responses", async () => {
    const applyCvent = vi
      .fn()
      .mockResolvedValueOnce("ineligible")
      .mockResolvedValueOnce("conflict");
    const app = testApp({ applyCvent } as unknown as VenueGovernanceService);
    const body = { id: "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447" };

    const ineligible = await request(app)
      .post("/api/v1/admin/cvent-import/apply")
      .set(csrfHeaders)
      .send(body);
    const conflict = await request(app)
      .post("/api/v1/admin/cvent-import/apply")
      .set(csrfHeaders)
      .send(body);

    expect(ineligible.status).toBe(403);
    expect(ineligible.body.error.code).toBe("ADMIN_ACTION_REJECTED");
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("CVENT_PREVIEW_CONFLICT");
  });

  it("creates venues only through an authenticated, validated admin mutation", async () => {
    const venue = { id: "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447" };
    const createVenue = vi.fn().mockResolvedValue(venue);
    const app = testApp({ createVenue } as unknown as VenueGovernanceService);
    const input = {
      name: "Harbor Convention Centre",
      city: "Pune",
      area: "Central",
      category: "business_hotel",
    };

    const unauthenticated = await request(app)
      .post("/api/v1/admin/venues")
      .send(input);
    const invalid = await request(app)
      .post("/api/v1/admin/venues")
      .set(csrfHeaders)
      .send({ ...input, guestRooms: -1 });
    const created = await request(app)
      .post("/api/v1/admin/venues")
      .set(csrfHeaders)
      .send(input);

    expect(unauthenticated.status).toBe(401);
    expect(invalid.status).toBe(400);
    expect(created.status).toBe(201);
    expect(created.body.data.venue).toEqual(venue);
    expect(createVenue).toHaveBeenCalledWith(admin.id, input);
  });

  it("exports master CSV as an attachment and neutralizes spreadsheet formulas", async () => {
    const listVenueManagement = vi.fn().mockResolvedValue([
      {
        id: "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447",
        legacyVenueIqId: null,
        name: '=HYPERLINK("https://example.test")',
        city: "Pune",
        area: "Central",
        category: "business_hotel",
        guestRooms: null,
        roomDataSource: "manual",
        adjacentHotelRooms: null,
        maxEventCapacity: 0,
        capacityVerified: false,
        indicativeRateInr: null,
        dataConfidence: "indicative",
        isPublished: true,
        moderationStatus: "visible",
        governanceStatus: "active",
        halls: [],
      },
    ]);
    const app = testApp({
      listVenueManagement,
    } as unknown as VenueGovernanceService);

    const response = await request(app)
      .get("/api/v1/admin/venues/export?dataset=master&format=csv")
      .set("x-test-user", admin.id);

    expect(response.status).toBe(200);
    expect(response.headers["content-disposition"]).toContain(
      "evently-venue-master.csv",
    );
    expect(response.text).toContain("'=HYPERLINK");
    expect(listVenueManagement).toHaveBeenCalledWith();
  });

  it("archives halls only for validated, authenticated admin requests", async () => {
    const hallId = "12c7aa62-d6b0-48b2-b826-9c7951f18af0";
    const archivedHall = {
      id: hallId,
      archivedAt: "2026-12-01T12:00:00.000Z",
    };
    const archiveVenueHall = vi.fn().mockResolvedValue(archivedHall);
    const app = testApp({
      archiveVenueHall,
    } as unknown as VenueGovernanceService);

    const unauthenticated = await request(app).delete(
      `/api/v1/admin/halls/${hallId}`,
    );
    const invalid = await request(app)
      .delete("/api/v1/admin/halls/not-a-uuid")
      .set(csrfHeaders);
    const archived = await request(app)
      .delete(`/api/v1/admin/halls/${hallId}`)
      .set(csrfHeaders);

    expect(unauthenticated.status).toBe(401);
    expect(invalid.status).toBe(400);
    expect(archived.status).toBe(200);
    expect(archived.body.data.hall).toEqual(archivedHall);
    expect(archiveVenueHall).toHaveBeenCalledWith(admin.id, hallId);
  });
});
