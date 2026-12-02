import type {
  PublicHallListResponse,
  PublicVenueCard,
  PublicVenueCitiesResponse,
  PublicVenueCompareResponse,
  PublicVenueDetail,
  PublicVenueListResponse,
  VenueCompareQuery,
  VenueHallSearchQuery,
  VenueSearchQuery,
} from "@evently/shared";
import {
  publicHallListResponseSchema,
  publicVenueCompareResponseSchema,
  publicVenueDetailSchema,
  publicVenueListResponseSchema,
} from "@evently/shared";
import type { PostgresVenueRepository, PublicVenueRow } from "./repository.js";

type VenueDetailRow = NonNullable<
  Awaited<ReturnType<PostgresVenueRepository["findPublic"]>>
>;
type VenueHallRow = VenueDetailRow["halls"][number];

function safePhotoUrl(
  url: string | null,
  licenseStatus: string,
): string | null {
  if (!url || licenseStatus !== "approved") return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function positiveOrUnknown(value: number | null): number | null {
  return value === null || value === 0 ? null : value;
}

function cardDto(row: PublicVenueRow): PublicVenueCard {
  const eventCapacityValue = positiveOrUnknown(row.maxEventCapacity);
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    area: row.area,
    category: row.category,
    guestRooms:
      row.roomDataSource === "adjacent"
        ? null
        : positiveOrUnknown(row.guestRooms),
    adjacentHotelRooms: positiveOrUnknown(row.adjacentHotelRooms),
    indicativeRateInr: row.indicativeRateInr,
    eventCapacity: {
      value: eventCapacityValue,
      status:
        eventCapacityValue === null
          ? "on_request"
          : row.capacityVerified
            ? "verified"
            : "indicative",
      scope: "venue_total",
    },
    hasBreakoutRooms: row.hasBreakoutRooms,
    hasOutdoorSpace: row.hasOutdoorSpace,
    hallCount: row.hallCount,
    dataConfidence: row.dataConfidence,
    isSample: row.isSample,
    photoUrl: safePhotoUrl(row.photoUrl, row.photoLicenseStatus),
    venueSummary: row.venueSummary,
    needsVenueConfirmation: true,
  };
}

function hallDto(row: VenueHallRow) {
  const capacities = {
    theatre: positiveOrUnknown(row.theatre),
    classroom: positiveOrUnknown(row.classroom),
    banquet: positiveOrUnknown(row.banquet),
    ushape: positiveOrUnknown(row.ushape),
    boardroom: positiveOrUnknown(row.boardroom),
    conference: positiveOrUnknown(row.conference),
    cluster: positiveOrUnknown(row.cluster),
    reception: positiveOrUnknown(row.reception),
  };
  return {
    id: row.id,
    hallKey: row.hallKey,
    name: row.name,
    level: row.level,
    dimensions: {
      lengthFt: positiveOrUnknown(row.lengthFt),
      widthFt: positiveOrUnknown(row.widthFt),
      heightFt: positiveOrUnknown(row.heightFt),
      areaSqFt: positiveOrUnknown(row.areaSqFt),
    },
    capacities,
    divisibilityNote: row.divisibilityNote,
    spaceType: row.spaceType,
    hasPublishedCapacity: Object.values(capacities).some(
      (capacity) => capacity !== null,
    ),
    needsVenueConfirmation: true as const,
    photoUrl: safePhotoUrl(row.photoUrl, row.photoLicenseStatus),
  };
}

function detailDto(row: VenueDetailRow): PublicVenueDetail {
  const { halls, ...venue } = row;
  return {
    ...cardDto(venue),
    halls: halls.map(hallDto),
  };
}

export class VenueService {
  constructor(private readonly repository: PostgresVenueRepository) {}

  async list(query: VenueSearchQuery): Promise<PublicVenueListResponse> {
    const result = await this.repository.listPublic(query);
    return publicVenueListResponseSchema.parse({
      items: result.items.map(cardDto),
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
      totalPages: result.totalPages,
      stats: result.stats,
    });
  }

  async find(id: string): Promise<PublicVenueDetail | undefined> {
    const venue = await this.repository.findPublic(id);
    return venue ? publicVenueDetailSchema.parse(detailDto(venue)) : undefined;
  }

  async cities(): Promise<PublicVenueCitiesResponse> {
    return { cities: await this.repository.listCities() };
  }

  async compare(
    query: VenueCompareQuery,
  ): Promise<PublicVenueCompareResponse | undefined> {
    const venues = await this.repository.compare(query.ids);
    if (venues.length !== query.ids.length) return undefined;
    return publicVenueCompareResponseSchema.parse({
      items: venues.map((venue) => detailDto(venue)),
    });
  }

  async halls(query: VenueHallSearchQuery): Promise<PublicHallListResponse> {
    const result = await this.repository.listHalls(query);
    return publicHallListResponseSchema.parse({
      items: result.items.map((row) => ({
        ...hallDto(row),
        venue: { id: row.venueId, name: row.venueName, city: row.venueCity },
      })),
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
      totalPages: result.totalPages,
    });
  }
}
