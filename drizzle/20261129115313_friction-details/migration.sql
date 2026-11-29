CREATE TABLE "friction_detail" (
	"friction_id" bigint PRIMARY KEY,
	"shell" boolean,
	"input" text,
	"output" text NOT NULL,
	"output_head" text
);
--> statement-breakpoint
ALTER TABLE "friction_detail" ADD CONSTRAINT "friction_detail_friction_id_friction_id_fkey" FOREIGN KEY ("friction_id") REFERENCES "friction"("id") ON DELETE CASCADE;