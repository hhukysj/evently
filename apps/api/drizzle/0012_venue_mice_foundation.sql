CREATE TYPE "public"."market_segment" AS ENUM('corporate', 'social', 'both');--> statement-breakpoint
CREATE TYPE "public"."event_brief_segment" AS ENUM('corporate', 'social');--> statement-breakpoint
CREATE TYPE "public"."venue_category" AS ENUM('five_star', 'four_star', 'business_hotel', 'resort');--> statement-breakpoint
CREATE TYPE "public"."venue_room_data_source" AS ENUM('hotel', 'cvent', 'manual', 'adjacent', 'unverified');--> statement-breakpoint
CREATE TYPE "public"."venue_photo_license_status" AS ENUM('unreviewed', 'approved', 'blocked');--> statement-breakpoint
CREATE TYPE "public"."venue_data_confidence" AS ENUM('hotel_published', 'indicative');--> statement-breakpoint
CREATE TYPE "public"."venue_hall_space_type" AS ENUM('hall', 'outdoor_flexible', 'prefunction_not_independent');--> statement-breakpoint
CREATE TYPE "public"."venue_hall_verification_kind" AS ENUM('official_chart', 'official_schedule_pending', 'cvent_secondary', 'cvent_provisional', 'manual');--> statement-breakpoint
CREATE TYPE "public"."event_brief_status" AS ENUM('draft', 'submitted', 'withdrawn');--> statement-breakpoint
CREATE TYPE "public"."venue_import_format" AS ENUM('csv', 'xlsx');--> statement-breakpoint
CREATE TYPE "public"."venue_import_status" AS ENUM('previewed', 'applied', 'undone', 'rejected');--> statement-breakpoint

ALTER TYPE "public"."admin_action" ADD VALUE 'create_venue';--> statement-breakpoint
ALTER TYPE "public"."admin_action" ADD VALUE 'update_venue';--> statement-breakpoint
ALTER TYPE "public"."admin_action" ADD VALUE 'hide_venue';--> statement-breakpoint
ALTER TYPE "public"."admin_action" ADD VALUE 'restore_venue';--> statement-breakpoint
ALTER TYPE "public"."admin_action" ADD VALUE 'create_venue_hall';--> statement-breakpoint
ALTER TYPE "public"."admin_action" ADD VALUE 'update_venue_hall';--> statement-breakpoint
ALTER TYPE "public"."admin_action" ADD VALUE 'delete_venue_hall';--> statement-breakpoint
ALTER TYPE "public"."admin_action" ADD VALUE 'apply_venue_import';--> statement-breakpoint
ALTER TYPE "public"."admin_action" ADD VALUE 'undo_venue_import';--> statement-breakpoint
ALTER TYPE "public"."admin_action" ADD VALUE 'update_event_brief_status';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'event_brief_submitted';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'event_brief_status_changed';--> statement-breakpoint
ALTER TYPE "public"."report_target_type" ADD VALUE 'venue';--> statement-breakpoint
ALTER TYPE "public"."report_target_type" ADD VALUE 'venue_hall';--> statement-breakpoint

