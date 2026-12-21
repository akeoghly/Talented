DROP INDEX "orgs_uen_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "orgs_uen_verified_idx" ON "orgs" USING btree ("uen") WHERE verification = 'verified';--> statement-breakpoint
CREATE INDEX "orgs_uen_idx" ON "orgs" USING btree ("uen");