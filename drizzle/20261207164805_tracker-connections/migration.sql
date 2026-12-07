CREATE TABLE "tracker_connection" (
	"id" bigserial PRIMARY KEY,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"site" text NOT NULL,
	"default_scope" text NOT NULL,
	"email" text,
	"token_ciphertext" text NOT NULL,
	"token_set_at" timestamp with time zone NOT NULL,
	"token_set_by" bigint,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" bigint,
	CONSTRAINT "tracker_connection_kind" CHECK ("kind" in ('linear', 'jira')),
	CONSTRAINT "tracker_connection_name_check" CHECK (char_length("name") between 1 and 60)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "tracker_connection_name_unique" ON "tracker_connection" (lower("name"));--> statement-breakpoint
ALTER TABLE "tracker_connection" ADD CONSTRAINT "tracker_connection_token_set_by_account_id_fkey" FOREIGN KEY ("token_set_by") REFERENCES "account"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "tracker_connection" ADD CONSTRAINT "tracker_connection_created_by_account_id_fkey" FOREIGN KEY ("created_by") REFERENCES "account"("id") ON DELETE SET NULL;