ALTER TABLE "service_categories" ADD COLUMN "segment" "market_segment";--> statement-breakpoint
ALTER TABLE "professional_profiles" ADD COLUMN "tagline" varchar(180);--> statement-breakpoint
ALTER TABLE "professional_profiles" ADD COLUMN "specialties" text[];--> statement-breakpoint
ALTER TABLE "professional_profiles" ADD COLUMN "service_areas" text[];--> statement-breakpoint
ALTER TABLE "professional_profiles" ADD COLUMN "years_experience" integer;--> statement-breakpoint
ALTER TABLE "professional_profiles" ADD COLUMN "team_size" integer;--> statement-breakpoint
ALTER TABLE "professional_profiles" ADD COLUMN "website_url" varchar(2048);--> statement-breakpoint
ALTER TABLE "professional_profiles" ADD COLUMN "price_note" varchar(300);--> statement-breakpoint
ALTER TABLE "professional_profiles" ADD COLUMN "is_sample" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "professional_profiles" ADD COLUMN "sample_set_key" varchar(120);--> statement-breakpoint
ALTER TABLE "professional_profiles" ADD CONSTRAINT "professional_profiles_years_experience_nonnegative" CHECK ("years_experience" IS NULL OR "years_experience" >= 0);--> statement-breakpoint
ALTER TABLE "professional_profiles" ADD CONSTRAINT "professional_profiles_team_size_positive" CHECK ("team_size" IS NULL OR "team_size" > 0);--> statement-breakpoint
ALTER TABLE "professional_profiles" ADD CONSTRAINT "professional_profiles_sample_key_consistent" CHECK (("is_sample" = true AND "sample_set_key" IS NOT NULL) OR ("is_sample" = false AND "sample_set_key" IS NULL));--> statement-breakpoint

ALTER TABLE "service_listings" ADD COLUMN "price_unit" varchar(80);--> statement-breakpoint
ALTER TABLE "service_listings" ADD COLUMN "is_sample" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "service_listings" ADD COLUMN "sample_set_key" varchar(120);--> statement-breakpoint
ALTER TABLE "service_listings" ADD CONSTRAINT "service_listings_sample_key_consistent" CHECK (("is_sample" = true AND "sample_set_key" IS NOT NULL) OR ("is_sample" = false AND "sample_set_key" IS NULL));--> statement-breakpoint

CREATE TABLE "portfolio_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"professional_profile_id" uuid NOT NULL,
	"title" varchar(160) NOT NULL,
	"type" varchar(64) NOT NULL,
	"city" varchar(120),
	"description" varchar(1200),
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"sample_set_key" varchar(120),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portfolio_items_sort_order_nonnegative" CHECK ("sort_order" >= 0),
	CONSTRAINT "portfolio_items_sample_key_consistent" CHECK (("is_sample" = true AND "sample_set_key" IS NOT NULL) OR ("is_sample" = false AND "sample_set_key" IS NULL))
);--> statement-breakpoint
ALTER TABLE "portfolio_items" ADD CONSTRAINT "portfolio_items_professional_profile_id_professional_profiles_id_fk" FOREIGN KEY ("professional_profile_id") REFERENCES "public"."professional_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "portfolio_items_profile_sort_idx" ON "portfolio_items" USING btree ("professional_profile_id", "sort_order", "created_at", "id");--> statement-breakpoint

