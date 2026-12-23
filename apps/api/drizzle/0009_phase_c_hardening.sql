ALTER TABLE "orgs" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "view_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "last_viewed_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "applications_talent_idx" ON "applications" USING btree ("talent_id");--> statement-breakpoint
CREATE INDEX "applications_casting_idx" ON "applications" USING btree ("casting_id");--> statement-breakpoint
CREATE INDEX "castings_org_idx" ON "castings" USING btree ("posted_by_org_id");--> statement-breakpoint
CREATE INDEX "messages_sender_idx" ON "messages" USING btree ("sender_id");--> statement-breakpoint
CREATE INDEX "packages_agency_idx" ON "packages" USING btree ("agency_id");--> statement-breakpoint
CREATE INDEX "push_tokens_user_idx" ON "push_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "representations_agency_idx" ON "representations" USING btree ("agency_id");--> statement-breakpoint
CREATE INDEX "threads_participants_idx" ON "threads" USING gin ("participant_ids" jsonb_path_ops);--> statement-breakpoint
CREATE INDEX "threads_casting_idx" ON "threads" USING btree ("casting_id");--> statement-breakpoint
CREATE INDEX "users_org_idx" ON "users" USING btree ("org_id");