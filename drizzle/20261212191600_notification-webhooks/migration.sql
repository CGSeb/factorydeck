CREATE TABLE "notification_delivery" (
	"id" bigserial PRIMARY KEY,
	"webhook_id" bigint NOT NULL,
	"event" text NOT NULL,
	"event_key" text NOT NULL,
	"message" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"failed_at" timestamp with time zone,
	"error" text,
	CONSTRAINT "notification_delivery_key" UNIQUE("webhook_id","event","event_key"),
	CONSTRAINT "notification_delivery_event" CHECK ("event" in ('job-failed', 'merged', 'merge-refused', 'waiting', 'test')),
	CONSTRAINT "notification_delivery_event_key_length" CHECK (char_length("event_key") between 1 and 300),
	CONSTRAINT "notification_delivery_attempts" CHECK ("attempts" between 0 and 3),
	CONSTRAINT "notification_delivery_error" CHECK (char_length("error") <= 200)
);
--> statement-breakpoint
CREATE TABLE "notification_webhook" (
	"id" bigserial PRIMARY KEY,
	"project_id" bigint NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"url_ciphertext" text NOT NULL,
	"url_hint" text NOT NULL,
	"events" text[] NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" bigint,
	"last_success_at" timestamp with time zone,
	"last_failure_at" timestamp with time zone,
	"last_failure" text,
	CONSTRAINT "notification_webhook_kind" CHECK ("kind" in ('slack', 'discord', 'generic')),
	CONSTRAINT "notification_webhook_name" CHECK (char_length("name") between 1 and 60),
	CONSTRAINT "notification_webhook_url_hint" CHECK (char_length("url_hint") <= 120),
	CONSTRAINT "notification_webhook_events" CHECK (cardinality("events") > 0 and "events" <@ array['job-failed', 'merged', 'merge-refused', 'waiting']::text[]),
	CONSTRAINT "notification_webhook_last_failure" CHECK (char_length("last_failure") <= 200)
);
--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "notify_since" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "notification_delivery_due_idx" ON "notification_delivery" ("next_attempt_at") WHERE "sent_at" is null and "failed_at" is null;--> statement-breakpoint
CREATE INDEX "notification_delivery_created_idx" ON "notification_delivery" ("created_at");--> statement-breakpoint
CREATE INDEX "notification_webhook_project_idx" ON "notification_webhook" ("project_id");--> statement-breakpoint
ALTER TABLE "notification_delivery" ADD CONSTRAINT "notification_delivery_webhook_id_notification_webhook_id_fkey" FOREIGN KEY ("webhook_id") REFERENCES "notification_webhook"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "notification_webhook" ADD CONSTRAINT "notification_webhook_project_id_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "project"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "notification_webhook" ADD CONSTRAINT "notification_webhook_created_by_account_id_fkey" FOREIGN KEY ("created_by") REFERENCES "account"("id") ON DELETE SET NULL;