CREATE TABLE "venues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legacy_venueiq_id" integer,
	"name" varchar(200) NOT NULL,
	"city" varchar(120) NOT NULL,
	"area" varchar(300) NOT NULL,
	"category" "venue_category" NOT NULL,
	"guest_rooms" integer,
	"room_data_source" "venue_room_data_source" DEFAULT 'unverified' NOT NULL,
	"adjacent_hotel_rooms" integer,
	"max_event_capacity" integer DEFAULT 0 NOT NULL,
	"capacity_verified" boolean DEFAULT false NOT NULL,
	"capacity_note" text,
	"indicative_rate_inr" integer,
	"has_breakout_rooms" boolean,
	"has_outdoor_space" boolean DEFAULT false NOT NULL,
	"venue_summary" text,
	"photo_url" varchar(2048),
	"photo_source_domain" varchar(255),
	"photo_license_status" "venue_photo_license_status" DEFAULT 'unreviewed' NOT NULL,
	"source_status_label" varchar(300),
	"source_url" varchar(2048),
	"rooms_source_url" varchar(2048),
	"rooms_source_note" text,
	"rooms_verified" boolean DEFAULT false NOT NULL,
	"capacity_source_url" varchar(2048),
	"data_confidence" "venue_data_confidence" DEFAULT 'indicative' NOT NULL,
	"cvent_url" varchar(2048),
	"cvent_retrieved_on" date,
	"cvent_rooms" integer,
	"cvent_meeting_space_sqft" numeric(12, 2),
	"cvent_meeting_rooms" integer,
	"cvent_largest_room_sqft" numeric(12, 2),
	"cvent_note" text,
	"cvent_rooms_conflict" boolean DEFAULT false NOT NULL,
	"cvent_meeting_space_inconsistent" boolean DEFAULT false NOT NULL,
	"room_source_issue" boolean DEFAULT false NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"sample_set_key" varchar(120),
	"is_published" boolean DEFAULT true NOT NULL,
	"moderation_status" "service_listing_moderation_status" DEFAULT 'visible' NOT NULL,
	"created_by_user_id" uuid,
	"updated_by_user_id" uuid,
	"source_record" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "venues_legacy_venueiq_id_positive" CHECK ("legacy_venueiq_id" IS NULL OR "legacy_venueiq_id" > 0),
	CONSTRAINT "venues_guest_rooms_nonnegative" CHECK ("guest_rooms" IS NULL OR "guest_rooms" >= 0),
	CONSTRAINT "venues_adjacent_hotel_rooms_nonnegative" CHECK ("adjacent_hotel_rooms" IS NULL OR "adjacent_hotel_rooms" >= 0),
	CONSTRAINT "venues_capacity_nonnegative" CHECK ("max_event_capacity" >= 0),
	CONSTRAINT "venues_rate_nonnegative" CHECK ("indicative_rate_inr" IS NULL OR "indicative_rate_inr" >= 0),
	CONSTRAINT "venues_cvent_rooms_nonnegative" CHECK ("cvent_rooms" IS NULL OR "cvent_rooms" >= 0),
	CONSTRAINT "venues_cvent_meeting_rooms_nonnegative" CHECK ("cvent_meeting_rooms" IS NULL OR "cvent_meeting_rooms" >= 0),
	CONSTRAINT "venues_cvent_space_nonnegative" CHECK (("cvent_meeting_space_sqft" IS NULL OR "cvent_meeting_space_sqft" >= 0) AND ("cvent_largest_room_sqft" IS NULL OR "cvent_largest_room_sqft" >= 0)),
	CONSTRAINT "venues_source_urls_https" CHECK (("source_url" IS NULL OR "source_url" ~ '^https://') AND ("rooms_source_url" IS NULL OR "rooms_source_url" ~ '^https://') AND ("capacity_source_url" IS NULL OR "capacity_source_url" ~ '^https://') AND ("cvent_url" IS NULL OR "cvent_url" ~ '^https://')),
	CONSTRAINT "venues_sample_key_consistent" CHECK (("is_sample" = true AND "sample_set_key" IS NOT NULL) OR ("is_sample" = false AND "sample_set_key" IS NULL)),
	CONSTRAINT "venues_name_city_nonblank" CHECK (char_length(btrim("name")) BETWEEN 1 AND 200 AND char_length(btrim("city")) BETWEEN 1 AND 120)
);--> statement-breakpoint
ALTER TABLE "venues" ADD CONSTRAINT "venues_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venues" ADD CONSTRAINT "venues_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "venues_legacy_venueiq_id_unique" ON "venues" USING btree ("legacy_venueiq_id");--> statement-breakpoint
CREATE INDEX "venues_city_idx" ON "venues" USING btree ("city");--> statement-breakpoint
CREATE INDEX "venues_category_idx" ON "venues" USING btree ("category");--> statement-breakpoint
CREATE INDEX "venues_capacity_idx" ON "venues" USING btree ("max_event_capacity");--> statement-breakpoint
CREATE INDEX "venues_publication_moderation_idx" ON "venues" USING btree ("is_published", "moderation_status");--> statement-breakpoint

