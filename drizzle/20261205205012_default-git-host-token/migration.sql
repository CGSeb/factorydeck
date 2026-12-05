CREATE TABLE "default_git_host_token" (
	"host" text PRIMARY KEY,
	"token_ciphertext" text,
	"set_at" timestamp with time zone,
	"set_by" bigint,
	"removals" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "default_git_host_token_host" CHECK ("host" in ('github.com', 'gitlab.com'))
);
--> statement-breakpoint
ALTER TABLE "default_git_host_token" ADD CONSTRAINT "default_git_host_token_set_by_account_id_fkey" FOREIGN KEY ("set_by") REFERENCES "account"("id") ON DELETE SET NULL;