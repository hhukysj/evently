import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import argon2 from "argon2";
import type { Client } from "pg";
import {
  transformVenueIqDataset,
  transformVenueIqDemoSeed,
  venueIqCventDatasetSchema,
  venueIqDemoSeedSchema,
  venueIqRawDatasetSchema,
  type VenueIqNormalizedVenue,
} from "@evently/shared";

export const venueIqSampleSetKey = "venueiq_demo_supplier_catalog_v14_20261120";
const defaultVenueIqDataDirectory = fileURLToPath(
  new URL("../../../seed-data/venueiq/", import.meta.url),
);

export interface VenueIqSeedSummary {
  venues: { inserted: number; updated: number };
  halls: { inserted: number; updated: number };
  sampleProfiles: { inserted: number; updated: number };
  sampleListings: { inserted: number; updated: number };
  sourceCounts: { venues: number; halls: number; sampleSuppliers: number };
}

function parseCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === '"') {
      if (quoted && source[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && source[index + 1] === "\n") index += 1;
      row.push(value);
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      value = "";
    } else {
      value += character;
    }
  }
  if (quoted)
    throw new Error("VenueIQ hall CSV has an unterminated quoted field.");
  row.push(value);
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  return rows;
}

function verificationKind(venue: VenueIqNormalizedVenue, index: number) {
  const hall = venue.halls[index];
  if (!hall) return null;
  if (hall.provenance.provisionalReplacementFields.length > 0) {
    return "cvent_provisional";
  }
  if (hall.raw.cventRecord) return "cvent_secondary";
  const label = hall.provenance.verificationLabel?.toLowerCase() ?? "";
  if (label.includes("pending")) return "official_schedule_pending";
  if (label || hall.provenance.sourceUrl) return "official_chart";
  return null;
}

function venueValues(venue: VenueIqNormalizedVenue) {
  if (venue.category === "unclassified") {
    throw new Error(
      `Venue ${venue.legacyVenueIqId} has an unsupported category.`,
    );
  }
  const cvent = venue.raw.cvent;
  return [
    venue.legacyVenueIqId,
    venue.name,
    venue.city,
    venue.area ?? "",
    venue.category,
    venue.guestRooms,
    venue.roomDataSource,
    venue.adjacentHotelRooms,
    venue.eventCapacity.normalizedValue ?? 0,
    venue.eventCapacity.hasVerifiedCapacity,
    venue.provenance.capacityNote,
    venue.rate.amountInr,
    venue.hasBreakoutRooms,
    venue.hasOutdoorSpace,
    venue.provenance.venueNote,
    null,
    null,
    "unreviewed",
    venue.provenance.sourceStatusLabel,
    venue.provenance.venueSourceUrl,
    venue.provenance.roomSourceUrl,
    venue.provenance.roomSourceNote,
    venue.hasVerifiedRoomCount,
    venue.provenance.capacitySourceUrl,
    venue.dataConfidence,
    venue.provenance.cventSourceUrl,
    venue.provenance.cventRetrievedOn,
    cvent?.rooms ?? null,
    cvent?.meetingSpaceSqFt ?? null,
    cvent?.meetingRooms ?? null,
    cvent?.largestRoomSqFt ?? null,
    venue.provenance.cventNote,
    venue.dataQuality.roomsConflict,
    venue.dataQuality.meetingSpaceInconsistent,
    venue.dataQuality.roomSourceIssue,
    false,
    null,
    true,
    "visible",
    JSON.stringify({ normalized: venue, sourceRecord: venue.raw }),
  ];
}