CREATE TABLE "venue_halls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venue_id" uuid NOT NULL,
	"hall_key" varchar(32) NOT NULL,
	"name" varchar(240) NOT NULL,
	"length_ft" numeric(10, 2),
	"width_ft" numeric(10, 2),
	"height_ft" numeric(10, 2),
	"area_sqft" numeric(12, 2),
	"theatre" integer,
	"classroom" integer,
	"banquet" integer,
	"ushape" integer,
	"boardroom" integer,
	"conference" integer,
	"cluster" integer,
	"reception" integer,
	"level" varchar(120),
	"divisibility_note" text,
	"space_type" "venue_hall_space_type" DEFAULT 'hall' NOT NULL,
	"verification_kind" "venue_hall_verification_kind",
	"verification_label" varchar(300),
	"hall_source_url" varchar(2048),
	"source_system" varchar(120),
	"cvent_crosscheck_url" varchar(2048),
	"photo_url" varchar(2048),
	"photo_license_status" "venue_photo_license_status" DEFAULT 'unreviewed' NOT NULL,
	"verified_at" timestamp with time zone,
	"is_cvent_record" boolean DEFAULT false NOT NULL,
	"manually_edited" boolean DEFAULT false NOT NULL,
	"cvent_disagreed_fields" text[],
	"cvent_fallback_fields" text[],
	"cvent_provisional_replacements" text[],
	"cvent_crosscheck" jsonb,
	"duplicate_of_hall_id" uuid,
	"duplicate_of_label" varchar(240),
	"source_anomaly" text,
	"dimension_note" text,
	"data_quality_note" text,
	"is_sample" boolean DEFAULT false NOT NULL,
	"sample_set_key" varchar(120),
	"source_record" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "venue_halls_duplicate_not_self" CHECK ("duplicate_of_hall_id" IS NULL OR "duplicate_of_hall_id" <> "id"),
	CONSTRAINT "venue_halls_sample_key_consistent" CHECK (("is_sample" = true AND "sample_set_key" IS NOT NULL) OR ("is_sample" = false AND "sample_set_key" IS NULL)),
	CONSTRAINT "venue_halls_dimensions_nonnegative" CHECK (("length_ft" IS NULL OR "length_ft" >= 0) AND ("width_ft" IS NULL OR "width_ft" >= 0) AND ("height_ft" IS NULL OR "height_ft" >= 0) AND ("area_sqft" IS NULL OR "area_sqft" >= 0)),
	CONSTRAINT "venue_halls_capacities_nonnegative" CHECK (("theatre" IS NULL OR "theatre" >= 0) AND ("classroom" IS NULL OR "classroom" >= 0) AND ("banquet" IS NULL OR "banquet" >= 0) AND ("ushape" IS NULL OR "ushape" >= 0) AND ("boardroom" IS NULL OR "boardroom" >= 0) AND ("conference" IS NULL OR "conference" >= 0) AND ("cluster" IS NULL OR "cluster" >= 0) AND ("reception" IS NULL OR "reception" >= 0)),
	CONSTRAINT "venue_halls_source_url_https" CHECK (("hall_source_url" IS NULL OR "hall_source_url" ~ '^https://') AND ("cvent_crosscheck_url" IS NULL OR "cvent_crosscheck_url" ~ '^https://') AND ("photo_url" IS NULL OR "photo_url" ~ '^https://'))
);--> statement-breakpoint
ALTER TABLE "venue_halls" ADD CONSTRAINT "venue_halls_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_halls" ADD CONSTRAINT "venue_halls_duplicate_of_hall_id_venue_halls_id_fk" FOREIGN KEY ("duplicate_of_hall_id") REFERENCES "public"."venue_halls"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "venue_halls_hall_key_unique" ON "venue_halls" USING btree ("hall_key");--> statement-breakpoint
CREATE INDEX "venue_halls_venue_name_idx" ON "venue_halls" USING btree ("venue_id", "name");--> statement-breakpoint
CREATE INDEX "venue_halls_venue_space_type_idx" ON "venue_halls" USING btree ("venue_id", "space_type");--> statement-breakpoint
CREATE INDEX "venue_halls_duplicate_idx" ON "venue_halls" USING btree ("duplicate_of_hall_id");--> statement-breakpoint
CREATE INDEX "venue_halls_theatre_idx" ON "venue_halls" USING btree ("theatre") WHERE "duplicate_of_hall_id" IS NULL;--> statement-breakpoint
CREATE INDEX "venue_halls_area_idx" ON "venue_halls" USING btree ("area_sqft") WHERE "duplicate_of_hall_id" IS NULL;--> statement-breakpoint

