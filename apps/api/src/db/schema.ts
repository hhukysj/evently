import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  boolean,
  date,
  foreignKey,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  jsonb,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  json,
} from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", [
  "customer",
  "professional",
  "admin",
]);

export const userStatusEnum = pgEnum("user_status", [
  "active",
  "suspended",
  "deactivated",
]);

export const accountTokenTypeEnum = pgEnum("account_token_type", [
  "email_verification",
  "password_reset",
]);

export const adminActionEnum = pgEnum("admin_action", [
  "suspend_user",
  "approve_provider_application",
  "reject_provider_application",
  "hide_service_listing",
  "restore_service_listing",
  "hide_review",
  "restore_review",
  "resolve_report",
  "dismiss_report",
  "create_venue",
  "update_venue",
  "hide_venue",
  "restore_venue",
  "create_venue_hall",
  "update_venue_hall",
  "delete_venue_hall",
  "restore_venue_hall",
  "apply_venue_import",
  "undo_venue_import",
  "update_event_brief_status",
  "review_venue_claim",
  "preview_venue_import",
]);

export const marketSegmentEnum = pgEnum("market_segment", [
  "corporate",
  "social",
  "both",
]);

export const eventBriefSegmentEnum = pgEnum("event_brief_segment", [
  "corporate",
  "social",
]);

export const venueCategoryEnum = pgEnum("venue_category", [
  "five_star",
  "four_star",
  "business_hotel",
  "resort",
]);

export const venueRoomDataSourceEnum = pgEnum("venue_room_data_source", [
  "hotel",
  "cvent",
  "manual",
  "adjacent",
  "unverified",
]);

export const venuePhotoLicenseStatusEnum = pgEnum(
  "venue_photo_license_status",
  ["unreviewed", "approved", "blocked"],
);

export const venueDataConfidenceEnum = pgEnum("venue_data_confidence", [
  "hotel_published",
  "indicative",
]);

export const venueHallSpaceTypeEnum = pgEnum("venue_hall_space_type", [
  "hall",
  "outdoor_flexible",
  "prefunction_not_independent",
]);

export const venueHallVerificationKindEnum = pgEnum(
  "venue_hall_verification_kind",
  [
    "official_chart",
    "official_schedule_pending",
    "cvent_secondary",
    "cvent_provisional",
    "manual",
  ],
);

export const eventBriefStatusEnum = pgEnum("event_brief_status", [
  "draft",
  "submitted",
  "withdrawn",
]);

export const eventBriefAdminStatusEnum = pgEnum("event_brief_admin_status", [
  "new",
  "in_review",
  "closed",
]);

export const eventBriefVenueStatusEnum = pgEnum("event_brief_venue_status", [
  "shortlisted",
  "sent",
  "quoted",
  "declined",
  "withdrawn",
]);

export const venueClaimStatusEnum = pgEnum("venue_claim_status", [
  "pending",
  "approved",
  "rejected",
  "revoked",
]);

export const serviceListingVisibilityEnum = pgEnum(
  "service_listing_visibility",
  ["standard", "reduced"],
);

export const venueImportFormatEnum = pgEnum("venue_import_format", [
  "csv",
  "xlsx",
]);

export const venueImportStatusEnum = pgEnum("venue_import_status", [
  "previewed",
  "applied",
  "undone",
  "rejected",
]);

export const providerTypeEnum = pgEnum("provider_type", [
  "event_organizer",
  "event_manager",
  "artist_performer",
  "vendor_service_provider",
]);

export const providerApplicationStatusEnum = pgEnum(
  "provider_application_status",
  ["pending", "approved", "rejected"],
);

export const professionalProfileStatusEnum = pgEnum(
  "professional_profile_status",
  ["draft", "published"],
);

export const serviceListingPricingMethodEnum = pgEnum(
  "service_listing_pricing_method",
  ["fixed", "starting_at", "quote_only"],
);

export const serviceListingPublicationStatusEnum = pgEnum(
  "service_listing_publication_status",
  ["draft", "published"],
);

export const serviceListingModerationStatusEnum = pgEnum(
  "service_listing_moderation_status",
  ["visible", "hidden"],
);

export const bookingRequestStatusEnum = pgEnum("booking_request_status", [
  "requested",
  "accepted",
  "declined",
  "cancelled",
  "completed",
]);

export const notificationTypeEnum = pgEnum("notification_type", [
  "booking_request_received",
  "booking_request_accepted",
  "booking_request_declined",
  "booking_request_cancelled",
  "booking_message_received",
  "booking_request_completed",
  "event_brief_submitted",
  "event_brief_status_changed",
  "event_brief_quote_received",
  "venue_claim_reviewed",
]);

export const venueGovernanceStatusEnum = pgEnum("venue_governance_status", [
  "active",
  "hidden",
  "flagged",
]);

export const cventImportStatusEnum = pgEnum("cvent_import_status", [
  "previewed",
  "applied",
  "failed",
]);

export const reviewModerationStatusEnum = pgEnum("review_moderation_status", [
  "published",
  "hidden",
]);

export const reportTargetTypeEnum = pgEnum("report_target_type", [
  "service_listing",
  "review",
  "user",
  "support",
  "venue",
  "venue_hall",
]);