async function upsertVenue(client: Client, venue: VenueIqNormalizedVenue) {
  const prior = await client.query<{ id: string }>(
    "SELECT id FROM venues WHERE legacy_venueiq_id = $1 FOR UPDATE",
    [venue.legacyVenueIqId],
  );
  const columns = [
    "legacy_venueiq_id",
    "name",
    "city",
    "area",
    "category",
    "guest_rooms",
    "room_data_source",
    "adjacent_hotel_rooms",
    "max_event_capacity",
    "capacity_verified",
    "capacity_note",
    "indicative_rate_inr",
    "has_breakout_rooms",
    "has_outdoor_space",
    "venue_summary",
    "photo_url",
    "photo_source_domain",
    "photo_license_status",
    "source_status_label",
    "source_url",
    "rooms_source_url",
    "rooms_source_note",
    "rooms_verified",
    "capacity_source_url",
    "data_confidence",
    "cvent_url",
    "cvent_retrieved_on",
    "cvent_rooms",
    "cvent_meeting_space_sqft",
    "cvent_meeting_rooms",
    "cvent_largest_room_sqft",
    "cvent_note",
    "cvent_rooms_conflict",
    "cvent_meeting_space_inconsistent",
    "room_source_issue",
    "is_sample",
    "sample_set_key",
    "is_published",
    "moderation_status",
    "source_record",
  ];
  const values = venueValues(venue);
  const parameters = values.map((_, index) => `$${index + 1}`).join(", ");
  const updates = columns
    .slice(1)
    .map((column) => `"${column}" = EXCLUDED."${column}"`)
    .join(", ");
  await client.query(
    `INSERT INTO venues (${columns.map((column) => `"${column}"`).join(", ")}) VALUES (${parameters}) ON CONFLICT (legacy_venueiq_id) DO UPDATE SET ${updates}, "updated_at" = now()`,
    values,
  );
  const result = await client.query<{ id: string }>(
    "SELECT id FROM venues WHERE legacy_venueiq_id = $1",
    [venue.legacyVenueIqId],
  );
  const id = result.rows[0]?.id;
  if (!id) throw new Error(`Could not resolve venue ${venue.legacyVenueIqId}.`);
  return { id, inserted: prior.rowCount === 0 };
}

async function upsertHall(
  client: Client,
  venueId: string,
  venue: VenueIqNormalizedVenue,
  index: number,
) {
  const hall = venue.halls[index];
  if (!hall) throw new Error("VenueIQ hall source index is invalid.");
  const prior = await client.query<{ id: string }>(
    "SELECT id FROM venue_halls WHERE hall_key = $1 FOR UPDATE",
    [hall.hallKey],
  );
  const columns = [
    "venue_id",
    "hall_key",
    "name",
    "length_ft",
    "width_ft",
    "height_ft",
    "area_sqft",
    "theatre",
    "classroom",
    "banquet",
    "ushape",
    "boardroom",
    "conference",
    "cluster",
    "reception",
    "level",
    "divisibility_note",
    "space_type",
    "verification_kind",
    "verification_label",
    "hall_source_url",
    "source_system",
    "cvent_crosscheck_url",
    "photo_url",
    "photo_license_status",
    "verified_at",
    "is_cvent_record",
    "manually_edited",
    "cvent_disagreed_fields",
    "cvent_fallback_fields",
    "cvent_provisional_replacements",
    "cvent_crosscheck",
    "duplicate_of_label",
    "source_anomaly",
    "dimension_note",
    "data_quality_note",
    "is_sample",
    "sample_set_key",
    "source_record",
  ];
  const spaceType =
    hall.spaceCategory === "outdoor_flexible"
      ? "outdoor_flexible"
      : hall.spaceCategory === "primary_hall"
        ? "hall"
        : "prefunction_not_independent";
  const values = [
    venueId,
    hall.hallKey,
    hall.name,
    hall.dimensions.lengthFt,
    hall.dimensions.widthFt,
    hall.dimensions.heightFt,
    hall.dimensions.areaSqFt,
    hall.capacities.theatre,
    hall.capacities.classroom,
    hall.capacities.banquet,
    hall.capacities.ushape,
    hall.capacities.boardroom,
    hall.capacities.conference,
    hall.capacities.cluster,
    hall.capacities.reception,
    hall.raw.level ?? null,
    hall.divisibilityNote,
    spaceType,
    verificationKind(venue, index),
    hall.provenance.verificationLabel,
    hall.provenance.sourceUrl,
    hall.provenance.sourceSystem,
    hall.provenance.cventCrosscheckUrl,
    null,
    "unreviewed",
    hall.raw.verifiedAt ?? null,
    hall.raw.cventRecord ?? false,
    false,
    hall.provenance.discrepancies,
    hall.provenance.fallbackFields,
    hall.provenance.provisionalReplacementFields,
    hall.raw.cventCrosscheck == null
      ? null
      : JSON.stringify(hall.raw.cventCrosscheck),
    hall.duplicateOf,
    hall.raw.sourceAnomaly ?? null,
    hall.raw.dimensionNote ?? null,
    hall.raw.dataQualityNote ?? null,
    false,
    null,
    JSON.stringify({ normalized: hall, sourceRecord: hall.raw }),
  ];
  const parameters = values.map((_, i) => `$${i + 1}`).join(", ");
  const updates = columns
    .slice(1)
    .map((column) => `"${column}" = EXCLUDED."${column}"`)
    .join(", ");
  await client.query(
    `INSERT INTO venue_halls (${columns.map((column) => `"${column}"`).join(", ")}) VALUES (${parameters}) ON CONFLICT (hall_key) DO UPDATE SET ${updates}, "updated_at" = now()`,
    values,
  );
  return { inserted: prior.rowCount === 0 };
}

