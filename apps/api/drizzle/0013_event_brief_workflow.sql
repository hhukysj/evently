CREATE TYPE "event_brief_venue_status" AS ENUM ('shortlisted', 'sent', 'quoted', 'declined', 'withdrawn');--> statement-breakpoint

ALTER TABLE "event_briefs" ADD COLUMN "event_type" varchar(120);--> statement-breakpoint
ALTER TABLE "event_briefs" ADD COLUMN "date_flexible" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "event_briefs" ADD COLUMN "guest_rooms_needed" integer;--> statement-breakpoint
ALTER TABLE "event_briefs" ADD COLUMN "catering_preference" varchar(500);--> statement-breakpoint
ALTER TABLE "event_briefs" ADD COLUMN "av_requirements" varchar(1000);--> statement-breakpoint
ALTER TABLE "event_briefs" ADD COLUMN "notes" varchar(3000);--> statement-breakpoint
ALTER TABLE "event_briefs" ADD COLUMN "withdrawn_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "event_briefs" ADD CONSTRAINT "event_briefs_guest_rooms_nonnegative" CHECK ("guest_rooms_needed" IS NULL OR "guest_rooms_needed" >= 0);--> statement-breakpoint
UPDATE "event_briefs" SET "withdrawn_at" = COALESCE("submitted_at", "updated_at") WHERE "status" = 'withdrawn';--> statement-breakpoint
ALTER TABLE "event_briefs" DROP CONSTRAINT "event_briefs_submission_state_consistent";--> statement-breakpoint
ALTER TABLE "event_briefs" ADD CONSTRAINT "event_briefs_submission_state_consistent" CHECK (("status" = 'draft' AND "submitted_at" IS NULL AND "withdrawn_at" IS NULL) OR ("status" = 'submitted' AND "submitted_at" IS NOT NULL AND "withdrawn_at" IS NULL) OR ("status" = 'withdrawn' AND "withdrawn_at" IS NOT NULL));--> statement-breakpoint

ALTER TABLE "event_brief_venues" ADD COLUMN "status" "event_brief_venue_status" DEFAULT 'shortlisted' NOT NULL;--> statement-breakpoint
ALTER TABLE "event_brief_venues" ADD COLUMN "status_updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "event_brief_venues" ADD COLUMN "response_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "event_brief_venues" ADD COLUMN "quote_amount_inr" integer;--> statement-breakpoint
ALTER TABLE "event_brief_venues" ADD COLUMN "response_note" varchar(2000);--> statement-breakpoint

ALTER TABLE "event_brief_venues" DROP CONSTRAINT "event_brief_venues_sort_order_range";--> statement-breakpoint
ALTER TABLE "event_brief_venues" ADD CONSTRAINT "event_brief_venues_sort_order_range" CHECK ("sort_order" BETWEEN 1 AND 3);--> statement-breakpoint
ALTER TABLE "event_brief_venues" ADD CONSTRAINT "event_brief_venues_quote_nonnegative" CHECK ("quote_amount_inr" IS NULL OR "quote_amount_inr" >= 0);--> statement-breakpoint
CREATE INDEX "event_brief_venues_status_updated_idx" ON "event_brief_venues" USING btree ("event_brief_id", "status", "status_updated_at");
