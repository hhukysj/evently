CREATE TYPE "venue_claim_status" AS ENUM ('pending', 'approved', 'rejected', 'revoked');--> statement-breakpoint
CREATE TYPE "service_listing_visibility" AS ENUM ('standard', 'reduced');--> statement-breakpoint
ALTER TYPE "professional_profile_status" ADD VALUE 'published';--> statement-breakpoint
ALTER TYPE "notification_type" ADD VALUE 'event_brief_quote_received';--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "event_brief_venue_id" uuid;--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_parent_context_consistent";--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_event_brief_venue_fk" FOREIGN KEY ("event_brief_id", "event_brief_venue_id") REFERENCES "event_brief_venues"("event_brief_id", "venue_id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_parent_context_consistent" CHECK (("booking_request_id" IS NOT NULL AND "event_brief_id" IS NULL AND "event_brief_venue_id" IS NULL) OR ("booking_request_id" IS NULL AND "event_brief_id" IS NOT NULL AND ("type"::text <> 'event_brief_quote_received' OR "event_brief_venue_id" IS NOT NULL)));--> statement-breakpoint
DROP INDEX "notifications_event_brief_recipient_type_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_event_brief_recipient_type_unique" ON "notifications" USING btree ("event_brief_id", "recipient_user_id", "type") WHERE "event_brief_id" IS NOT NULL AND "event_brief_venue_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_event_brief_venue_recipient_type_unique" ON "notifications" USING btree ("event_brief_id", "event_brief_venue_id", "recipient_user_id", "type") WHERE "event_brief_venue_id" IS NOT NULL;--> statement-breakpoint

ALTER TABLE "professional_profiles" ADD COLUMN "supplier_gallery" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "professional_profiles" ADD COLUMN "supplier_promotions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "professional_profiles" ADD CONSTRAINT "professional_profiles_supplier_gallery_shape" CHECK (jsonb_typeof("supplier_gallery") = 'array' AND jsonb_array_length("supplier_gallery") <= 12);--> statement-breakpoint
ALTER TABLE "professional_profiles" ADD CONSTRAINT "professional_profiles_supplier_promotions_shape" CHECK (jsonb_typeof("supplier_promotions") = 'array' AND jsonb_array_length("supplier_promotions") <= 20);--> statement-breakpoint

ALTER TABLE "service_listings" ADD COLUMN "visibility" "service_listing_visibility" DEFAULT 'standard' NOT NULL;--> statement-breakpoint
CREATE INDEX "service_listings_standard_public_idx" ON "service_listings" USING btree ("visibility", "created_at", "id") WHERE "publication_status" = 'published' AND "moderation_status" = 'visible' AND "visibility" = 'standard';--> statement-breakpoint

CREATE TABLE "venue_claims" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "venue_id" uuid NOT NULL,
  "professional_profile_id" uuid NOT NULL,
  "status" "venue_claim_status" DEFAULT 'pending' NOT NULL,
  "business_role" varchar(120) NOT NULL,
  "verification_note" varchar(1000),
  "is_demo_auto_approved" boolean DEFAULT false NOT NULL,
  "reviewed_by_user_id" uuid,
  "reviewed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "venue_claims_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE RESTRICT,
  CONSTRAINT "venue_claims_professional_profile_id_professional_profiles_id_fk" FOREIGN KEY ("professional_profile_id") REFERENCES "professional_profiles"("id") ON DELETE RESTRICT,
  CONSTRAINT "venue_claims_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT,
  CONSTRAINT "venue_claims_review_state_consistent" CHECK (
    ("status" = 'pending' AND "reviewed_at" IS NULL AND "reviewed_by_user_id" IS NULL AND "is_demo_auto_approved" = false)
    OR ("status" = 'approved' AND "reviewed_at" IS NOT NULL AND (("is_demo_auto_approved" = true AND "reviewed_by_user_id" IS NULL) OR ("is_demo_auto_approved" = false AND "reviewed_by_user_id" IS NOT NULL)))
    OR ("status" IN ('rejected', 'revoked') AND "reviewed_at" IS NOT NULL AND "reviewed_by_user_id" IS NOT NULL AND "is_demo_auto_approved" = false)
  ),
  CONSTRAINT "venue_claims_business_role_nonblank" CHECK (char_length(btrim("business_role")) BETWEEN 2 AND 120)
);--> statement-breakpoint
CREATE UNIQUE INDEX "venue_claims_venue_profile_unique" ON "venue_claims" USING btree ("venue_id", "professional_profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "venue_claims_one_approved_per_venue_unique" ON "venue_claims" USING btree ("venue_id") WHERE "status" = 'approved';--> statement-breakpoint
CREATE INDEX "venue_claims_profile_status_created_idx" ON "venue_claims" USING btree ("professional_profile_id", "status", "created_at");--> statement-breakpoint
CREATE INDEX "venue_claims_venue_status_idx" ON "venue_claims" USING btree ("venue_id", "status");
