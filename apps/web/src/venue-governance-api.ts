import {
  adminVenueHallDtoSchema,
  adminVenueManagementDtoSchema,
  adminVenueOverviewDtoSchema,
  type AdminVenueHallInput,
  type AdminVenueHallPatch,
  type AdminVenueInput,
  type AdminVenuePatch,
  adminVenueClaimDtoSchema,
  adminVenueDtoSchema,
  cventImportPreviewDtoSchema,
  venueCsvImportPreviewDtoSchema,
  type VenueClaimReviewInput,
  type VenueGovernanceInput,
} from "@evently/shared";

export class VenueGovernanceApiError extends Error {}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function request(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(path, { credentials: "same-origin", ...init });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = record(payload) && record(payload.error) ? payload.error : {};
    throw new VenueGovernanceApiError(
      typeof error.message === "string"
        ? error.message
        : "The request could not be completed.",
    );
  }
  if (!record(payload) || !("data" in payload)) {
    throw new VenueGovernanceApiError("The server response was invalid.");
  }
  return payload.data;
}

async function csrfHeaders() {
  const data = await request("/api/v1/auth/csrf");
  if (!record(data) || typeof data.csrfToken !== "string") {
    throw new VenueGovernanceApiError("Could not prepare a secure request.");
  }
  return {
    "Content-Type": "application/json",
    "X-CSRF-Token": data.csrfToken,
  };
}

export async function loadVenueGovernance() {
  const [claimsData, venuesData, overviewData] = await Promise.all([
    request("/api/v1/admin/venue-claims"),
    request("/api/v1/admin/venues/manage"),
    request("/api/v1/admin/venues/overview"),
  ]);
  if (
    !record(claimsData) ||
    !Array.isArray(claimsData.claims) ||
    !record(venuesData) ||
    !Array.isArray(venuesData.venues) ||
    !record(overviewData)
  ) {
    throw new VenueGovernanceApiError("The governance queue was invalid.");
  }
  return {
    claims: claimsData.claims.map((claim) =>
      adminVenueClaimDtoSchema.parse(claim),
    ),
    venues: venuesData.venues.map((venue) =>
      adminVenueManagementDtoSchema.parse(venue),
    ),
    overview: adminVenueOverviewDtoSchema.parse(overviewData),
  };
}

async function venueMutation<T>(
  path: string,
  method: "POST" | "PATCH",
  input: unknown,
  key: "venue" | "hall",
  schema: { parse(value: unknown): T },
): Promise<T> {
  const data = await request(path, {
    method,
    headers: await csrfHeaders(),
    body: JSON.stringify(input),
  });
  if (!record(data) || !(key in data)) {
    throw new VenueGovernanceApiError(`The saved ${key} response was invalid.`);
  }
  return schema.parse(data[key]);
}

export function createAdminVenue(input: AdminVenueInput) {
  return venueMutation(
    "/api/v1/admin/venues",
    "POST",
    input,
    "venue",
    adminVenueManagementDtoSchema,
  );
}

export function updateAdminVenue(id: string, input: AdminVenuePatch) {
  return venueMutation(
    `/api/v1/admin/venues/${encodeURIComponent(id)}`,
    "PATCH",
    input,
    "venue",
    adminVenueManagementDtoSchema,
  );
}

export function createAdminVenueHall(
  venueId: string,
  input: AdminVenueHallInput,
) {
  return venueMutation(
    `/api/v1/admin/venues/${encodeURIComponent(venueId)}/halls`,
    "POST",
    input,
    "hall",
    adminVenueHallDtoSchema,
  );
}

export function updateAdminVenueHall(id: string, input: AdminVenueHallPatch) {
  return venueMutation(
    `/api/v1/admin/halls/${encodeURIComponent(id)}`,
    "PATCH",
    input,
    "hall",
    adminVenueHallDtoSchema,
  );
}

