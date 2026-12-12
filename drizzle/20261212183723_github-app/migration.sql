CREATE TABLE "github_app" (
	"host" text PRIMARY KEY,
	"app_id" bigint,
	"slug" text,
	"name" text,
	"owner_login" text,
	"owner_type" text,
	"html_url" text,
	"client_id" text,
	"private_key_ciphertext" text,
	"client_secret_ciphertext" text,
	"created_at" timestamp with time zone,
	"created_by" bigint,
	"removals" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "github_app_host" CHECK ("host" = 'github.com'),
	CONSTRAINT "github_app_set_together" CHECK (num_nulls("app_id", "slug", "name", "owner_login", "owner_type", "html_url", "client_id", "private_key_ciphertext", "client_secret_ciphertext", "created_at") in (0, 10))
);
--> statement-breakpoint
CREATE TABLE "github_app_repository" (
	"remote" text PRIMARY KEY,
	"installation_id" bigint,
	"checked_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "github_app" ADD CONSTRAINT "github_app_created_by_account_id_fkey" FOREIGN KEY ("created_by") REFERENCES "account"("id") ON DELETE SET NULL;