export const reportStatusEnum = pgEnum("report_status", [
  "pending",
  "resolved",
  "dismissed",
]);

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: varchar("email", { length: 254 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    role: userRoleEnum("role").notNull().default("customer"),
    authVersion: integer("auth_version").notNull().default(0),
    status: userStatusEnum("status").notNull().default("active"),
    emailVerifiedAt: timestamp("email_verified_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("users_email_unique").on(sql`lower(${table.email})`),
    check("users_auth_version_nonnegative", sql`${table.authVersion} >= 0`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: json("sess").notNull(),
    expire: timestamp("expire", { precision: 6 }).notNull(),
  },
  (table) => [index("IDX_sessions_expire").on(table.expire)],
);

export const accountTokens = pgTable(
  "account_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: accountTokenTypeEnum("type").notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("account_tokens_token_hash_unique").on(table.tokenHash),
    uniqueIndex("account_tokens_active_user_type_unique")
      .on(table.userId, table.type)
      .where(sql`${table.consumedAt} IS NULL`),
    index("account_tokens_expiry_idx").on(table.expiresAt),
  ],
);

export const providerApplications = pgTable(
  "provider_applications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    displayName: varchar("display_name", { length: 120 }).notNull(),
    description: varchar("description", { length: 1200 }).notNull(),
    city: varchar("city", { length: 120 }).notNull(),
    region: varchar("region", { length: 120 }),
    country: varchar("country", { length: 80 }).notNull(),
    status: providerApplicationStatusEnum("status")
      .notNull()
      .default("pending"),
    reviewerUserId: uuid("reviewer_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    rejectionReason: varchar("rejection_reason", { length: 500 }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("provider_applications_one_pending_per_user")
      .on(table.userId)
      .where(sql`${table.status} = 'pending'`),
    index("provider_applications_status_created_idx").on(
      table.status,
      table.createdAt,
      table.id,
    ),
    index("provider_applications_user_created_idx").on(
      table.userId,
      table.createdAt,
    ),
    check(
      "provider_applications_review_state_check",
      sql`(
        (${table.status} = 'pending' AND ${table.reviewerUserId} IS NULL AND ${table.reviewedAt} IS NULL AND ${table.rejectionReason} IS NULL)
        OR (${table.status} = 'approved' AND ${table.reviewerUserId} IS NOT NULL AND ${table.reviewedAt} IS NOT NULL AND ${table.rejectionReason} IS NULL)
        OR (${table.status} = 'rejected' AND ${table.reviewerUserId} IS NOT NULL AND ${table.reviewedAt} IS NOT NULL AND ${table.rejectionReason} IS NOT NULL AND char_length(btrim(${table.rejectionReason})) BETWEEN 8 AND 500)
      )`,
    ),
  ],
);

export const providerApplicationTypes = pgTable(
  "provider_application_types",
  {
    applicationId: uuid("application_id")
      .notNull()
      .references(() => providerApplications.id, { onDelete: "cascade" }),
    providerType: providerTypeEnum("provider_type").notNull(),
  },
  (table) => [
    primaryKey({
      name: "provider_application_types_pk",
      columns: [table.applicationId, table.providerType],
    }),
    index("provider_application_types_type_idx").on(table.providerType),
  ],
);

export const professionalProfiles = pgTable(
  "professional_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    displayName: varchar("display_name", { length: 120 }).notNull(),
    slug: varchar("slug", { length: 120 }).notNull(),
    headline: varchar("headline", { length: 160 }),
    bio: varchar("bio", { length: 1200 }),
    tagline: varchar("tagline", { length: 180 }),
    specialties: text("specialties").array(),
    serviceAreas: text("service_areas").array(),
    yearsExperience: integer("years_experience"),
    teamSize: integer("team_size"),
    websiteUrl: varchar("website_url", { length: 2048 }),
    priceNote: varchar("price_note", { length: 300 }),
    isSample: boolean("is_sample").notNull().default(false),
    sampleSetKey: varchar("sample_set_key", { length: 120 }),
    city: varchar("city", { length: 120 }).notNull(),
    region: varchar("region", { length: 120 }),
    country: varchar("country", { length: 80 }).notNull(),
    status: professionalProfileStatusEnum("status").notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    supplierGallery: jsonb("supplier_gallery")
      .$type<
        Array<{
          imageUrl: string;
          caption: string;
          altText: string;
          sortOrder: number;
        }>
      >()
      .notNull()
      .default([]),
    supplierPromotions: jsonb("supplier_promotions")
      .$type<
        Array<{
          title: string;
          segment: "corporate" | "social" | "both";
          startsOn: string | null;
          endsOn: string | null;
          summary: string;
          startingInr: number | null;
          label: "Indicative offer — confirm directly with supplier";
        }>
      >()
      .notNull()
      .default([]),
  },
  (table) => [
    uniqueIndex("professional_profiles_user_unique").on(table.userId),
    uniqueIndex("professional_profiles_slug_unique").on(table.slug),
    index("professional_profiles_status_created_idx").on(
      table.status,
      table.createdAt,
    ),
    check(
      "professional_profiles_years_experience_nonnegative",
      sql`${table.yearsExperience} IS NULL OR ${table.yearsExperience} >= 0`,
    ),
    check(
      "professional_profiles_team_size_positive",
      sql`${table.teamSize} IS NULL OR ${table.teamSize} > 0`,
    ),
    check(
      "professional_profiles_sample_key_consistent",
      sql`(${table.isSample} = true AND ${table.sampleSetKey} IS NOT NULL) OR (${table.isSample} = false AND ${table.sampleSetKey} IS NULL)`,
    ),
    check(
      "professional_profiles_supplier_gallery_shape",
      sql`jsonb_typeof(${table.supplierGallery}) = 'array' AND jsonb_array_length(${table.supplierGallery}) <= 12`,
    ),
    check(
      "professional_profiles_supplier_promotions_shape",
      sql`jsonb_typeof(${table.supplierPromotions}) = 'array' AND jsonb_array_length(${table.supplierPromotions}) <= 20`,
    ),
  ],
);

export const professionalProfileTypes = pgTable(
  "professional_profile_types",
  {
    profileId: uuid("profile_id")
      .notNull()
      .references(() => professionalProfiles.id, { onDelete: "cascade" }),
    providerType: providerTypeEnum("provider_type").notNull(),
  },
  (table) => [
    primaryKey({
      name: "professional_profile_types_pk",
      columns: [table.profileId, table.providerType],
    }),
    index("professional_profile_types_type_idx").on(table.providerType),
  ],
);

