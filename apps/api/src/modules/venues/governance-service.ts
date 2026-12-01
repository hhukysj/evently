import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  venueIqCventDatasetSchema,
  type VenueClaimReviewInput,
  type VenueGovernanceInput,
} from "@evently/shared";
import type { PostgresVenueGovernanceRepository } from "./governance.js";

const cventDatasetPath = fileURLToPath(
  new URL("../../../seed-data/venueiq/cvent_venue_data.json", import.meta.url),
);

export class VenueGovernanceService {
  constructor(private readonly repository: PostgresVenueGovernanceRepository) {}

  listClaims() {
    return this.repository.listClaims();
  }

  reviewClaim(actorId: string, claimId: string, input: VenueClaimReviewInput) {
    return this.repository.reviewClaim(actorId, claimId, input);
  }

  listVenues() {
    return this.repository.listVenues();
  }

  updateGovernance(
    actorId: string,
    venueId: string,
    input: VenueGovernanceInput,
  ) {
    return this.repository.updateGovernance(actorId, venueId, input);
  }

  async previewCvent(actorId: string) {
    const text = await readFile(cventDatasetPath, "utf8");
    const dataset = venueIqCventDatasetSchema.parse(
      JSON.parse(text) as unknown,
    );
    return this.repository.createCventPreview(actorId, dataset);
  }

  applyCvent(actorId: string, runId: string) {
    return this.repository.applyCventPreview(actorId, runId);
  }
}
