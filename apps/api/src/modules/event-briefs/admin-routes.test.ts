import express from "express";
import session from "express-session";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { AuthService } from "../auth/service.js";
import type { AuthUser } from "../auth/repository.js";
import { authSession } from "../../middleware/sessions.js";
import type { EventBriefService } from "./service.js";
import { createAdminEventBriefRouter } from "./admin-routes.js";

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
const professional: AuthUser = {
  ...admin,
  id: "a1bda56c-ced7-4974-8668-50a6b22f40dd",
  email: "professional@example.test",
  role: "professional",
};

function testApp(eventBriefService: EventBriefService) {
  const app = express();
  app.use(express.json());
  app.use(
    session({
      secret: "event-brief-admin-route-test-secret-at-least-32-characters",
      resave: false,
      saveUninitialized: true,
    }),
  );
  app.use((req, response, next) => {
    response.locals.requestId = "78fc8701-e636-4dc9-aac8-54bcc986ed19";
    const userId = req.get("x-test-user");
    if (userId) {
      authSession(req).userId = userId;
      authSession(req).authVersion = 0;
      authSession(req).csrfToken = "csrf-test";
    }
    next();
  });
  const authService = {
    findActiveUser: vi.fn(async (id: string) => {
      if (id === admin.id) return admin;
      if (id === professional.id) return professional;
      return undefined;
    }),
  } as unknown as AuthService;
  app.use(
    "/api/v1/admin/event-briefs",
    createAdminEventBriefRouter({
      authService,
      eventBriefService,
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
const briefId = "7c6626a4-f667-4dfb-a11b-2caf5f4555b9";
const briefDto = {
  id: briefId,
  status: "submitted",
  adminStatus: "in_review",
};

describe("admin event brief routes", () => {
  it("restricts the register to administrators", async () => {
    const listAdmin = vi.fn().mockResolvedValue({ eventBriefs: [], total: 0 });
    const app = testApp({ listAdmin } as unknown as EventBriefService);

    const anonymous = await request(app).get("/api/v1/admin/event-briefs");
    const professionalResponse = await request(app)
      .get("/api/v1/admin/event-briefs")
      .set("x-test-user", professional.id);

    expect(anonymous.status).toBe(401);
    expect(professionalResponse.status).toBe(403);
    expect(listAdmin).not.toHaveBeenCalled();
  });

  it("validates pagination and returns bounded submitted briefs", async () => {
    const listAdmin = vi
      .fn()
      .mockResolvedValue({ eventBriefs: [briefDto], total: 1 });
    const app = testApp({ listAdmin } as unknown as EventBriefService);

    const invalid = await request(app)
      .get("/api/v1/admin/event-briefs?page=1001")
      .set("x-test-user", admin.id);
    const response = await request(app)
      .get("/api/v1/admin/event-briefs?page=2&pageSize=10&adminStatus=new")
      .set("x-test-user", admin.id);

    expect(invalid.status).toBe(400);
    expect(response.status).toBe(200);
    expect(listAdmin).toHaveBeenCalledWith({
      page: 2,
      pageSize: 10,
      adminStatus: "new",
    });
    expect(response.body.data.pagination).toEqual({
      page: 2,
      pageSize: 10,
      total: 1,
    });
  });

  it("keeps status changes validated, CSRF protected, and conflict aware", async () => {
    const updateAdminStatus = vi
      .fn()
      .mockResolvedValueOnce({ type: "success", value: briefDto })
      .mockResolvedValueOnce({ type: "conflict" })
      .mockResolvedValueOnce({ type: "ineligible" });
    const app = testApp({
      updateAdminStatus,
    } as unknown as EventBriefService);

    const invalid = await request(app)
      .post(`/api/v1/admin/event-briefs/${briefId}/status`)
      .set(csrfHeaders)
      .send({ status: "submitted" });
    const success = await request(app)
      .post(`/api/v1/admin/event-briefs/${briefId}/status`)
      .set(csrfHeaders)
      .send({ status: "in_review" });
    const conflict = await request(app)
      .post(`/api/v1/admin/event-briefs/${briefId}/status`)
      .set(csrfHeaders)
      .send({ status: "closed" });
    const ineligible = await request(app)
      .post(`/api/v1/admin/event-briefs/${briefId}/status`)
      .set(csrfHeaders)
      .send({ status: "closed" });

    expect(invalid.status).toBe(400);
    expect(success.status).toBe(200);
    expect(success.body.data.eventBrief.adminStatus).toBe("in_review");
    expect(conflict.status).toBe(409);
    expect(ineligible.status).toBe(403);
    expect(updateAdminStatus).toHaveBeenNthCalledWith(
      1,
      admin.id,
      briefId,
      "in_review",
    );
    expect(
      await request(app)
        .post(`/api/v1/admin/event-briefs/${briefId}/status`)
        .send({ status: "closed" }),
    ).toHaveProperty("status", 401);
  });
});