export const portfolioItems = pgTable(
  "portfolio_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    professionalProfileId: uuid("professional_profile_id")
      .notNull()
      .references(() => professionalProfiles.id, { onDelete: "restrict" }),
    title: varchar("title", { length: 160 }).notNull(),
    type: varchar("type", { length: 64 }).notNull(),
    city: varchar("city", { length: 120 }),
    description: varchar("description", { length: 1200 }),
    sortOrder: integer("sort_order").notNull().default(0),
    isSample: boolean("is_sample").notNull().default(false),
    sampleSetKey: varchar("sample_set_key", { length: 120 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("portfolio_items_profile_sort_idx").on(
      table.professionalProfileId,
      table.sortOrder,
      table.createdAt,
      table.id,
    ),
    check(
      "portfolio_items_sort_order_nonnegative",
      sql`${table.sortOrder} >= 0`,
    ),
    check(
      "portfolio_items_sample_key_consistent",
      sql`(${table.isSample} = true AND ${table.sampleSetKey} IS NOT NULL) OR (${table.isSample} = false AND ${table.sampleSetKey} IS NULL)`,
    ),
  ],
);

export const serviceCategories = pgTable(
  "service_categories",
  {
    slug: varchar("slug", { length: 64 }).primaryKey(),
    name: varchar("name", { length: 100 }).notNull(),
    sortOrder: integer("sort_order").notNull(),
    segment: marketSegmentEnum("segment"),
  },
  (table) => [
    uniqueIndex("service_categories_name_unique").on(table.name),
    uniqueIndex("service_categories_sort_order_unique").on(table.sortOrder),
    check(
      "service_categories_sort_order_positive",
      sql`${table.sortOrder} > 0`,
    ),
    check(
      "service_categories_name_nonblank",
      sql`char_length(btrim(${table.name})) BETWEEN 2 AND 100 AND ${table.name} ~ '[^[:space:]]'`,
    ),
  ],
);

export const venues = pgTable(
  "venues",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legacyVenueIqId: integer("legacy_venueiq_id"),
    name: varchar("name", { length: 200 }).notNull(),
    city: varchar("city", { length: 120 }).notNull(),
    area: varchar("area", { length: 300 }).notNull(),
    category: venueCategoryEnum("category").notNull(),
    guestRooms: integer("guest_rooms"),
    roomDataSource: venueRoomDataSourceEnum("room_data_source")
      .notNull()
      .default("unverified"),
    adjacentHotelRooms: integer("adjacent_hotel_rooms"),
    maxEventCapacity: integer("max_event_capacity").notNull().default(0),
    capacityVerified: boolean("capacity_verified").notNull().default(false),
    capacityNote: text("capacity_note"),
    indicativeRateInr: integer("indicative_rate_inr"),
    hasBreakoutRooms: boolean("has_breakout_rooms"),
    hasOutdoorSpace: boolean("has_outdoor_space").notNull().default(false),
    venueSummary: text("venue_summary"),
    photoUrl: varchar("photo_url", { length: 2048 }),
    photoSourceDomain: varchar("photo_source_domain", { length: 255 }),
    photoLicenseStatus: venuePhotoLicenseStatusEnum("photo_license_status")
      .notNull()
      .default("unreviewed"),
    sourceStatusLabel: varchar("source_status_label", { length: 300 }),
    sourceUrl: varchar("source_url", { length: 2048 }),
    roomsSourceUrl: varchar("rooms_source_url", { length: 2048 }),
    roomsSourceNote: text("rooms_source_note"),
    roomsVerified: boolean("rooms_verified").notNull().default(false),
    capacitySourceUrl: varchar("capacity_source_url", { length: 2048 }),
    dataConfidence: venueDataConfidenceEnum("data_confidence")
      .notNull()
      .default("indicative"),
    cventUrl: varchar("cvent_url", { length: 2048 }),
    cventRetrievedOn: date("cvent_retrieved_on", { mode: "string" }),
    cventRooms: integer("cvent_rooms"),
    cventMeetingSpaceSqFt: numeric("cvent_meeting_space_sqft", {
      precision: 12,
      scale: 2,
      mode: "number",
    }),
    cventMeetingRooms: integer("cvent_meeting_rooms"),
    cventLargestRoomSqFt: numeric("cvent_largest_room_sqft", {
      precision: 12,
      scale: 2,
      mode: "number",
    }),
    cventNote: text("cvent_note"),
    cventRoomsConflict: boolean("cvent_rooms_conflict")
      .notNull()
      .default(false),
    cventMeetingSpaceInconsistent: boolean("cvent_meeting_space_inconsistent")
      .notNull()
      .default(false),
    roomSourceIssue: boolean("room_source_issue").notNull().default(false),
    isSample: boolean("is_sample").notNull().default(false),
    sampleSetKey: varchar("sample_set_key", { length: 120 }),
    isPublished: boolean("is_published").notNull().default(true),
    moderationStatus: serviceListingModerationStatusEnum("moderation_status")
      .notNull()
      .default("visible"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    isFeatured: boolean("is_featured").notNull().default(false),
    governanceStatus: venueGovernanceStatusEnum("governance_status")
      .notNull()
      .default("active"),
    governanceNote: varchar("governance_note", { length: 1000 }),
    sourceRecord: jsonb("source_record").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("venues_legacy_venueiq_id_unique").on(table.legacyVenueIqId),
    index("venues_city_idx").on(table.city),
    index("venues_category_idx").on(table.category),
    index("venues_capacity_idx").on(table.maxEventCapacity),
    index("venues_publication_moderation_idx").on(
      table.isPublished,
      table.moderationStatus,
    ),
    index("venues_public_governance_featured_idx").on(
      table.governanceStatus,
      table.isFeatured,
      table.city,
      table.name,
    ),
    check(
      "venues_legacy_venueiq_id_positive",
      sql`${table.legacyVenueIqId} IS NULL OR ${table.legacyVenueIqId} > 0`,
    ),
    check(
      "venues_guest_rooms_nonnegative",
      sql`${table.guestRooms} IS NULL OR ${table.guestRooms} >= 0`,
    ),
    check(
      "venues_adjacent_hotel_rooms_nonnegative",
      sql`${table.adjacentHotelRooms} IS NULL OR ${table.adjacentHotelRooms} >= 0`,
    ),
    check("venues_capacity_nonnegative", sql`${table.maxEventCapacity} >= 0`),
    check(
      "venues_rate_nonnegative",
      sql`${table.indicativeRateInr} IS NULL OR ${table.indicativeRateInr} >= 0`,
    ),
    check(
      "venues_cvent_rooms_nonnegative",
      sql`${table.cventRooms} IS NULL OR ${table.cventRooms} >= 0`,
    ),
    check(
      "venues_cvent_meeting_rooms_nonnegative",
      sql`${table.cventMeetingRooms} IS NULL OR ${table.cventMeetingRooms} >= 0`,
    ),
    check(
      "venues_cvent_space_nonnegative",
      sql`(${table.cventMeetingSpaceSqFt} IS NULL OR ${table.cventMeetingSpaceSqFt} >= 0) AND (${table.cventLargestRoomSqFt} IS NULL OR ${table.cventLargestRoomSqFt} >= 0)`,
    ),
    check(
      "venues_source_urls_https",
      sql`(${table.sourceUrl} IS NULL OR ${table.sourceUrl} ~ '^https://') AND (${table.roomsSourceUrl} IS NULL OR ${table.roomsSourceUrl} ~ '^https://') AND (${table.capacitySourceUrl} IS NULL OR ${table.capacitySourceUrl} ~ '^https://') AND (${table.cventUrl} IS NULL OR ${table.cventUrl} ~ '^https://')`,
    ),
    check(
      "venues_sample_key_consistent",
      sql`(${table.isSample} = true AND ${table.sampleSetKey} IS NOT NULL) OR (${table.isSample} = false AND ${table.sampleSetKey} IS NULL)`,
    ),
    check(
      "venues_name_city_nonblank",
      sql`char_length(btrim(${table.name})) BETWEEN 1 AND 200 AND char_length(btrim(${table.city})) BETWEEN 1 AND 120`,
    ),
  ],
);

export const venueHalls = pgTable(
  "venue_halls",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "restrict" }),
    hallKey: varchar("hall_key", { length: 32 }).notNull(),
    name: varchar("name", { length: 240 }).notNull(),
    lengthFt: numeric("length_ft", { precision: 10, scale: 2, mode: "number" }),
    widthFt: numeric("width_ft", { precision: 10, scale: 2, mode: "number" }),
    heightFt: numeric("height_ft", { precision: 10, scale: 2, mode: "number" }),
    areaSqFt: numeric("area_sqft", { precision: 12, scale: 2, mode: "number" }),
    theatre: integer("theatre"),
    classroom: integer("classroom"),
    banquet: integer("banquet"),
    ushape: integer("ushape"),
    boardroom: integer("boardroom"),
    conference: integer("conference"),
    cluster: integer("cluster"),
    reception: integer("reception"),
    level: varchar("level", { length: 120 }),
    divisibilityNote: text("divisibility_note"),
    spaceType: venueHallSpaceTypeEnum("space_type").notNull().default("hall"),
    verificationKind: venueHallVerificationKindEnum("verification_kind"),
    verificationLabel: varchar("verification_label", { length: 300 }),
    hallSourceUrl: varchar("hall_source_url", { length: 2048 }),
    sourceSystem: varchar("source_system", { length: 120 }),
    cventCrosscheckUrl: varchar("cvent_crosscheck_url", { length: 2048 }),
    photoUrl: varchar("photo_url", { length: 2048 }),
    photoLicenseStatus: venuePhotoLicenseStatusEnum("photo_license_status")
      .notNull()
      .default("unreviewed"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    isCventRecord: boolean("is_cvent_record").notNull().default(false),
    manuallyEdited: boolean("manually_edited").notNull().default(false),
    cventDisagreedFields: text("cvent_disagreed_fields").array(),
    cventFallbackFields: text("cvent_fallback_fields").array(),
    cventProvisionalReplacements: text(
      "cvent_provisional_replacements",
    ).array(),
    cventCrosscheck: jsonb("cvent_crosscheck"),
    duplicateOfHallId: uuid("duplicate_of_hall_id").references(
      (): AnyPgColumn => venueHalls.id,
      { onDelete: "set null" },
    ),
    duplicateOfLabel: varchar("duplicate_of_label", { length: 240 }),
    sourceAnomaly: text("source_anomaly"),
    dimensionNote: text("dimension_note"),
    dataQualityNote: text("data_quality_note"),
    isSample: boolean("is_sample").notNull().default(false),
    sampleSetKey: varchar("sample_set_key", { length: 120 }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    sourceRecord: jsonb("source_record").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("venue_halls_hall_key_unique").on(table.hallKey),
    index("venue_halls_venue_name_idx").on(table.venueId, table.name),
    index("venue_halls_venue_space_type_idx").on(
      table.venueId,
      table.spaceType,
    ),
    index("venue_halls_duplicate_idx").on(table.duplicateOfHallId),
    index("venue_halls_theatre_idx")
      .on(table.theatre)
      .where(sql`${table.duplicateOfHallId} IS NULL`),
    index("venue_halls_area_idx")
      .on(table.areaSqFt)
      .where(sql`${table.duplicateOfHallId} IS NULL`),
    check(
      "venue_halls_duplicate_not_self",
      sql`${table.duplicateOfHallId} IS NULL OR ${table.duplicateOfHallId} <> ${table.id}`,
    ),
    check(
      "venue_halls_sample_key_consistent",
      sql`(${table.isSample} = true AND ${table.sampleSetKey} IS NOT NULL) OR (${table.isSample} = false AND ${table.sampleSetKey} IS NULL)`,
    ),
    check(
      "venue_halls_dimensions_nonnegative",
      sql`(${table.lengthFt} IS NULL OR ${table.lengthFt} >= 0) AND (${table.widthFt} IS NULL OR ${table.widthFt} >= 0) AND (${table.heightFt} IS NULL OR ${table.heightFt} >= 0) AND (${table.areaSqFt} IS NULL OR ${table.areaSqFt} >= 0)`,
    ),
    check(
      "venue_halls_capacities_nonnegative",
      sql`(${table.theatre} IS NULL OR ${table.theatre} >= 0) AND (${table.classroom} IS NULL OR ${table.classroom} >= 0) AND (${table.banquet} IS NULL OR ${table.banquet} >= 0) AND (${table.ushape} IS NULL OR ${table.ushape} >= 0) AND (${table.boardroom} IS NULL OR ${table.boardroom} >= 0) AND (${table.conference} IS NULL OR ${table.conference} >= 0) AND (${table.cluster} IS NULL OR ${table.cluster} >= 0) AND (${table.reception} IS NULL OR ${table.reception} >= 0)`,
    ),
    check(
      "venue_halls_source_url_https",
      sql`(${table.hallSourceUrl} IS NULL OR ${table.hallSourceUrl} ~ '^https://') AND (${table.cventCrosscheckUrl} IS NULL OR ${table.cventCrosscheckUrl} ~ '^https://') AND (${table.photoUrl} IS NULL OR ${table.photoUrl} ~ '^https://')`,
    ),
  ],
);

