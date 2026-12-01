import { PgDialect } from "drizzle-orm/pg-core";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { describe, expect, it } from "vitest";
import { venueSearchQuerySchema } from "@evently/shared";
import * as schema from "../../db/schema.js";
import { PostgresVenueRepository } from "./repository.js";

interface CapturedQuery {
  where?: unknown;
  ordering: unknown[];
  limit?: number;
  offset?: number;
}

function repositoryWithResults(results: unknown[]) {
  let queryIndex = 0;
  const captured: CapturedQuery[] = [];
  const database = {
    select() {
      const result = results[queryIndex++];
      const record: CapturedQuery = { ordering: [] };
      captured.push(record);
      const builder = {
        from() {
          return builder;
        },
        innerJoin() {
          return builder;
        },
        where(condition: unknown) {
          record.where = condition;
          return builder;
        },
        orderBy(...ordering: unknown[]) {
          record.ordering = ordering;
          return builder;
        },
        limit(value: number) {
          record.limit = value;
          return builder;
        },
        offset(value: number) {
          record.offset = value;
          return builder;
        },
        then(
          resolve: (value: unknown) => unknown,
          reject?: (reason: unknown) => unknown,
        ) {
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return builder;
    },
  } as unknown as NodePgDatabase<typeof schema>;
  return { repository: new PostgresVenueRepository(database), captured };
}

function sqlText(value: unknown) {
  return new PgDialect().sqlToQuery(value as never).sql;
}

describe("PostgresVenueRepository query behavior", () => {
  it("applies published visibility, escaped search, filters, stable price order and bounded pagination", async () => {
    const { repository, captured } = repositoryWithResults([
      [{ total: 1 }],
      [{ totalVenues: 12, totalCities: 3 }],
      [],
    ]);

    const result = await repository.listPublic({
      q: "HICC",
      city: "Hyderabad",
      maxRateInr: 250000,
      minCapacity: 200,
      categories: ["business_hotel"],
      breakout: true,
      minRooms: 150,
      sort: "price",
      page: 2,
      pageSize: 15,
    });

    const filterSql = sqlText(captured[2]?.where);
    expect(filterSql).toContain('"is_published" = $');
    expect(filterSql).toContain('"moderation_status" = $');
    expect(filterSql).toContain("ilike");
    expect(filterSql).toContain('"indicative_rate_inr" <= $');
    expect(filterSql).toContain('"guest_rooms" >= $');
    expect(filterSql).not.toContain('"is_sample"');
    expect(
      captured[2]?.ordering[0] && sqlText(captured[2]?.ordering[0]),
    ).toContain("case when");
    expect(captured[2]?.limit).toBe(15);
    expect(captured[2]?.offset).toBe(15);
    expect(result.stats).toEqual({ totalVenues: 12, totalCities: 3 });
  });

  it("uses segment fit for recommended ordering without featured promotion", async () => {
    const { repository, captured } = repositoryWithResults([
      [{ total: 0 }],
      [{ totalVenues: 0, totalCities: 0 }],
      [],
    ]);

    await repository.listPublic(
      venueSearchQuerySchema.parse({
        segment: "social",
        sort: "recommended",
        page: 1,
        pageSize: 15,
      }),
    );

    const orderingSql = captured[2]?.ordering.map(sqlText).join(" ");
    expect(orderingSql).toContain('"has_outdoor_space" desc');
    expect(orderingSql).not.toContain('"is_featured"');
  });

  it("filters duplicate halls and uses dimensions as the area fallback", async () => {
    const { repository, captured } = repositoryWithResults([
      [{ total: 0 }],
      [],
    ]);
    await repository.listHalls({
      minTheatre: 200,
      minArea: 1000,
      minHeight: 12,
      page: 1,
      pageSize: 6,
    });
    const filterSql = sqlText(captured[0]?.where);
    expect(filterSql).toContain('"duplicate_of_hall_id" IS NULL');
    expect(filterSql).toContain("coalesce");
    expect(filterSql).toContain('"theatre" >= $');
    expect(filterSql).toContain('"height_ft" >= $');
    expect(captured[1]?.limit).toBe(6);
  });
});
