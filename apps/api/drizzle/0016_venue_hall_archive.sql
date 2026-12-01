ALTER TYPE "public"."admin_action" ADD VALUE 'restore_venue_hall';--> statement-breakpoint
ALTER TABLE "public"."venue_halls" ADD COLUMN "archived_at" timestamp with time zone;