export const venueClaims = pgTable(
  "venue_claims",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "restrict" }),
    professionalProfileId: uuid("professional_profile_id")
      .notNull()
      .references(() => professionalProfiles.id, { onDelete: "restrict" }),
    status: venueClaimStatusEnum("status").notNull().default("pending"),
    businessRole: varchar("business_role", { length: 120 }).notNull(),
    verificationNote: varchar("verification_note", { length: 1000 }),
    reviewNote: varchar("review_note", { length: 1000 }),
    isDemoAutoApproved: boolean("is_demo_auto_approved")
      .notNull()
      .default(false),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("venue_claims_venue_profile_unique").on(
      table.venueId,
      table.professionalProfileId,
    ),
    uniqueIndex("venue_claims_one_approved_per_venue_unique")
      .on(table.venueId)
      .where(sql`${table.status} = 'approved'`),
    index("venue_claims_profile_status_created_idx").on(
      table.professionalProfileId,
      table.status,
      table.createdAt,
    ),
    index("venue_claims_venue_status_idx").on(table.venueId, table.status),
    check(
      "venue_claims_review_state_consistent",
      sql`(${table.status} = 'pending' AND ${table.reviewedAt} IS NULL AND ${table.reviewedByUserId} IS NULL AND ${table.isDemoAutoApproved} = false) OR (${table.status} = 'approved' AND ${table.reviewedAt} IS NOT NULL AND ((${table.isDemoAutoApproved} = true AND ${table.reviewedByUserId} IS NULL) OR (${table.isDemoAutoApproved} = false AND ${table.reviewedByUserId} IS NOT NULL))) OR (${table.status} IN ('rejected', 'revoked') AND ${table.reviewedAt} IS NOT NULL AND ${table.reviewedByUserId} IS NOT NULL AND ${table.isDemoAutoApproved} = false)`,
    ),
    check(
      "venue_claims_business_role_nonblank",
      sql`char_length(btrim(${table.businessRole})) BETWEEN 2 AND 120`,
    ),
  ],
);

export const cventImportRuns = pgTable(
  "cvent_import_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    triggeredByUserId: uuid("triggered_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: cventImportStatusEnum("status").notNull().default("previewed"),
    sourceVenueCount: integer("source_venue_count").notNull(),
    matchedVenueCount: integer("matched_venue_count").notNull(),
    updatedVenueCount: integer("updated_venue_count").notNull().default(0),
    matchedHallCount: integer("matched_hall_count").notNull().default(0),
    discrepancySummary: jsonb("discrepancy_summary").notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("cvent_import_runs_created_idx").on(table.createdAt, table.id),
    index("cvent_import_runs_actor_created_idx").on(
      table.triggeredByUserId,
      table.createdAt,
    ),
    check(
      "cvent_import_runs_counts_nonnegative",
      sql`${table.sourceVenueCount} >= 0 AND ${table.matchedVenueCount} >= 0 AND ${table.updatedVenueCount} >= 0 AND ${table.matchedHallCount} >= 0`,
    ),
    check(
      "cvent_import_runs_summary_array",
      sql`jsonb_typeof(${table.discrepancySummary}) = 'array' AND jsonb_array_length(${table.discrepancySummary}) <= 1000`,
    ),
  ],
);