const sampleCategory = (label: string) => {
  const category = label.toLowerCase();
  if (category.includes("photo")) return "photography_video";
  if (category.includes("cater")) return "catering_food";
  if (category.includes("decor")) return "venues_decor";
  if (category.includes("planner")) return "planning_coordination";
  if (category.includes("dj") || category.includes("entertain"))
    return "entertainment_performers";
  if (category.includes("production") || category.includes("av"))
    return "production_rentals";
  return "other_event_services";
};

function sampleSlug(value: string) {
  return `venueiq-${value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;
}

async function upsertSampleVendor(
  client: Client,
  vendor: ReturnType<typeof transformVenueIqDemoSeed>[number],
  summary: VenueIqSeedSummary,
) {
  const email = `venueiq-demo+${vendor.sourceId.toLowerCase()}@example.invalid`;
  let user = await client.query<{ id: string }>(
    "SELECT id FROM users WHERE lower(email) = lower($1)",
    [email],
  );
  if (!user.rows[0]) {
    const randomHash = await argon2.hash(randomBytes(32).toString("base64url"));
    user = await client.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role, status, email_verified_at)
       VALUES ($1, $2, 'professional', 'active', NULL)
       ON CONFLICT DO NOTHING RETURNING id`,
      [email, randomHash],
    );
    if (!user.rows[0]) {
      user = await client.query<{ id: string }>(
        "SELECT id FROM users WHERE lower(email) = lower($1)",
        [email],
      );
    }
  }
  const userId = user.rows[0]?.id;
  if (!userId)
    throw new Error(`Could not resolve sample account ${vendor.sourceId}.`);

  const pendingApplication = await client.query<{ id: string }>(
    "SELECT id FROM provider_applications WHERE user_id = $1 AND status = 'pending' ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
    [userId],
  );
  if (pendingApplication.rows[0]) {
    await client.query(
      `UPDATE provider_applications SET display_name = $2, description = $3,
        city = $4, region = NULL, country = 'India', updated_at = now() WHERE id = $1`,
      [
        pendingApplication.rows[0].id,
        vendor.name,
        (vendor.raw.description ?? "Fictional sample supplier profile.").slice(
          0,
          1200,
        ),
        vendor.city,
      ],
    );
  } else {
    await client.query(
      `INSERT INTO provider_applications
         (user_id, display_name, description, city, region, country, status)
       VALUES ($1, $2, $3, $4, NULL, 'India', 'pending')`,
      [
        userId,
        vendor.name,
        (vendor.raw.description ?? "Fictional sample supplier profile.").slice(
          0,
          1200,
        ),
        vendor.city,
      ],
    );
  }
  const slug = sampleSlug(vendor.sourceId);
  const profileBefore = await client.query<{ id: string }>(
    "SELECT id FROM professional_profiles WHERE slug = $1 FOR UPDATE",
    [slug],
  );
  await client.query(
    `INSERT INTO professional_profiles
       (user_id, display_name, slug, headline, bio, tagline, specialties, service_areas,
        website_url, price_note, is_sample, sample_set_key, city, region, country, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULL, $9, true, $10, $11, $12, 'India', 'draft')
     ON CONFLICT (slug) DO UPDATE SET
       user_id = EXCLUDED.user_id, display_name = EXCLUDED.display_name,
       headline = EXCLUDED.headline, bio = EXCLUDED.bio, tagline = EXCLUDED.tagline,
       specialties = EXCLUDED.specialties, service_areas = EXCLUDED.service_areas,
       price_note = EXCLUDED.price_note, is_sample = true, sample_set_key = EXCLUDED.sample_set_key,
       city = EXCLUDED.city, region = EXCLUDED.region, status = 'draft', updated_at = now()`,
    [
      userId,
      vendor.name,
      slug,
      vendor.raw.tagline ?? null,
      `${(vendor.raw.description ?? "Fictional sample supplier profile.").slice(0, 1_100)}\n\nFictional sample. Not a real supplier offer.`,
      vendor.raw.tagline ?? null,
      typeof vendor.raw.specialties === "string"
        ? vendor.raw.specialties.split(",").map((item) => item.trim())
        : [],
      typeof vendor.raw.serviceAreas === "string"
        ? vendor.raw.serviceAreas.split(",").map((item) => item.trim())
        : [],
      "Illustrative source estimate only; no quotation is offered.",
      venueIqSampleSetKey,
      vendor.city,
      vendor.raw.region ?? null,
    ],
  );
  const profile = await client.query<{ id: string }>(
    "SELECT id FROM professional_profiles WHERE slug = $1",
    [slug],
  );
  const profileId = profile.rows[0]?.id;
  if (!profileId)
    throw new Error(`Could not resolve sample profile ${vendor.sourceId}.`);
  summary.sampleProfiles[
    profileBefore.rowCount === 0 ? "inserted" : "updated"
  ] += 1;

  for (const service of vendor.raw.services ?? []) {
    const title = String(service.name).slice(0, 120);
    const listingDescription = `${String(service.description ?? "Fictional demonstration service.").slice(0, 1_050)}\n\nSample only. Illustrative source pricing is not a quotation.`;
    const existing = await client.query<{ id: string }>(
      "SELECT id FROM service_listings WHERE professional_profile_id = $1 AND title = $2 ORDER BY id LIMIT 1 FOR UPDATE",
      [profileId, title],
    );
    if (!existing.rows[0])
      await client.query(
        `INSERT INTO service_listings
       (professional_profile_id, category_slug, title, description, city, region,
        pricing_method, price_amount_paise, price_unit, is_sample, sample_set_key,
        publication_status, moderation_status)
       VALUES ($1, $2, $3, $4, $5, NULL, 'quote_only', NULL, $6, true, $7, 'draft', 'visible')
       ON CONFLICT DO NOTHING`,
        [
          profileId,
          sampleCategory(vendor.categoryLabel),
          title,
          listingDescription,
          vendor.city,
          String(service.unit ?? "event").slice(0, 80),
          venueIqSampleSetKey,
        ],
      );
    if (existing.rows[0]) {
      await client.query(
        `UPDATE service_listings SET category_slug = $2, description = $3, city = $4,
          price_unit = $5, is_sample = true, sample_set_key = $6, pricing_method = 'quote_only',
          price_amount_paise = NULL, publication_status = 'draft', moderation_status = 'visible',
          updated_at = now() WHERE id = $1`,
        [
          existing.rows[0].id,
          sampleCategory(vendor.categoryLabel),
          listingDescription,
          vendor.city,
          String(service.unit ?? "event").slice(0, 80),
          venueIqSampleSetKey,
        ],
      );
      summary.sampleListings.updated += 1;
    } else {
      summary.sampleListings.inserted += 1;
    }
  }
}

