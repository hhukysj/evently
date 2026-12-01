import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { VenueHallSearchQuery, VenueSearchQuery } from "@evently/shared";
import * as schema from "../../db/schema.js";
import { venueHalls, venues } from "../../db/schema.js";

type Database = NodePgDatabase<typeof schema>;

const publicVenueColumns = {
  id: venues.id,
  name: venues.name,
  city: venues.city,
  area: venues.area,
  category: venues.category,
  guestRooms: venues.guestRooms,
  roomDataSource: venues.roomDataSource,
  adjacentHotelRooms: venues.adjacentHotelRooms,
  indicativeRateInr: venues.indicativeRateInr,
  maxEventCapacity: venues.maxEventCapacity,
  capacityVerified: venues.capacityVerified,
  hasBreakoutRooms: venues.hasBreakoutRooms,
  hasOutdoorSpace: venues.hasOutdoorSpace,
  hallCount: sql<number>`(
    SELECT count(*)::int FROM ${venueHalls}
     WHERE ${venueHalls.venueId} = ${venues.id}
       AND ${venueHalls.duplicateOfHallId} IS NULL
       AND ${venueHalls.duplicateOfLabel} IS NULL
       AND ${venueHalls.archivedAt} IS NULL
  )`.mapWith(Number),
  dataConfidence: venues.dataConfidence,
  isSample: venues.isSample,
  photoUrl: venues.photoUrl,
  photoLicenseStatus: venues.photoLicenseStatus,
  venueSummary: venues.venueSummary,
};

export type PublicVenueRow = Awaited<
  ReturnType<PostgresVenueRepository["listPublic"]>
>["items"][number];

export type PublicHallRow = Awaited<
  ReturnType<PostgresVenueRepository["listHalls"]>
>["items"][number];

export class PostgresVenueRepository {
  constructor(private readonly database: Database) {}

  private visibleVenueCondition(): SQL<unknown> {
    return and(
      eq(venues.isPublished, true),
      eq(venues.moderationStatus, "visible"),
      eq(venues.governanceStatus, "active"),
    )!;
  }

  async listPublic(query: VenueSearchQuery) {
    const conditions: SQL<unknown>[] = [this.visibleVenueCondition()];
    if (query.q) {
      const escaped = query.q.replace(/[\\%_]/g, "\\$&");
      const pattern = `%${escaped}%`;
      conditions.push(
        or(
          ilike(venues.name, pattern),
          ilike(venues.city, pattern),
          ilike(venues.area, pattern),
        )!,
      );
    }
    if (query.city) conditions.push(eq(venues.city, query.city));
    if (query.minCapacity !== undefined) {
      conditions.push(gte(venues.maxEventCapacity, query.minCapacity));
    }
    if (query.maxRateInr !== undefined) {
      // SQL comparison excludes null rates, so quote-required venues only
      // appear when the customer has not supplied a budget cap.
      conditions.push(lte(venues.indicativeRateInr, query.maxRateInr));
    }
    if (query.categories?.length) {
      conditions.push(inArray(venues.category, query.categories));
    }
    if (query.breakout !== undefined) {
      conditions.push(eq(venues.hasBreakoutRooms, query.breakout));
    }
    if (query.minRooms !== undefined) {
      conditions.push(gte(venues.guestRooms, query.minRooms));
    }

    const where = and(...conditions);
    const [totalRow] = await this.database
      .select({ total: count() })
      .from(venues)
      .where(where);
    const [stats] = await this.database
      .select({
        totalVenues: count(),
        totalCities: sql<number>`count(distinct ${venues.city})`.mapWith(
          Number,
        ),
      })
      .from(venues)
      .where(this.visibleVenueCondition());

    let orderBy;
    switch (query.sort) {
      case "price":
        orderBy = [
          sql`case when ${venues.indicativeRateInr} is null then 1 else 0 end`,
          asc(venues.indicativeRateInr),
          asc(venues.name),
          asc(venues.id),
        ];
        break;
      case "capacity":
        orderBy = [
          sql`${venues.maxEventCapacity} desc nulls last`,
          asc(venues.name),
          asc(venues.id),
        ];
        break;
      case "rooms":
        orderBy = [
          sql`${venues.guestRooms} desc nulls last`,
          asc(venues.name),
          asc(venues.id),
        ];
        break;
      case "recommended":
        // Social searches prioritize recorded outdoor space; corporate
        // searches prioritize venue-total event capacity. Neither implies fit.
        orderBy =
          query.segment === "social"
            ? [desc(venues.hasOutdoorSpace), asc(venues.name), asc(venues.id)]
            : [
                sql`${venues.maxEventCapacity} desc nulls last`,
                asc(venues.name),
                asc(venues.id),
              ];
        break;
    }

    const items = await this.database
      .select(publicVenueColumns)
      .from(venues)
      .where(where)
      .orderBy(...orderBy)
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    return {
      items,
      total: totalRow?.total ?? 0,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.ceil((totalRow?.total ?? 0) / query.pageSize),
      stats: {
        totalVenues: stats?.totalVenues ?? 0,
        totalCities: stats?.totalCities ?? 0,
      },
    };
  }

