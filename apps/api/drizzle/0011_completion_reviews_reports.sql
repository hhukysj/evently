ALTER TYPE "public"."booking_request_status" ADD VALUE 'completed';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'booking_request_completed';--> statement-breakpoint
ALTER TYPE "public"."admin_action" ADD VALUE 'hide_review';--> statement-breakpoint
ALTER TYPE "public"."admin_action" ADD VALUE 'restore_review';--> statement-breakpoint
ALTER TYPE "public"."admin_action" ADD VALUE 'resolve_report';--> statement-breakpoint
ALTER TYPE "public"."admin_action" ADD VALUE 'dismiss_report';--> statement-breakpoint
ALTER TABLE "booking_requests" ADD COLUMN "completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "booking_requests" ADD COLUMN "completed_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_completed_by_user_id_users_id_fk" FOREIGN KEY ("completed_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_completion_metadata_valid" CHECK (("completed_at" IS NULL AND "completed_by_user_id" IS NULL) OR ("completed_at" IS NOT NULL AND "completed_by_user_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_single_terminal_metadata" CHECK ("cancelled_at" IS NULL OR "completed_at" IS NULL);--> statement-breakpoint
CREATE TYPE "public"."review_moderation_status" AS ENUM('published', 'hidden');--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_request_id" uuid NOT NULL,
	"customer_user_id" uuid NOT NULL,
	"professional_profile_id" uuid NOT NULL,
	"service_listing_id" uuid NOT NULL,
	"rating" integer NOT NULL,
	"comment" varchar(2000),
	"moderation_status" "review_moderation_status" DEFAULT 'published' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reviews_rating_range" CHECK ("rating" BETWEEN 1 AND 5),
	CONSTRAINT "reviews_comment_nonblank" CHECK ("comment" IS NULL OR char_length(btrim("comment")) BETWEEN 1 AND 2000)
);--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_booking_request_id_booking_requests_id_fk" FOREIGN KEY ("booking_request_id") REFERENCES "public"."booking_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_customer_user_id_users_id_fk" FOREIGN KEY ("customer_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_professional_profile_id_professional_profiles_id_fk" FOREIGN KEY ("professional_profile_id") REFERENCES "public"."professional_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_service_listing_id_service_listings_id_fk" FOREIGN KEY ("service_listing_id") REFERENCES "public"."service_listings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_booking_request_unique" ON "reviews" USING btree ("booking_request_id");--> statement-breakpoint
CREATE INDEX "reviews_professional_published_created_idx" ON "reviews" USING btree ("professional_profile_id", "created_at", "id") WHERE "moderation_status" = 'published';--> statement-breakpoint
CREATE INDEX "reviews_listing_published_created_idx" ON "reviews" USING btree ("service_listing_id", "created_at", "id") WHERE "moderation_status" = 'published';--> statement-breakpoint
CREATE INDEX "reviews_moderation_created_idx" ON "reviews" USING btree ("moderation_status", "created_at", "id");--> statement-breakpoint
CREATE TYPE "public"."report_target_type" AS ENUM('service_listing', 'review', 'user', 'support');--> statement-breakpoint
CREATE TYPE "public"."report_status" AS ENUM('pending', 'resolved', 'dismissed');--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_user_id" uuid NOT NULL,
	"target_type" "report_target_type" NOT NULL,
	"target_id" uuid,
	"description" varchar(2000) NOT NULL,
	"status" "report_status" DEFAULT 'pending' NOT NULL,
	"reviewer_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reports_target_consistent" CHECK (("target_type" = 'support' AND "target_id" IS NULL) OR ("target_type" <> 'support' AND "target_id" IS NOT NULL)),
	CONSTRAINT "reports_description_nonblank" CHECK (char_length(btrim("description")) BETWEEN 10 AND 2000),
	CONSTRAINT "reports_review_state_consistent" CHECK (("status" = 'pending' AND "reviewer_user_id" IS NULL AND "reviewed_at" IS NULL) OR ("status" IN ('resolved', 'dismissed') AND "reviewer_user_id" IS NOT NULL AND "reviewed_at" IS NOT NULL))
);--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporter_user_id_users_id_fk" FOREIGN KEY ("reporter_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_reviewer_user_id_users_id_fk" FOREIGN KEY ("reviewer_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reports_status_created_idx" ON "reports" USING btree ("status", "created_at", "id");--> statement-breakpoint
CREATE INDEX "reports_reporter_created_idx" ON "reports" USING btree ("reporter_user_id", "created_at");--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD COLUMN "review_id" uuid;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD COLUMN "report_id" uuid;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD COLUMN "review_moderation_reason" varchar(500);--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_audit_logs_review_created_idx" ON "admin_audit_logs" USING btree ("review_id", "created_at");--> statement-breakpoint
CREATE INDEX "admin_audit_logs_report_created_idx" ON "admin_audit_logs" USING btree ("report_id", "created_at");