export async function archiveAdminVenueHall(id: string) {
  const data = await request(`/api/v1/admin/halls/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: await csrfHeaders(),
  });
  if (!record(data) || !record(data.hall)) {
    throw new VenueGovernanceApiError(
      "The archived hall response was invalid.",
    );
  }
  return adminVenueHallDtoSchema.parse(data.hall);
}

export async function restoreAdminVenueHall(id: string) {
  const data = await request(
    `/api/v1/admin/halls/${encodeURIComponent(id)}/restore`,
    {
      method: "POST",
      headers: await csrfHeaders(),
      body: JSON.stringify({}),
    },
  );
  if (!record(data) || !record(data.hall)) {
    throw new VenueGovernanceApiError(
      "The restored hall response was invalid.",
    );
  }
  return adminVenueHallDtoSchema.parse(data.hall);
}

export async function reviewVenueClaim(
  id: string,
  input: VenueClaimReviewInput,
) {
  const data = await request(
    `/api/v1/admin/venue-claims/${encodeURIComponent(id)}/review`,
    {
      method: "POST",
      headers: await csrfHeaders(),
      body: JSON.stringify(input),
    },
  );
  if (!record(data) || !record(data.claim)) {
    throw new VenueGovernanceApiError("The reviewed claim was invalid.");
  }
  return adminVenueClaimDtoSchema.parse(data.claim);
}

export async function updateVenueGovernance(
  id: string,
  input: VenueGovernanceInput,
) {
  const data = await request(
    `/api/v1/admin/venues/${encodeURIComponent(id)}/governance`,
    {
      method: "PATCH",
      headers: await csrfHeaders(),
      body: JSON.stringify(input),
    },
  );
  if (!record(data) || !record(data.venue)) {
    throw new VenueGovernanceApiError("The updated venue was invalid.");
  }
  return adminVenueDtoSchema.parse(data.venue);
}

export async function previewCventImport() {
  const data = await request("/api/v1/admin/cvent-import/preview", {
    method: "POST",
    headers: await csrfHeaders(),
    body: "{}",
  });
  if (!record(data) || !record(data.preview)) {
    throw new VenueGovernanceApiError("The Cvent preview was invalid.");
  }
  return cventImportPreviewDtoSchema.parse(data.preview);
}

export async function applyCventImport(id: string) {
  const data = await request("/api/v1/admin/cvent-import/apply", {
    method: "POST",
    headers: await csrfHeaders(),
    body: JSON.stringify({ id }),
  });
  if (!record(data) || !record(data.importRun)) {
    throw new VenueGovernanceApiError("The Cvent import response was invalid.");
  }
  return cventImportPreviewDtoSchema.parse(data.importRun);
}

export async function previewCsvVenueImport(fileName: string, csvText: string) {
  const data = await request("/api/v1/admin/csv-import/preview", {
    method: "POST",
    headers: await csrfHeaders(),
    body: JSON.stringify({ fileName, csvText }),
  });
  if (!record(data) || !record(data.preview)) {
    throw new VenueGovernanceApiError("The CSV preview response was invalid.");
  }
  return venueCsvImportPreviewDtoSchema.parse(data.preview);
}

export async function applyCsvVenueImport(id: string) {
  const data = await request("/api/v1/admin/csv-import/apply", {
    method: "POST",
    headers: await csrfHeaders(),
    body: JSON.stringify({ id }),
  });
  if (!record(data) || !record(data.batch)) {
    throw new VenueGovernanceApiError("The CSV import response was invalid.");
  }
  return venueCsvImportPreviewDtoSchema.parse(data.batch);
}

export async function undoCsvVenueImport(id: string) {
  const data = await request(
    `/api/v1/admin/csv-import/${encodeURIComponent(id)}/undo`,
    {
      method: "POST",
      headers: await csrfHeaders(),
      body: "{}",
    },
  );
  if (!record(data) || !record(data.batch)) {
    throw new VenueGovernanceApiError("The CSV undo response was invalid.");
  }
  return venueCsvImportPreviewDtoSchema.parse(data.batch);
}

export async function listCsvVenueImportBatches() {
  const data = await request("/api/v1/admin/csv-import/batches");
  if (!record(data) || !Array.isArray(data.batches)) {
    throw new VenueGovernanceApiError("The CSV import batch list was invalid.");
  }
  return data.batches.map((batch) =>
    venueCsvImportPreviewDtoSchema.parse(batch),
  );
}
