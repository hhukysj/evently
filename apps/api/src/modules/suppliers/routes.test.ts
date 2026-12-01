import express from "express";
import session from "express-session";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { AuthService } from "../auth/service.js";
import type { AuthUser } from "../auth/repository.js";
import { authSession } from "../../middleware/sessions.js";
import type { SupplierService } from "./service.js";
import {
  createPublicSupplierRouter,
  createSupplierPortalRouter,
  createVenueClaimRouter,
} from "./routes.js";

const user: AuthUser = {
  id: "b5c52f75-5cc3-40e7-b28b-ff7399bb3b19",
  email: "supplier@example.test",
  passwordHash: "unused",
  role: "professional",
  authVersion: 0,
  status: "active",
  emailVerifiedAt: new Date("2026-10-20T08:00:00.000Z"),
  createdAt: new Date("2026-10-20T08:00:00.000Z"),
};

function testApp(authService: AuthService, supplierService: SupplierService) {
  const app = express();
  app.use(express.json());
  app.use(
    session({
      secret: "supplier-route-test-secret-at-least-32-characters",
      resave: false,
      saveUninitialized: true,
    }),
  );
  app.use((req, res, next) => {
    res.locals.requestId = "c1fda811-3fd6-4cad-a8a0-ccf0f46bd411";
    const userId = req.get("x-test-user");
    if (userId) {
      authSession(req).userId = userId;
      authSession(req).authVersion = 0;
      authSession(req).csrfToken = "csrf-test";
    }
    next();
  });
  const configuration = {
    authService,
    supplierService,
    appOrigin: "http://127.0.0.1:5173",
    cookieName: "evently.sid",
    secureCookies: false,
  };
  app.use("/api/v1/venues", createVenueClaimRouter(configuration));
  app.use("/api/v1/providers", createSupplierPortalRouter(configuration));
  app.use("/api/v1/suppliers", createPublicSupplierRouter(configuration));
  return app;
}

function authServiceFor(role: AuthUser["role"] = "professional") {
  const findActiveUser = vi.fn(async (id: string) =>
    id === user.id ? { ...user, role } : undefined,
  );
  return {
    service: { findActiveUser } as unknown as AuthService,
    findActiveUser,
  };
}

const csrfHeaders = {
  Origin: "http://127.0.0.1:5173",
  "X-CSRF-Token": "csrf-test",
  "x-test-user": user.id,
};

describe("supplier routes", () => {
  it("requires an authenticated professional and validates bounded inbox queries", async () => {
    const auth = authServiceFor();
    const listBriefs = vi.fn().mockResolvedValue({
      items: [],
      pagination: { page: 1, pageSize: 20, total: 0 },
    });
    const service = { listBriefs } as unknown as SupplierService;
    const app = testApp(auth.service, service);
    const customerAuth = authServiceFor("customer");
    const customerApp = testApp(customerAuth.service, service);

    const unauthenticated = await request(app).get(
      "/api/v1/providers/me/event-briefs",
    );
    const invalidRole = await request(customerApp)
      .get("/api/v1/providers/me/event-briefs")
      .set({ ...csrfHeaders, "x-test-user": user.id });
    const invalidQuery = await request(app)
      .get("/api/v1/providers/me/event-briefs?pageSize=51")
      .set(csrfHeaders);

    expect(unauthenticated.status).toBe(401);
    expect(invalidRole.status).toBe(403);
    expect(invalidQuery.status).toBe(400);
    expect(listBriefs).not.toHaveBeenCalled();
    expect(auth.findActiveUser).toHaveBeenCalled();
  });

  it("rejects invalid claim identifiers before invoking the service and applies CSRF", async () => {
    const auth = authServiceFor();
    const claimVenue = vi.fn();
    const app = testApp(auth.service, {
      claimVenue,
    } as unknown as SupplierService);

    const missingCsrf = await request(app)
      .post("/api/v1/venues/not-a-uuid/claim")
      .set({ "x-test-user": user.id })
      .send({ businessRole: "Venue manager" });
    const invalidId = await request(app)
      .post("/api/v1/venues/not-a-uuid/claim")
      .set(csrfHeaders)
      .send({ businessRole: "Venue manager" });

    expect(missingCsrf.status).toBe(403);
    expect(invalidId.status).toBe(400);
    expect(claimVenue).not.toHaveBeenCalled();
  });

  it("bounds public supplier pagination", async () => {
    const auth = authServiceFor();
    const listPublicProfiles = vi.fn();
    const app = testApp(auth.service, {
      listPublicProfiles,
    } as unknown as SupplierService);

    const result = await request(app).get("/api/v1/suppliers?page=1001");

    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe("INVALID_REQUEST");
    expect(listPublicProfiles).not.toHaveBeenCalled();
  });
});
