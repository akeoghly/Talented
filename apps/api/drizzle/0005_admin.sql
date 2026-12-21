CREATE TABLE "acra_checks" (
	"org_id" text PRIMARY KEY NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"found" boolean,
	"entity_name" text,
	"entity_status" text,
	"name_matches" boolean,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "admin_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "admins" (
	"email" text PRIMARY KEY NOT NULL,
	"totp_secret" text,
	"last_totp_step" integer,
	"pending_totp_secret" text,
	"enrol_token_hash" text,
	"enrol_expires_at" timestamp with time zone,
	"enrolled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "acra_checks" ADD CONSTRAINT "acra_checks_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_email_admins_email_fk" FOREIGN KEY ("email") REFERENCES "public"."admins"("email") ON DELETE no action ON UPDATE no action;