export async function seedVenueIqDatabase(
  client: Client,
  dataDirectory = defaultVenueIqDataDirectory,
): Promise<VenueIqSeedSummary> {
  const [venuesText, hallsCsv, cventText, demoText] = await Promise.all([
    readFile(resolve(dataDirectory, "hotels_with_halls.json"), "utf8"),
    readFile(resolve(dataDirectory, "halls_flat.csv"), "utf8"),
    readFile(resolve(dataDirectory, "cvent_venue_data.json"), "utf8"),
    readFile(resolve(dataDirectory, "vendor_demo_seed.json"), "utf8"),
  ]);
  const raw = venueIqRawDatasetSchema.parse(JSON.parse(venuesText) as unknown);
  const cvent = venueIqCventDatasetSchema.parse(
    JSON.parse(cventText) as unknown,
  );
  const demoSeed = venueIqDemoSeedSchema.parse(JSON.parse(demoText) as unknown);
  const csvRows = parseCsv(hallsCsv);
  const headers = csvRows[0] ?? [];
  const hotelIndex = headers.indexOf("hotel_id");
  const hallIndex = headers.indexOf("hall");
  if (hotelIndex < 0 || hallIndex < 0 || csvRows.length !== 379) {
    throw new Error(
      "VenueIQ flat hall source did not match the reviewed 378-row input.",
    );
  }
  const rawHallCounts = new Map<number, number>();
  for (const row of csvRows.slice(1)) {
    const id = Number(row[hotelIndex]);
    if (!Number.isInteger(id) || !row[hallIndex]) {
      throw new Error(
        "VenueIQ flat hall source contains an invalid venue or hall row.",
      );
    }
    rawHallCounts.set(id, (rawHallCounts.get(id) ?? 0) + 1);
  }
  const transformed = transformVenueIqDataset(raw, cvent);
  const suppliers = transformVenueIqDemoSeed(demoSeed);
  if (
    transformed.length !== 101 ||
    transformed.reduce((sum, venue) => sum + venue.halls.length, 0) !== 378 ||
    suppliers.length !== 7 ||
    transformed.some(
      (venue) =>
        (rawHallCounts.get(venue.legacyVenueIqId) ?? 0) !== venue.halls.length,
    )
  ) {
    throw new Error(
      "VenueIQ inputs do not match the reviewed venue, hall, and supplier counts.",
    );
  }

  const summary: VenueIqSeedSummary = {
    venues: { inserted: 0, updated: 0 },
    halls: { inserted: 0, updated: 0 },
    sampleProfiles: { inserted: 0, updated: 0 },
    sampleListings: { inserted: 0, updated: 0 },
    sourceCounts: {
      venues: transformed.length,
      halls: transformed.reduce((sum, venue) => sum + venue.halls.length, 0),
      sampleSuppliers: suppliers.length,
    },
  };
  await client.query("BEGIN");
  try {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('evently-venueiq-seed-v1'))",
    );
    for (const venue of transformed) {
      const result = await upsertVenue(client, venue);
      summary.venues[result.inserted ? "inserted" : "updated"] += 1;
      for (let index = 0; index < venue.halls.length; index += 1) {
        const hall = await upsertHall(client, result.id, venue, index);
        summary.halls[hall.inserted ? "inserted" : "updated"] += 1;
      }
      const databaseHalls = await client.query<{
        id: string;
        hall_key: string;
        name: string;
      }>("SELECT id, hall_key, name FROM venue_halls WHERE venue_id = $1", [
        result.id,
      ]);
      const hallByName = new Map(
        databaseHalls.rows.map((hall) => [hall.name, hall]),
      );
      for (const hall of venue.halls) {
        if (!hall.duplicateOf) continue;
        const duplicate = databaseHalls.rows.find(
          (candidate) => candidate.hall_key === hall.hallKey,
        );
        const original = hallByName.get(hall.duplicateOf);
        if (duplicate && original && duplicate.id !== original.id) {
          await client.query(
            "UPDATE venue_halls SET duplicate_of_hall_id = $2, duplicate_of_label = $3 WHERE id = $1",
            [duplicate.id, original.id, hall.duplicateOf],
          );
        }
      }
    }
    for (const supplier of suppliers) {
      await upsertSampleVendor(client, supplier, summary);
    }
    await client.query("COMMIT");
    return summary;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}
