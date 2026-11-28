CREATE TABLE "review" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"value_id" uuid NOT NULL,
	"verdict" text NOT NULL,
	"corrected_value" text,
	"note" text,
	"reviewer_id" text NOT NULL,
	"reviewer_name" text NOT NULL,
	"carried_from_review_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "value" ADD COLUMN "previous_value_id" uuid;--> statement-breakpoint
ALTER TABLE "value" ADD COLUMN "changed" boolean;--> statement-breakpoint
CREATE INDEX "review_value_idx" ON "review" ("value_id","created_at");--> statement-breakpoint
ALTER TABLE "review" ADD CONSTRAINT "review_value_id_value_id_fkey" FOREIGN KEY ("value_id") REFERENCES "value"("id");