CREATE TABLE "runner_token" (
	"id" bigserial PRIMARY KEY,
	"name" text NOT NULL,
	"hash" text NOT NULL UNIQUE,
	"created_by" bigint NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "runner_token_name_check" CHECK (char_length("name") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "runner" ADD COLUMN "token_id" bigint;--> statement-breakpoint
ALTER TABLE "runner" ALTER COLUMN "connection_id" DROP NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "runner_token_name_unique_per_token" ON "runner" ("token_id",lower("name")) WHERE "token_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "runner_token_name_unique" ON "runner_token" (lower("name"));--> statement-breakpoint
CREATE INDEX "runner_token_created_by_index" ON "runner_token" ("created_by");--> statement-breakpoint
ALTER TABLE "runner" ADD CONSTRAINT "runner_token_id_runner_token_id_fkey" FOREIGN KEY ("token_id") REFERENCES "runner_token"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "runner_token" ADD CONSTRAINT "runner_token_created_by_account_id_fkey" FOREIGN KEY ("created_by") REFERENCES "account"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "runner" ADD CONSTRAINT "runner_owner_check" CHECK (("connection_id" is null) <> ("token_id" is null));