  async findPublic(id: string) {
    const [venue] = await this.database
      .select(publicVenueColumns)
      .from(venues)
      .where(and(eq(venues.id, id), this.visibleVenueCondition()))
      .limit(1);
    if (!venue) return undefined;

    const halls = await this.database
      .select({
        id: venueHalls.id,
        hallKey: venueHalls.hallKey,
        name: venueHalls.name,
        level: venueHalls.level,
        lengthFt: venueHalls.lengthFt,
        widthFt: venueHalls.widthFt,
        heightFt: venueHalls.heightFt,
        areaSqFt: venueHalls.areaSqFt,
        theatre: venueHalls.theatre,
        classroom: venueHalls.classroom,
        banquet: venueHalls.banquet,
        ushape: venueHalls.ushape,
        boardroom: venueHalls.boardroom,
        conference: venueHalls.conference,
        cluster: venueHalls.cluster,
        reception: venueHalls.reception,
        divisibilityNote: venueHalls.divisibilityNote,
        spaceType: venueHalls.spaceType,
        verificationKind: venueHalls.verificationKind,
        isCventRecord: venueHalls.isCventRecord,
        cventCrosscheck: venueHalls.cventCrosscheck,
        cventDisagreedFields: venueHalls.cventDisagreedFields,
        cventProvisionalReplacements: venueHalls.cventProvisionalReplacements,
        manuallyEdited: venueHalls.manuallyEdited,
        photoUrl: venueHalls.photoUrl,
        photoLicenseStatus: venueHalls.photoLicenseStatus,
      })
      .from(venueHalls)
      .where(
        and(
          eq(venueHalls.venueId, id),
          isNull(venueHalls.archivedAt),
          sql`${venueHalls.duplicateOfHallId} IS NULL AND ${venueHalls.duplicateOfLabel} IS NULL`,
        ),
      )
      .orderBy(asc(venueHalls.name), asc(venueHalls.hallKey));

    return { ...venue, halls };
  }

  async listCities() {
    return this.database
      .select({ city: venues.city, venueCount: count() })
      .from(venues)
      .where(this.visibleVenueCondition())
      .groupBy(venues.city)
      .orderBy(asc(venues.city));
  }

  async compare(ids: readonly string[]) {
    const rows = await this.database
      .select(publicVenueColumns)
      .from(venues)
      .where(and(inArray(venues.id, [...ids]), this.visibleVenueCondition()));
    const details = await Promise.all(
      rows.map(async (venue) => {
        const halls = await this.database
          .select({
            id: venueHalls.id,
            hallKey: venueHalls.hallKey,
            name: venueHalls.name,
            level: venueHalls.level,
            lengthFt: venueHalls.lengthFt,
            widthFt: venueHalls.widthFt,
            heightFt: venueHalls.heightFt,
            areaSqFt: venueHalls.areaSqFt,
            theatre: venueHalls.theatre,
            classroom: venueHalls.classroom,
            banquet: venueHalls.banquet,
            ushape: venueHalls.ushape,
            boardroom: venueHalls.boardroom,
            conference: venueHalls.conference,
            cluster: venueHalls.cluster,
            reception: venueHalls.reception,
            divisibilityNote: venueHalls.divisibilityNote,
            spaceType: venueHalls.spaceType,
            verificationKind: venueHalls.verificationKind,
            isCventRecord: venueHalls.isCventRecord,
            cventCrosscheck: venueHalls.cventCrosscheck,
            cventDisagreedFields: venueHalls.cventDisagreedFields,
            cventProvisionalReplacements:
              venueHalls.cventProvisionalReplacements,
            manuallyEdited: venueHalls.manuallyEdited,
            photoUrl: venueHalls.photoUrl,
            photoLicenseStatus: venueHalls.photoLicenseStatus,
          })
          .from(venueHalls)
          .where(
            and(
              eq(venueHalls.venueId, venue.id),
              isNull(venueHalls.archivedAt),
              sql`${venueHalls.duplicateOfHallId} IS NULL AND ${venueHalls.duplicateOfLabel} IS NULL`,
            ),
          )
          .orderBy(asc(venueHalls.name), asc(venueHalls.hallKey));
        return { ...venue, halls };
      }),
    );
    const byId = new Map(details.map((venue) => [venue.id, venue]));
    return ids.flatMap((id) => {
      const venue = byId.get(id);
      return venue ? [venue] : [];
    });
  }

