import {
  publicHallListResponseSchema,
  publicVenueCitiesResponseSchema,
  publicVenueCompareResponseSchema,
  publicVenueDetailSchema,
  publicVenueListResponseSchema,
  type PublicHallListResponse,
  type PublicVenueCitiesResponse,
  type PublicVenueCompareResponse,
  type PublicVenueDetail,
  type PublicVenueListResponse,
} from "@evently/shared";

export class VenueApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "VenueApiError";
  }
}

async function readData<T>(
  response: Response,
  schema: { parse(value: unknown): T },
): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "object" &&
      body.error !== null &&
      "message" in body.error &&
      typeof body.error.message === "string"
    ) {
      throw new VenueApiError(body.error.message, response.status);
    }
    throw new VenueApiError(
      "Unable to load venue information.",
      response.status,
    );
  }
  if (typeof body !== "object" || body === null || !("data" in body)) {
    throw new VenueApiError("The venue response was invalid.", response.status);
  }
  try {
    return schema.parse(body.data);
  } catch {
    throw new VenueApiError("The venue response was invalid.", response.status);
  }
}

export async function listVenues(
  query: URLSearchParams,
  signal?: AbortSignal,
): Promise<PublicVenueListResponse> {
  const suffix = query.size ? `?${query.toString()}` : "";
  const response = await fetch(`/api/v1/venues${suffix}`, {
    headers: { Accept: "application/json" },
    signal,
  });
  return readData(response, publicVenueListResponseSchema);
}

export async function getVenue(
  id: string,
  signal?: AbortSignal,
): Promise<PublicVenueDetail> {
  const response = await fetch(`/api/v1/venues/${encodeURIComponent(id)}`, {
    headers: { Accept: "application/json" },
    signal,
  });
  const result = await readData(response, {
    parse(value: unknown) {
      if (typeof value !== "object" || value === null || !("venue" in value)) {
        throw new Error("Missing venue detail");
      }
      return { venue: publicVenueDetailSchema.parse(value.venue) };
    },
  });
  return result.venue;
}

export async function listVenueCities(
  signal?: AbortSignal,
): Promise<PublicVenueCitiesResponse> {
  const response = await fetch("/api/v1/venues/cities", {
    headers: { Accept: "application/json" },
    signal,
  });
  return readData(response, publicVenueCitiesResponseSchema);
}

export async function compareVenues(
  ids: readonly string[],
  signal?: AbortSignal,
): Promise<PublicVenueCompareResponse> {
  const query = new URLSearchParams({ ids: ids.join(",") });
  const response = await fetch(`/api/v1/venues/compare?${query}`, {
    headers: { Accept: "application/json" },
    signal,
  });
  return readData(response, publicVenueCompareResponseSchema);
}

export async function listHalls(
  query: URLSearchParams,
  signal?: AbortSignal,
): Promise<PublicHallListResponse> {
  const suffix = query.size ? `?${query.toString()}` : "";
  const response = await fetch(`/api/v1/halls${suffix}`, {
    headers: { Accept: "application/json" },
    signal,
  });
  return readData(response, publicHallListResponseSchema);
}
