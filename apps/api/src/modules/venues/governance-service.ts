import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  type AdminVenueHallInput,
  type AdminVenueHallPatch,
  type AdminVenueInput,
  type AdminVenuePatch,
  venueIqCventDatasetSchema,
  type VenueCsvImportPreviewInput,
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

  listVenueManagement(search?: string) {
    return this.repository.listVenueManagement(search);
  }

  findVenueManagement(venueId: string) {
    return this.repository.findVenueManagement(venueId);
  }

  createVenue(actorId: string, input: AdminVenueInput) {
    return this.repository.createVenue(actorId, input);
  }

  updateVenue(actorId: string, venueId: string, input: AdminVenuePatch) {
    return this.repository.updateVenue(actorId, venueId, input);
  }

  createVenueHall(
    actorId: string,
    venueId: string,
    input: AdminVenueHallInput,
  ) {
    return this.repository.createVenueHall(actorId, venueId, input);
  }

  updateVenueHall(actorId: string, hallId: string, input: AdminVenueHallPatch) {
    return this.repository.updateVenueHall(actorId, hallId, input);
  }

  archiveVenueHall(actorId: string, hallId: string) {
    return this.repository.archiveVenueHall(actorId, hallId);
  }

  restoreVenueHall(actorId: string, hallId: string) {
    return this.repository.restoreVenueHall(actorId, hallId);
  }

  venueOverview() {
    return this.repository.venueOverview();
  }

  exportCventAudit() {
    return this.repository.exportCventAudit();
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

  previewCsvImport(actorId: string, input: VenueCsvImportPreviewInput) {
    return this.repository.previewCsvImport(actorId, input);
  }

  listCsvImportBatches(actorId: string) {
    return this.repository.listCsvImportBatches(actorId);
  }

  applyCsvImport(actorId: string, batchId: string) {
    return this.repository.applyCsvImport(actorId, batchId);
  }

  undoCsvImport(actorId: string, batchId: string) {
    return this.repository.undoCsvImport(actorId, batchId);
  }
}
