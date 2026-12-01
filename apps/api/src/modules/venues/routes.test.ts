import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createPublicHallRouter, createPublicVenueRouter } from "./routes.js";
import type { VenueService } from "./service.js";

function testApp(service: VenueService) {
  const app = express();
  app.use((_request, response, next) => {
    response.locals.requestId = "78fc8701-e636-4dc9-aac8-54bcc986ed19";
    next();
  });
  app.use("/api/v1/venues", createPublicVenueRouter({ service }));
  app.use("/api/v1/halls", createPublicHallRouter({ service }));
  return app;
}

describe("public VenueIQ routes", () => {
  it("validates bounded query parameters before calling the service", async () => {
    const list = vi.fn();
    const app = testApp({ list } as unknown as VenueService);

    const response = await request(app).get("/api/v1/venues?pageSize=51");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_REQUEST");
    expect(response.body.error.requestId).toBeTruthy();
    expect(list).not.toHaveBeenCalled();
  });

  it("normalizes rate filters and resolves the static compare route", async () => {
    const ids =
      "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447,1d86fbde-a871-4d59-bf6b-9e4caee2b7a5";
    const list = vi.fn().mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 15,
      totalPages: 0,
      stats: { totalVenues: 0, totalCities: 0 },
    });
    const compare = vi.fn().mockResolvedValue({ items: [] });
    const app = testApp({ list, compare } as unknown as VenueService);

    const searchResponse = await request(app).get(
      "/api/v1/venues?maxRate=250000",
    );
    const comparisonResponse = await request(app).get(
      `/api/v1/venues/compare?ids=${ids}`,
    );

    expect(searchResponse.status).toBe(200);
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ maxRateInr: 250000 }),
    );
    expect(comparisonResponse.status).toBe(200);
    expect(compare).toHaveBeenCalledWith({ ids: ids.split(",") });
  });

  it("returns a not-found response when a comparison includes a hidden venue", async () => {
    const compare = vi.fn().mockResolvedValue(undefined);
    const app = testApp({ compare } as unknown as VenueService);
    const response = await request(app).get(
      "/api/v1/venues/compare?ids=f2d6a75d-5ac2-45e2-bcec-3dca23dc7447,1d86fbde-a871-4d59-bf6b-9e4caee2b7a5",
    );
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("VENUES_NOT_FOUND");
  });

  it("validates hall filters independently", async () => {
    const halls = vi.fn();
    const app = testApp({ halls } as unknown as VenueService);
    const response = await request(app).get("/api/v1/halls?minHeight=501");
    expect(response.status).toBe(400);
    expect(halls).not.toHaveBeenCalled();
  });
});