  async listHalls(query: VenueHallSearchQuery) {
    const conditions: SQL<unknown>[] = [
      this.visibleVenueCondition(),
      isNull(venueHalls.archivedAt),
      sql`${venueHalls.duplicateOfHallId} IS NULL AND ${venueHalls.duplicateOfLabel} IS NULL`,
    ];
    if (query.q) {
      const escaped = query.q.replace(/[\\%_]/g, "\\$&");
      const pattern = `%${escaped}%`;
      conditions.push(
        or(
          ilike(venueHalls.name, pattern),
          ilike(venues.name, pattern),
          ilike(venues.city, pattern),
        )!,
      );
    }
    if (query.minTheatre !== undefined) {
      conditions.push(gte(venueHalls.theatre, query.minTheatre));
    }
    if (query.minArea !== undefined) {
      conditions.push(
        sql`coalesce(${venueHalls.areaSqFt}, ${venueHalls.lengthFt} * ${venueHalls.widthFt}) >= ${query.minArea}`,
      );
    }
    if (query.minHeight !== undefined) {
      conditions.push(gte(venueHalls.heightFt, query.minHeight));
    }
    const where = and(...conditions);
    const [totalRow] = await this.database
      .select({ total: count() })
      .from(venueHalls)
      .innerJoin(venues, eq(venues.id, venueHalls.venueId))
      .where(where);
    const items = await this.database
      .select({
        id: venueHalls.id,
        hallKey: venueHalls.hallKey,
        name: venueHalls.name,
        level: venueHalls.level,
        lengthFt: venueHalls.lengthFt,
        widthFt: venueHalls.widthFt,
        heightFt: venueHalls.heightFt,
        areaSqFt: venueHalls.areaSqFt,
        theatre: venueHalls.theatre,
        classroom: venueHalls.classroom,
        banquet: venueHalls.banquet,
        ushape: venueHalls.ushape,
        boardroom: venueHalls.boardroom,
        conference: venueHalls.conference,
        cluster: venueHalls.cluster,
        reception: venueHalls.reception,
        divisibilityNote: venueHalls.divisibilityNote,
        spaceType: venueHalls.spaceType,
        verificationKind: venueHalls.verificationKind,
        isCventRecord: venueHalls.isCventRecord,
        cventCrosscheck: venueHalls.cventCrosscheck,
        cventDisagreedFields: venueHalls.cventDisagreedFields,
        cventProvisionalReplacements: venueHalls.cventProvisionalReplacements,
        manuallyEdited: venueHalls.manuallyEdited,
        photoUrl: venueHalls.photoUrl,
        photoLicenseStatus: venueHalls.photoLicenseStatus,
        venueId: venues.id,
        venueName: venues.name,
        venueCity: venues.city,
      })
      .from(venueHalls)
      .innerJoin(venues, eq(venues.id, venueHalls.venueId))
      .where(where)
      .orderBy(
        sql`${venueHalls.theatre} desc nulls last`,
        asc(venueHalls.name),
        asc(venueHalls.id),
      )
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    return {
      items,
      total: totalRow?.total ?? 0,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.ceil((totalRow?.total ?? 0) / query.pageSize),
    };
  }
}