export const eventBriefs = pgTable(
  "event_briefs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    segment: eventBriefSegmentEnum("segment").notNull(),
    eventName: varchar("event_name", { length: 160 }).notNull(),
    eventType: varchar("event_type", { length: 120 }),
    city: varchar("city", { length: 120 }).notNull(),
    eventDate: date("event_date", { mode: "string" }).notNull(),
    timezone: varchar("timezone", { length: 100 }).notNull(),
    dateFlexible: boolean("date_flexible").notNull().default(false),
    expectedGuests: integer("expected_guests").notNull(),
    guestRoomsNeeded: integer("guest_rooms_needed"),
    roomNights: integer("room_nights"),
    budgetInr: integer("budget_inr"),
    cateringPreference: varchar("catering_preference", { length: 500 }),
    avRequirements: varchar("av_requirements", { length: 1000 }),
    notes: varchar("notes", { length: 3000 }),
    requirements: varchar("requirements", { length: 4000 }),
    status: eventBriefStatusEnum("status").notNull().default("draft"),
    adminStatus: eventBriefAdminStatusEnum("admin_status")
      .notNull()
      .default("new"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    idempotencyKey: varchar("idempotency_key", { length: 120 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("event_briefs_customer_idempotency_unique").on(
      table.customerId,
      table.idempotencyKey,
    ),
    index("event_briefs_customer_created_idx").on(
      table.customerId,
      table.createdAt,
      table.id,
    ),
    index("event_briefs_status_created_idx").on(
      table.status,
      table.createdAt,
      table.id,
    ),
    index("event_briefs_admin_status_created_idx").on(
      table.adminStatus,
      table.createdAt,
      table.id,
    ),
    check("event_briefs_guests_positive", sql`${table.expectedGuests} >= 1`),
    check(
      "event_briefs_guest_rooms_nonnegative",
      sql`${table.guestRoomsNeeded} IS NULL OR ${table.guestRoomsNeeded} >= 0`,
    ),
    check(
      "event_briefs_room_nights_nonnegative",
      sql`${table.roomNights} IS NULL OR ${table.roomNights} >= 0`,
    ),
    check(
      "event_briefs_budget_nonnegative",
      sql`${table.budgetInr} IS NULL OR ${table.budgetInr} >= 0`,
    ),
    check(
      "event_briefs_event_name_city_nonblank",
      sql`char_length(btrim(${table.eventName})) BETWEEN 1 AND 160 AND char_length(btrim(${table.city})) BETWEEN 1 AND 120`,
    ),
    check(
      "event_briefs_submission_state_consistent",
      sql`(${table.status} = 'draft' AND ${table.submittedAt} IS NULL AND ${table.withdrawnAt} IS NULL) OR (${table.status} = 'submitted' AND ${table.submittedAt} IS NOT NULL AND ${table.withdrawnAt} IS NULL) OR (${table.status} = 'withdrawn' AND ${table.withdrawnAt} IS NOT NULL)`,
    ),
  ],
);

export const eventBriefVenues = pgTable(
  "event_brief_venues",
  {
    eventBriefId: uuid("event_brief_id")
      .notNull()
      .references(() => eventBriefs.id, { onDelete: "restrict" }),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "restrict" }),
    sortOrder: integer("sort_order").notNull(),
    status: eventBriefVenueStatusEnum("status")
      .notNull()
      .default("shortlisted"),
    statusUpdatedAt: timestamp("status_updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    responseAt: timestamp("response_at", { withTimezone: true }),
    quoteAmountInr: integer("quote_amount_inr"),
    responseNote: varchar("response_note", { length: 2000 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "event_brief_venues_pk",
      columns: [table.eventBriefId, table.venueId],
    }),
    uniqueIndex("event_brief_venues_sort_unique").on(
      table.eventBriefId,
      table.sortOrder,
    ),
    index("event_brief_venues_venue_idx").on(table.venueId),
    check(
      "event_brief_venues_sort_order_range",
      sql`${table.sortOrder} BETWEEN 1 AND 3`,
    ),
    check(
      "event_brief_venues_quote_nonnegative",
      sql`${table.quoteAmountInr} IS NULL OR ${table.quoteAmountInr} >= 0`,
    ),
  ],
);

export const venueImportBatches = pgTable(
  "venue_import_batches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    adminUserId: uuid("admin_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    fileSha256: varchar("file_sha256", { length: 64 }).notNull(),
    format: venueImportFormatEnum("format").notNull(),
    status: venueImportStatusEnum("status").notNull().default("previewed"),
    summary: jsonb("summary").notNull().default({}),
    beforeSnapshot: jsonb("before_snapshot"),
    afterSnapshot: jsonb("after_snapshot"),
    snapshotSchemaVersion: integer("snapshot_schema_version")
      .notNull()
      .default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    undoneByUserId: uuid("undone_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
  },
  (table) => [
    index("venue_import_batches_admin_created_idx").on(
      table.adminUserId,
      table.createdAt,
      table.id,
    ),
    index("venue_import_batches_status_created_idx").on(
      table.status,
      table.createdAt,
      table.id,
    ),
    index("venue_import_batches_applied_created_idx")
      .on(table.appliedAt, table.createdAt)
      .where(sql`${table.status} = 'applied'`),
    check(
      "venue_import_batches_sha256_format",
      sql`${table.fileSha256} ~ '^[a-f0-9]{64}$'`,
    ),
    check(
      "venue_import_batches_snapshot_schema_version_positive",
      sql`${table.snapshotSchemaVersion} > 0`,
    ),
    check(
      "venue_import_batches_summary_size_limit",
      sql`octet_length(${table.summary}::text) <= 262144`,
    ),
    check(
      "venue_import_batches_before_snapshot_size_limit",
      sql`${table.beforeSnapshot} IS NULL OR octet_length(${table.beforeSnapshot}::text) <= 5242880`,
    ),
    check(
      "venue_import_batches_after_snapshot_size_limit",
      sql`${table.afterSnapshot} IS NULL OR octet_length(${table.afterSnapshot}::text) <= 5242880`,
    ),
    check(
      "venue_import_batches_state_consistent",
      sql`(${table.status} IN ('previewed', 'rejected') AND ${table.appliedAt} IS NULL AND ${table.undoneAt} IS NULL AND ${table.undoneByUserId} IS NULL AND ${table.beforeSnapshot} IS NULL AND ${table.afterSnapshot} IS NULL) OR (${table.status} = 'applied' AND ${table.appliedAt} IS NOT NULL AND ${table.undoneAt} IS NULL AND ${table.undoneByUserId} IS NULL AND ${table.beforeSnapshot} IS NOT NULL AND ${table.afterSnapshot} IS NOT NULL) OR (${table.status} = 'undone' AND ${table.appliedAt} IS NOT NULL AND ${table.undoneAt} IS NOT NULL AND ${table.undoneByUserId} IS NOT NULL AND ${table.beforeSnapshot} IS NOT NULL AND ${table.afterSnapshot} IS NOT NULL)`,
    ),
  ],
);

export const serviceListings = pgTable(
  "service_listings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    professionalProfileId: uuid("professional_profile_id")
      .notNull()
      .references(() => professionalProfiles.id, { onDelete: "cascade" }),
    categorySlug: varchar("category_slug", { length: 64 })
      .notNull()
      .references(() => serviceCategories.slug, { onDelete: "restrict" }),
    title: varchar("title", { length: 120 }).notNull(),
    description: varchar("description", { length: 1200 }).notNull(),
    city: varchar("city", { length: 120 }).notNull(),
    region: varchar("region", { length: 120 }),
    pricingMethod: serviceListingPricingMethodEnum("pricing_method").notNull(),
    priceAmountPaise: integer("price_amount_paise"),
    priceUnit: varchar("price_unit", { length: 80 }),
    currency: varchar("currency", { length: 3 }).notNull().default("INR"),
    isSample: boolean("is_sample").notNull().default(false),
    sampleSetKey: varchar("sample_set_key", { length: 120 }),
    publicationStatus: serviceListingPublicationStatusEnum("publication_status")
      .notNull()
      .default("draft"),
    visibility: serviceListingVisibilityEnum("visibility")
      .notNull()
      .default("standard"),
    moderationStatus: serviceListingModerationStatusEnum("moderation_status")
      .notNull()
      .default("visible"),
    moderationHiddenByUserId: uuid("moderation_hidden_by_user_id").references(
      () => users.id,
      { onDelete: "restrict" },
    ),
    moderationHiddenAt: timestamp("moderation_hidden_at", {
      withTimezone: true,
    }),
    moderationReason: varchar("moderation_reason", { length: 500 }),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("service_listings_owner_created_idx").on(
      table.professionalProfileId,
      table.createdAt,
      table.id,
    ),
    index("service_listings_public_created_idx")
      .on(table.createdAt, table.id)
      .where(
        sql`${table.publicationStatus} = 'published' AND ${table.moderationStatus} = 'visible'`,
      ),
    index("service_listings_standard_public_idx")
      .on(table.visibility, table.createdAt, table.id)
      .where(
        sql`${table.publicationStatus} = 'published' AND ${table.moderationStatus} = 'visible' AND ${table.visibility} = 'standard'`,
      ),
    index("service_listings_category_visibility_created_idx").on(
      table.categorySlug,
      table.publicationStatus,
      table.moderationStatus,
      table.createdAt,
      table.id,
    ),
    index("service_listings_city_visibility_created_idx").on(
      table.city,
      table.publicationStatus,
      table.moderationStatus,
      table.createdAt,
      table.id,
    ),
    index("service_listings_region_visibility_created_idx").on(
      table.region,
      table.publicationStatus,
      table.moderationStatus,
      table.createdAt,
      table.id,
    ),
    check(
      "service_listings_title_nonblank",
      sql`char_length(btrim(${table.title})) BETWEEN 2 AND 120 AND ${table.title} ~ '[^[:space:]]'`,
    ),
    check(
      "service_listings_description_nonblank",
      sql`char_length(btrim(${table.description})) BETWEEN 20 AND 1200 AND ${table.description} ~ '[^[:space:]]'`,
    ),
    check(
      "service_listings_city_nonblank",
      sql`char_length(btrim(${table.city})) BETWEEN 2 AND 120 AND ${table.city} ~ '[^[:space:]]'`,
    ),
    check(
      "service_listings_region_nonblank",
      sql`${table.region} IS NULL OR (char_length(btrim(${table.region})) BETWEEN 2 AND 120 AND ${table.region} ~ '[^[:space:]]')`,
    ),
    check(
      "service_listings_moderation_metadata_consistent",
      sql`(
        (${table.moderationStatus} = 'visible' AND ${table.moderationHiddenByUserId} IS NULL AND ${table.moderationHiddenAt} IS NULL AND ${table.moderationReason} IS NULL)
        OR (${table.moderationStatus} = 'hidden' AND ${table.moderationHiddenByUserId} IS NOT NULL AND ${table.moderationHiddenAt} IS NOT NULL AND ${table.moderationReason} IS NOT NULL AND char_length(btrim(${table.moderationReason})) BETWEEN 8 AND 500 AND ${table.moderationReason} ~ '[^[:space:]]')
      )`,
    ),
    check(
      "service_listings_price_consistent",
      sql`(
        (${table.pricingMethod} = 'quote_only' AND ${table.priceAmountPaise} IS NULL)
        OR (${table.pricingMethod} IN ('fixed', 'starting_at') AND ${table.priceAmountPaise} IS NOT NULL AND ${table.priceAmountPaise} >= 0)
      )`,
    ),
    check("service_listings_currency_inr", sql`${table.currency} = 'INR'`),
    check("service_listings_version_positive", sql`${table.version} > 0`),
    check(
      "service_listings_sample_key_consistent",
      sql`(${table.isSample} = true AND ${table.sampleSetKey} IS NOT NULL) OR (${table.isSample} = false AND ${table.sampleSetKey} IS NULL)`,
    ),
  ],
);

