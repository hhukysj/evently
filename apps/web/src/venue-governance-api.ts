import {
  adminVenueClaimDtoSchema,
  adminVenueDtoSchema,
  cventImportPreviewDtoSchema,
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
  const [claimsData, venuesData] = await Promise.all([
    request("/api/v1/admin/venue-claims"),
    request("/api/v1/admin/venues"),
  ]);
  if (
    !record(claimsData) ||
    !Array.isArray(claimsData.claims) ||
    !record(venuesData) ||
    !Array.isArray(venuesData.venues)
  ) {
    throw new VenueGovernanceApiError("The governance queue was invalid.");
  }
  return {
    claims: claimsData.claims.map((claim) =>
      adminVenueClaimDtoSchema.parse(claim),
    ),
    venues: venuesData.venues.map((venue) => adminVenueDtoSchema.parse(venue)),
  };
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