CREATE TABLE "event_briefs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"segment" "event_brief_segment" NOT NULL,
	"event_name" varchar(160) NOT NULL,
	"city" varchar(120) NOT NULL,
	"event_date" date NOT NULL,
	"timezone" varchar(100) NOT NULL,
	"expected_guests" integer NOT NULL,
	"room_nights" integer,
	"budget_inr" integer,
	"requirements" varchar(4000),
	"status" "event_brief_status" DEFAULT 'draft' NOT NULL,
	"submitted_at" timestamp with time zone,
	"idempotency_key" varchar(120) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_briefs_guests_positive" CHECK ("expected_guests" >= 1),
	CONSTRAINT "event_briefs_room_nights_nonnegative" CHECK ("room_nights" IS NULL OR "room_nights" >= 0),
	CONSTRAINT "event_briefs_budget_nonnegative" CHECK ("budget_inr" IS NULL OR "budget_inr" >= 0),
	CONSTRAINT "event_briefs_event_name_city_nonblank" CHECK (char_length(btrim("event_name")) BETWEEN 1 AND 160 AND char_length(btrim("city")) BETWEEN 1 AND 120),
	CONSTRAINT "event_briefs_submission_state_consistent" CHECK (("status" = 'draft' AND "submitted_at" IS NULL) OR ("status" <> 'draft' AND "submitted_at" IS NOT NULL))
);--> statement-breakpoint
ALTER TABLE "event_briefs" ADD CONSTRAINT "event_briefs_customer_id_users_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_briefs_customer_idempotency_unique" ON "event_briefs" USING btree ("customer_id", "idempotency_key");--> statement-breakpoint
CREATE INDEX "event_briefs_customer_created_idx" ON "event_briefs" USING btree ("customer_id", "created_at", "id");--> statement-breakpoint
CREATE INDEX "event_briefs_status_created_idx" ON "event_briefs" USING btree ("status", "created_at", "id");--> statement-breakpoint

CREATE TABLE "event_brief_venues" (
	"event_brief_id" uuid NOT NULL,
	"venue_id" uuid NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_brief_venues_pk" PRIMARY KEY("event_brief_id", "venue_id"),
	CONSTRAINT "event_brief_venues_sort_order_range" CHECK ("sort_order" BETWEEN 1 AND 3)
);--> statement-breakpoint
ALTER TABLE "event_brief_venues" ADD CONSTRAINT "event_brief_venues_event_brief_id_event_briefs_id_fk" FOREIGN KEY ("event_brief_id") REFERENCES "public"."event_briefs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_brief_venues" ADD CONSTRAINT "event_brief_venues_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_brief_venues_sort_unique" ON "event_brief_venues" USING btree ("event_brief_id", "sort_order");--> statement-breakpoint
CREATE INDEX "event_brief_venues_venue_idx" ON "event_brief_venues" USING btree ("venue_id");--> statement-breakpoint