export const bookingRequests = pgTable(
  "booking_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    customerUserId: uuid("customer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    professionalUserId: uuid("professional_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    submittedServiceListingIdSnapshot: uuid(
      "submitted_service_listing_id_snapshot",
    ).notNull(),
    serviceListingId: uuid("service_listing_id").references(
      () => serviceListings.id,
      { onDelete: "set null" },
    ),
    serviceTitleSnapshot: varchar("service_title_snapshot", {
      length: 120,
    }).notNull(),
    serviceDescriptionSnapshot: varchar("service_description_snapshot", {
      length: 1200,
    }).notNull(),
    serviceCitySnapshot: varchar("service_city_snapshot", {
      length: 120,
    }).notNull(),
    serviceRegionSnapshot: varchar("service_region_snapshot", {
      length: 120,
    }),
    serviceCategorySlugSnapshot: varchar("service_category_slug_snapshot", {
      length: 64,
    }).notNull(),
    serviceCategoryNameSnapshot: varchar("service_category_name_snapshot", {
      length: 100,
    }).notNull(),
    servicePricingMethodSnapshot: serviceListingPricingMethodEnum(
      "service_pricing_method_snapshot",
    ).notNull(),
    servicePriceAmountPaiseSnapshot: integer(
      "service_price_amount_paise_snapshot",
    ),
    serviceCurrencySnapshot: varchar("service_currency_snapshot", {
      length: 3,
    }).notNull(),
    providerDisplayNameSnapshot: varchar("provider_display_name_snapshot", {
      length: 120,
    }).notNull(),
    eventType: varchar("event_type", { length: 120 }).notNull(),
    eventDate: date("event_date", { mode: "string" }).notNull(),
    eventTimezone: varchar("event_timezone", { length: 64 }).notNull(),
    eventCity: varchar("event_city", { length: 120 }).notNull(),
    eventRegion: varchar("event_region", { length: 120 }),
    eventVenueOrArea: varchar("event_venue_or_area", { length: 200 }),
    guestCount: integer("guest_count").notNull(),
    budgetMinAmountPaise: integer("budget_min_amount_paise"),
    budgetMaxAmountPaise: integer("budget_max_amount_paise"),
    additionalNotes: varchar("additional_notes", { length: 1200 }),
    status: bookingRequestStatusEnum("status").notNull().default("requested"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledByUserId: uuid("cancelled_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    cancellationReason: varchar("cancellation_reason", { length: 500 }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    completedByUserId: uuid("completed_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    idempotencyKey: uuid("idempotency_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("booking_requests_customer_idempotency_unique").on(
      table.customerUserId,
      table.idempotencyKey,
    ),
    check(
      "booking_requests_participants_distinct",
      sql`${table.customerUserId} <> ${table.professionalUserId}`,
    ),
    index("booking_requests_customer_created_idx").on(
      table.customerUserId,
      table.createdAt,
      table.id,
    ),
    index("booking_requests_professional_status_created_idx").on(
      table.professionalUserId,
      table.status,
      table.createdAt,
      table.id,
    ),
    check(
      "booking_requests_service_snapshot_nonblank",
      sql`(
        char_length(btrim(${table.serviceTitleSnapshot})) BETWEEN 2 AND 120
        AND char_length(btrim(${table.serviceDescriptionSnapshot})) BETWEEN 20 AND 1200
        AND char_length(btrim(${table.serviceCitySnapshot})) BETWEEN 2 AND 120
        AND (${table.serviceRegionSnapshot} IS NULL OR char_length(btrim(${table.serviceRegionSnapshot})) BETWEEN 2 AND 120)
        AND char_length(btrim(${table.serviceCategorySlugSnapshot})) BETWEEN 1 AND 64
        AND char_length(btrim(${table.serviceCategoryNameSnapshot})) BETWEEN 2 AND 100
        AND char_length(btrim(${table.providerDisplayNameSnapshot})) BETWEEN 2 AND 120
      )`,
    ),
    check(
      "booking_requests_service_price_consistent",
      sql`(
        (${table.servicePricingMethodSnapshot} = 'quote_only' AND ${table.servicePriceAmountPaiseSnapshot} IS NULL)
        OR (${table.servicePricingMethodSnapshot} IN ('fixed', 'starting_at') AND ${table.servicePriceAmountPaiseSnapshot} IS NOT NULL AND ${table.servicePriceAmountPaiseSnapshot} >= 0)
      )`,
    ),
    check(
      "booking_requests_service_currency_inr",
      sql`${table.serviceCurrencySnapshot} = 'INR'`,
    ),
    check(
      "booking_requests_event_fields_valid",
      sql`(
        char_length(btrim(${table.eventType})) BETWEEN 2 AND 120
        AND char_length(btrim(${table.eventTimezone})) BETWEEN 1 AND 64
        AND char_length(btrim(${table.eventCity})) BETWEEN 2 AND 120
        AND (${table.eventRegion} IS NULL OR char_length(btrim(${table.eventRegion})) BETWEEN 2 AND 120)
        AND (${table.eventVenueOrArea} IS NULL OR char_length(btrim(${table.eventVenueOrArea})) BETWEEN 2 AND 200)
        AND (${table.additionalNotes} IS NULL OR char_length(btrim(${table.additionalNotes})) BETWEEN 1 AND 1200)
      )`,
    ),
    check(
      "booking_requests_guest_count_valid",
      sql`${table.guestCount} BETWEEN 1 AND 100000`,
    ),
    check(
      "booking_requests_budget_nonnegative",
      sql`((${table.budgetMinAmountPaise} IS NULL OR ${table.budgetMinAmountPaise} >= 0) AND (${table.budgetMaxAmountPaise} IS NULL OR ${table.budgetMaxAmountPaise} >= 0))`,
    ),
    check(
      "booking_requests_budget_ordered",
      sql`(${table.budgetMinAmountPaise} IS NULL OR ${table.budgetMaxAmountPaise} IS NULL OR ${table.budgetMinAmountPaise} <= ${table.budgetMaxAmountPaise})`,
    ),
    check(
      "booking_requests_cancellation_metadata_valid",
      sql`(
        (${table.cancelledAt} IS NULL AND ${table.cancelledByUserId} IS NULL AND ${table.cancellationReason} IS NULL)
        OR (${table.cancelledAt} IS NOT NULL AND ${table.cancelledByUserId} IS NOT NULL AND (${table.cancellationReason} IS NULL OR char_length(btrim(${table.cancellationReason})) BETWEEN 1 AND 500))
      )`,
    ),
    check(
      "booking_requests_completion_metadata_valid",
      sql`((${table.completedAt} IS NULL AND ${table.completedByUserId} IS NULL) OR (${table.completedAt} IS NOT NULL AND ${table.completedByUserId} IS NOT NULL))`,
    ),
    check(
      "booking_requests_single_terminal_metadata",
      sql`(${table.cancelledAt} IS NULL OR ${table.completedAt} IS NULL)`,
    ),
  ],
);

export const bookingStatusHistory = pgTable(
  "booking_status_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    bookingRequestId: uuid("booking_request_id")
      .notNull()
      .references(() => bookingRequests.id, { onDelete: "restrict" }),
    previousStatus: bookingRequestStatusEnum("previous_status"),
    newStatus: bookingRequestStatusEnum("new_status").notNull(),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    reason: varchar("reason", { length: 500 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("booking_status_history_request_created_idx").on(
      table.bookingRequestId,
      table.createdAt,
      table.id,
    ),
    check(
      "booking_status_history_transition_valid",
      sql`((${table.previousStatus} IS NULL AND ${table.newStatus} = 'requested') OR (${table.previousStatus} IS NOT NULL AND ${table.previousStatus} <> ${table.newStatus}))`,
    ),
    check(
      "booking_status_history_reason_valid",
      sql`(${table.reason} IS NULL OR char_length(btrim(${table.reason})) BETWEEN 1 AND 500)`,
    ),
  ],
);

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    bookingRequestId: uuid("booking_request_id")
      .notNull()
      .references(() => bookingRequests.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("conversations_booking_request_unique").on(
      table.bookingRequestId,
    ),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "restrict" }),
    senderUserId: uuid("sender_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    body: varchar("body", { length: 2000 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (table) => [
    index("messages_conversation_created_idx").on(
      table.conversationId,
      table.createdAt,
      table.id,
    ),
    check(
      "messages_body_nonblank",
      sql`char_length(btrim(${table.body})) BETWEEN 1 AND 2000`,
    ),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    recipientUserId: uuid("recipient_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    type: notificationTypeEnum("type").notNull(),
    bookingRequestId: uuid("booking_request_id").references(
      () => bookingRequests.id,
      { onDelete: "restrict" },
    ),
    eventBriefId: uuid("event_brief_id").references(() => eventBriefs.id, {
      onDelete: "restrict",
    }),
    eventBriefVenueId: uuid("event_brief_venue_id"),
    venueClaimId: uuid("venue_claim_id").references(() => venueClaims.id, {
      onDelete: "restrict",
    }),
    messageId: uuid("message_id").references(() => messages.id, {
      onDelete: "restrict",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("notifications_request_recipient_type_unique")
      .on(table.bookingRequestId, table.recipientUserId, table.type)
      .where(sql`${table.messageId} IS NULL`),
    uniqueIndex("notifications_message_id_unique")
      .on(table.messageId)
      .where(sql`${table.messageId} IS NOT NULL`),
    foreignKey({
      name: "notifications_event_brief_venue_fk",
      columns: [table.eventBriefId, table.eventBriefVenueId],
      foreignColumns: [eventBriefVenues.eventBriefId, eventBriefVenues.venueId],
    }).onDelete("restrict"),
    uniqueIndex("notifications_event_brief_recipient_type_unique")
      .on(table.eventBriefId, table.recipientUserId, table.type)
      .where(
        sql`${table.eventBriefId} IS NOT NULL AND ${table.eventBriefVenueId} IS NULL`,
      ),
    uniqueIndex("notifications_event_brief_venue_recipient_type_unique")
      .on(
        table.eventBriefId,
        table.eventBriefVenueId,
        table.recipientUserId,
        table.type,
      )
      .where(sql`${table.eventBriefVenueId} IS NOT NULL`),
    index("notifications_recipient_created_idx").on(
      table.recipientUserId,
      table.createdAt,
      table.id,
    ),
    index("notifications_recipient_unread_created_idx")
      .on(table.recipientUserId, table.createdAt, table.id)
      .where(sql`${table.readAt} IS NULL`),
    check(
      "notifications_parent_context_consistent",
      sql`(${table.bookingRequestId} IS NOT NULL AND ${table.eventBriefId} IS NULL AND ${table.eventBriefVenueId} IS NULL AND ${table.venueClaimId} IS NULL) OR (${table.bookingRequestId} IS NULL AND ${table.eventBriefId} IS NOT NULL AND ${table.venueClaimId} IS NULL AND (${table.type}::text <> 'event_brief_quote_received' OR ${table.eventBriefVenueId} IS NOT NULL)) OR (${table.bookingRequestId} IS NULL AND ${table.eventBriefId} IS NULL AND ${table.eventBriefVenueId} IS NULL AND ${table.venueClaimId} IS NOT NULL AND ${table.type}::text = 'venue_claim_reviewed')`,
    ),
  ],
);

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    bookingRequestId: uuid("booking_request_id")
      .notNull()
      .references(() => bookingRequests.id, { onDelete: "restrict" }),
    customerUserId: uuid("customer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    professionalProfileId: uuid("professional_profile_id")
      .notNull()
      .references(() => professionalProfiles.id, { onDelete: "restrict" }),
    serviceListingId: uuid("service_listing_id")
      .notNull()
      .references(() => serviceListings.id, { onDelete: "restrict" }),
    rating: integer("rating").notNull(),
    comment: varchar("comment", { length: 2000 }),
    moderationStatus: reviewModerationStatusEnum("moderation_status")
      .notNull()
      .default("published"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("reviews_booking_request_unique").on(table.bookingRequestId),
    index("reviews_professional_published_created_idx")
      .on(table.professionalProfileId, table.createdAt, table.id)
      .where(sql`${table.moderationStatus} = 'published'`),
    index("reviews_listing_published_created_idx")
      .on(table.serviceListingId, table.createdAt, table.id)
      .where(sql`${table.moderationStatus} = 'published'`),
    index("reviews_moderation_created_idx").on(
      table.moderationStatus,
      table.createdAt,
      table.id,
    ),
    check("reviews_rating_range", sql`${table.rating} BETWEEN 1 AND 5`),
    check(
      "reviews_comment_nonblank",
      sql`(${table.comment} IS NULL OR char_length(btrim(${table.comment})) BETWEEN 1 AND 2000)`,
    ),
  ],
);

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reporterUserId: uuid("reporter_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    targetType: reportTargetTypeEnum("target_type").notNull(),
    targetId: uuid("target_id"),
    description: varchar("description", { length: 2000 }).notNull(),
    status: reportStatusEnum("status").notNull().default("pending"),
    reviewerUserId: uuid("reviewer_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("reports_status_created_idx").on(
      table.status,
      table.createdAt,
      table.id,
    ),
    index("reports_reporter_created_idx").on(
      table.reporterUserId,
      table.createdAt,
    ),
    check(
      "reports_target_consistent",
      sql`((${table.targetType} = 'support' AND ${table.targetId} IS NULL) OR (${table.targetType} <> 'support' AND ${table.targetId} IS NOT NULL))`,
    ),
    check(
      "reports_description_nonblank",
      sql`char_length(btrim(${table.description})) BETWEEN 10 AND 2000`,
    ),
    check(
      "reports_review_state_consistent",
      sql`((${table.status} = 'pending' AND ${table.reviewerUserId} IS NULL AND ${table.reviewedAt} IS NULL) OR (${table.status} IN ('resolved', 'dismissed') AND ${table.reviewerUserId} IS NOT NULL AND ${table.reviewedAt} IS NOT NULL))`,
    ),
  ],
);

export const adminAuditLogs = pgTable(
  "admin_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    targetUserId: uuid("target_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    providerApplicationId: uuid("provider_application_id").references(
      () => providerApplications.id,
      { onDelete: "set null" },
    ),
    serviceListingId: uuid("service_listing_id").references(
      () => serviceListings.id,
      { onDelete: "restrict" },
    ),
    reviewId: uuid("review_id").references(() => reviews.id, {
      onDelete: "restrict",
    }),
    reportId: uuid("report_id").references(() => reports.id, {
      onDelete: "restrict",
    }),
    venueId: uuid("venue_id").references(() => venues.id, {
      onDelete: "restrict",
    }),
    venueClaimId: uuid("venue_claim_id").references(() => venueClaims.id, {
      onDelete: "restrict",
    }),
    cventImportRunId: uuid("cvent_import_run_id").references(
      () => cventImportRuns.id,
      { onDelete: "restrict" },
    ),
    venueHallId: uuid("venue_hall_id").references(() => venueHalls.id, {
      onDelete: "restrict",
    }),
    venueImportBatchId: uuid("venue_import_batch_id").references(
      () => venueImportBatches.id,
      { onDelete: "restrict" },
    ),
    eventBriefId: uuid("event_brief_id").references(() => eventBriefs.id, {
      onDelete: "restrict",
    }),
    eventBriefAdminStatusBefore: eventBriefAdminStatusEnum(
      "event_brief_admin_status_before",
    ),
    eventBriefAdminStatusAfter: eventBriefAdminStatusEnum(
      "event_brief_admin_status_after",
    ),
    actorUserIdSnapshot: uuid("actor_user_id_snapshot"),
    serviceListingReason: varchar("service_listing_reason", { length: 500 }),
    reviewModerationReason: varchar("review_moderation_reason", {
      length: 500,
    }),
    action: adminActionEnum("action").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("admin_audit_logs_actor_created_idx").on(
      table.actorUserId,
      table.createdAt,
    ),
    index("admin_audit_logs_target_created_idx").on(
      table.targetUserId,
      table.createdAt,
    ),
    index("admin_audit_logs_application_created_idx").on(
      table.providerApplicationId,
      table.createdAt,
    ),
    index("admin_audit_logs_listing_created_idx").on(
      table.serviceListingId,
      table.createdAt,
    ),
    index("admin_audit_logs_venue_created_idx").on(
      table.venueId,
      table.createdAt,
    ),
    index("admin_audit_logs_venue_claim_created_idx").on(
      table.venueClaimId,
      table.createdAt,
    ),
    index("admin_audit_logs_cvent_run_created_idx").on(
      table.cventImportRunId,
      table.createdAt,
    ),
    index("admin_audit_logs_venue_hall_created_idx").on(
      table.venueHallId,
      table.createdAt,
    ),
    index("admin_audit_logs_venue_import_created_idx").on(
      table.venueImportBatchId,
      table.createdAt,
    ),
    index("admin_audit_logs_event_brief_created_idx").on(
      table.eventBriefId,
      table.createdAt,
    ),
    check(
      "admin_audit_logs_service_listing_identity_check",
      sql`(
        ${table.action} NOT IN ('hide_service_listing', 'restore_service_listing')
        OR (${table.serviceListingId} IS NOT NULL AND ${table.actorUserIdSnapshot} IS NOT NULL AND (${table.actorUserId} IS NULL OR ${table.actorUserId} = ${table.actorUserIdSnapshot}))
      )`,
    ),
    check(
      "admin_audit_logs_service_listing_reason_check",
      sql`(
        ${table.action} <> 'hide_service_listing'
        OR (${table.serviceListingReason} IS NOT NULL AND char_length(btrim(${table.serviceListingReason})) BETWEEN 8 AND 500 AND ${table.serviceListingReason} ~ '[^[:space:]]')
      )`,
    ),
    check(
      "admin_audit_logs_venue_import_identity_check",
      sql`(
        ${table.action} NOT IN ('apply_venue_import', 'undo_venue_import')
        OR ${table.venueImportBatchId} IS NOT NULL
        OR ${table.cventImportRunId} IS NOT NULL
      )`,
    ),
  ],
);

export const rateLimitCounters = pgTable(
  "rate_limit_counters",
  {
    keyHash: varchar("key_hash", { length: 64 }).primaryKey(),
    hits: integer("hits").notNull(),
    resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("rate_limit_counters_reset_idx").on(table.resetAt)],
);
