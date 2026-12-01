import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import express from "express";
import { Client } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  transformVenueIqDataset,
  venueIqCventDatasetSchema,
  venueIqRawDatasetSchema,
} from "@evently/shared";
import * as schema from "../../db/schema.js";
import {
  assertIntegrationDatabaseTarget,
  verifyIntegrationDatabase,
} from "../../testing/integration-database.js";
import { createPublicHallRouter, createPublicVenueRouter } from "./routes.js";
import { PostgresVenueRepository } from "./repository.js";
import { VenueService } from "./service.js";
import { seedVenueIqDatabase, venueIqSampleSetKey } from "./venueiq-seed.js";

const databaseUrl = process.env.EVENTLY_INTEGRATION_DATABASE_URL;
const expectedUrl =
  "postgresql://evently_verifier@127.0.0.1:5432/evently_verify_clean";
const describeIntegration = describe.skipIf(!databaseUrl);
const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const venueIqDataDirectory = resolve(apiRoot, "seed-data/venueiq");
let client: Client | undefined;
let app: express.Express = express();
let expectedVenueIds: string[] = [];
let expectedDuplicateHallKeys: string[] = [];

describeIntegration("VenueIQ PostgreSQL seed and public API", () => {
  beforeAll(async () => {
    if (databaseUrl !== expectedUrl) {
      throw new Error(
        "VenueIQ integration tests permit only evently_verify_clean.",
      );
    }
    const password = process.env.PGPASSWORD;
    if (!password)
      throw new Error("PGPASSWORD is required for VenueIQ integration tests.");
    assertIntegrationDatabaseTarget(databaseUrl);
    client = new Client({ connectionString: databaseUrl, password });
    await client.connect();
    await verifyIntegrationDatabase(
      databaseUrl,
      client,
      process.env,
      databaseUrl,
    );

    const venuesSource = JSON.parse(
      await readFile(
        resolve(venueIqDataDirectory, "hotels_with_halls.json"),
        "utf8",
      ),
    ) as unknown;
    const cventSource = JSON.parse(
      await readFile(
        resolve(venueIqDataDirectory, "cvent_venue_data.json"),
        "utf8",
      ),
    ) as unknown;
    const rawVenues = venueIqRawDatasetSchema.parse(venuesSource);
    const normalized = transformVenueIqDataset(
      rawVenues,
      venueIqCventDatasetSchema.parse(cventSource),
    );
    expectedVenueIds = normalized.map((venue) => String(venue.legacyVenueIqId));
    expectedDuplicateHallKeys = normalized
      .flatMap((venue) => venue.halls)
      .filter((hall) => hall.isDuplicateSpace)
      .map((hall) => hall.hallKey);
    const first = await seedVenueIqDatabase(client, venueIqDataDirectory);
    expect(first.sourceCounts).toEqual({
      venues: 101,
      halls: 378,
      sampleSuppliers: 7,
    });
    const second = await seedVenueIqDatabase(client, venueIqDataDirectory);
    expect(second.venues.inserted).toBe(0);
    expect(second.halls.inserted).toBe(0);
    expect(second.sampleProfiles.inserted).toBe(0);
    expect(second.sampleListings.inserted).toBe(0);

    const service = new VenueService(
      new PostgresVenueRepository(drizzle(client, { schema })),
    );
    app = express();
    app.use((_request, response, next) => {
      response.locals.requestId = "00000000-0000-4000-8000-000000000001";
      next();
    });
    app.use("/api/v1/venues", createPublicVenueRouter({ service }));
    app.use("/api/v1/halls", createPublicHallRouter({ service }));
  });

  afterAll(async () => {
    await client?.end();
  });

  it("upserts exactly the source catalog and sample supplier rows", async () => {
    const venueCount = await client?.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM venues WHERE legacy_venueiq_id = ANY($1::integer[])",
      [expectedVenueIds.map(Number)],
    );
    expect(Number(venueCount?.rows[0]?.count)).toBe(101);
    const hallCount = await client?.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM venue_halls h
       JOIN venues v ON v.id = h.venue_id
       WHERE v.legacy_venueiq_id = ANY($1::integer[])`,
      [expectedVenueIds.map(Number)],
    );
    expect(Number(hallCount?.rows[0]?.count)).toBe(378);
    const profiles = await client?.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM professional_profiles WHERE is_sample = true AND sample_set_key = $1",
      [venueIqSampleSetKey],
    );
    expect(Number(profiles?.rows[0]?.count)).toBe(7);
    const listings = await client?.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM service_listings WHERE is_sample = true AND sample_set_key = $1",
      [venueIqSampleSetKey],
    );
    expect(Number(listings?.rows[0]?.count)).toBe(14);
  });

  it("serves bounded filtered venue discovery and public detail without internal provenance", async () => {
    const list = await request(app).get("/api/v1/venues?page=1&pageSize=10");
    expect(list.status).toBe(200);
    expect(list.body.data.items).toHaveLength(10);
    expect(list.body.data.total).toBeGreaterThanOrEqual(101);
    expect(list.body.data.items[0]).not.toHaveProperty("sourceRecord");
    expect(list.body.data.items[0]).not.toHaveProperty("photoLicenseStatus");
    expect(list.body.data.items[0].photoUrl).toBeNull();

    const sourceVenue = await client?.query<{ id: string; city: string }>(
      "SELECT id, city FROM venues WHERE legacy_venueiq_id = ANY($1::integer[]) ORDER BY legacy_venueiq_id LIMIT 1",
      [expectedVenueIds.map(Number)],
    );
    const venue = sourceVenue?.rows[0];
    expect(venue).toBeDefined();
    if (!venue) return;
    const filtered = await request(app).get(
      `/api/v1/venues?city=${encodeURIComponent(venue.city)}&pageSize=5`,
    );
    expect(filtered.status).toBe(200);
    expect(
      filtered.body.data.items.every(
        (item: { city: string }) => item.city === venue.city,
      ),
    ).toBe(true);
    const detail = await request(app).get(`/api/v1/venues/${venue.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.venue).not.toHaveProperty("sourceStatusLabel");
    expect(
      detail.body.data.venue.halls.every(
        (hall: { photoUrl: string | null }) => hall.photoUrl === null,
      ),
    ).toBe(true);
  });

  it("serves compare and city endpoints and excludes duplicate hall rows", async () => {
    const ids = await client?.query<{ id: string }>(
      "SELECT id FROM venues WHERE legacy_venueiq_id = ANY($1::integer[]) ORDER BY legacy_venueiq_id LIMIT 2",
      [expectedVenueIds.map(Number)],
    );
    const venueIds = ids?.rows.map((row) => row.id) ?? [];
    const compare = await request(app).get(
      `/api/v1/venues/compare?ids=${venueIds.join(",")}`,
    );
    expect(compare.status).toBe(200);
    expect(compare.body.data.items).toHaveLength(2);
    const cities = await request(app).get("/api/v1/venues/cities");
    expect(cities.status).toBe(200);
    expect(cities.body.data.cities.length).toBeGreaterThan(0);
    const halls = await request(app).get("/api/v1/halls?page=1&pageSize=50");
    expect(halls.status).toBe(200);
    expect(halls.body.data.total).toBe(373);
    const listedHallKeys: string[] = [];
    for (let page = 1; page <= Math.ceil(373 / 50); page += 1) {
      const hallPage = await request(app).get(
        `/api/v1/halls?page=${page}&pageSize=50`,
      );
      expect(hallPage.status).toBe(200);
      listedHallKeys.push(
        ...hallPage.body.data.items.map(
          (hall: { hallKey: string }) => hall.hallKey,
        ),
      );
    }
    expect(listedHallKeys).toHaveLength(373);
    expect(
      listedHallKeys.some((key) => expectedDuplicateHallKeys.includes(key)),
    ).toBe(false);
  });

  it("keeps adjacent-room venues distinct from on-site guest rooms", async () => {
    const adjacent = await client?.query<{ id: string }>(
      "SELECT id FROM venues WHERE legacy_venueiq_id = ANY($1::integer[]) AND room_data_source = 'adjacent' AND adjacent_hotel_rooms > 0 LIMIT 1",
      [expectedVenueIds.map(Number)],
    );
    const id = adjacent?.rows[0]?.id;
    expect(id).toBeDefined();
    if (!id) return;
    const response = await request(app).get(`/api/v1/venues/${id}`);
    expect(response.status).toBe(200);
    expect(response.body.data.venue.guestRooms).toBeNull();
    expect(response.body.data.venue.adjacentHotelRooms).toBeGreaterThan(0);
  });
});