CREATE TABLE "venue_import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admin_user_id" uuid NOT NULL,
	"file_name" varchar(255) NOT NULL,
	"file_sha256" varchar(64) NOT NULL,
	"format" "venue_import_format" NOT NULL,
	"status" "venue_import_status" DEFAULT 'previewed' NOT NULL,
	"summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"before_snapshot" jsonb,
	"after_snapshot" jsonb,
	"snapshot_schema_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"applied_at" timestamp with time zone,
	"undone_at" timestamp with time zone,
	"undone_by_user_id" uuid,
	CONSTRAINT "venue_import_batches_sha256_format" CHECK ("file_sha256" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "venue_import_batches_snapshot_schema_version_positive" CHECK ("snapshot_schema_version" > 0),
	CONSTRAINT "venue_import_batches_summary_size_limit" CHECK (octet_length("summary"::text) <= 262144),
	CONSTRAINT "venue_import_batches_before_snapshot_size_limit" CHECK ("before_snapshot" IS NULL OR octet_length("before_snapshot"::text) <= 5242880),
	CONSTRAINT "venue_import_batches_after_snapshot_size_limit" CHECK ("after_snapshot" IS NULL OR octet_length("after_snapshot"::text) <= 5242880),
	CONSTRAINT "venue_import_batches_state_consistent" CHECK (("status" IN ('previewed', 'rejected') AND "applied_at" IS NULL AND "undone_at" IS NULL AND "undone_by_user_id" IS NULL AND "before_snapshot" IS NULL AND "after_snapshot" IS NULL) OR ("status" = 'applied' AND "applied_at" IS NOT NULL AND "undone_at" IS NULL AND "undone_by_user_id" IS NULL AND "before_snapshot" IS NOT NULL AND "after_snapshot" IS NOT NULL) OR ("status" = 'undone' AND "applied_at" IS NOT NULL AND "undone_at" IS NOT NULL AND "undone_by_user_id" IS NOT NULL AND "before_snapshot" IS NOT NULL AND "after_snapshot" IS NOT NULL))
);--> statement-breakpoint
ALTER TABLE "venue_import_batches" ADD CONSTRAINT "venue_import_batches_admin_user_id_users_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_import_batches" ADD CONSTRAINT "venue_import_batches_undone_by_user_id_users_id_fk" FOREIGN KEY ("undone_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "venue_import_batches_admin_created_idx" ON "venue_import_batches" USING btree ("admin_user_id", "created_at", "id");--> statement-breakpoint
CREATE INDEX "venue_import_batches_status_created_idx" ON "venue_import_batches" USING btree ("status", "created_at", "id");--> statement-breakpoint

ALTER TABLE "notifications" ALTER COLUMN "booking_request_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "event_brief_id" uuid;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_event_brief_id_event_briefs_id_fk" FOREIGN KEY ("event_brief_id") REFERENCES "public"."event_briefs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_parent_context_consistent" CHECK (("booking_request_id" IS NOT NULL AND "event_brief_id" IS NULL) OR ("booking_request_id" IS NULL AND "event_brief_id" IS NOT NULL));--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_event_brief_recipient_type_unique" ON "notifications" USING btree ("event_brief_id", "recipient_user_id", "type") WHERE "event_brief_id" IS NOT NULL;--> statement-breakpoint

ALTER TABLE "admin_audit_logs" ADD COLUMN "venue_id" uuid;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD COLUMN "venue_hall_id" uuid;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD COLUMN "venue_import_batch_id" uuid;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD COLUMN "event_brief_id" uuid;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_venue_hall_id_venue_halls_id_fk" FOREIGN KEY ("venue_hall_id") REFERENCES "public"."venue_halls"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_venue_import_batch_id_venue_import_batches_id_fk" FOREIGN KEY ("venue_import_batch_id") REFERENCES "public"."venue_import_batches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_event_brief_id_event_briefs_id_fk" FOREIGN KEY ("event_brief_id") REFERENCES "public"."event_briefs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_audit_logs_venue_created_idx" ON "admin_audit_logs" USING btree ("venue_id", "created_at");--> statement-breakpoint
CREATE INDEX "admin_audit_logs_venue_hall_created_idx" ON "admin_audit_logs" USING btree ("venue_hall_id", "created_at");--> statement-breakpoint
CREATE INDEX "admin_audit_logs_venue_import_created_idx" ON "admin_audit_logs" USING btree ("venue_import_batch_id", "created_at");--> statement-breakpoint
CREATE INDEX "admin_audit_logs_event_brief_created_idx" ON "admin_audit_logs" USING btree ("event_brief_id", "created_at");
