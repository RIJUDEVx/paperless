CREATE TABLE "account" (
	"id" text PRIMARY KEY,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL UNIQUE,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"email" text NOT NULL UNIQUE,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document" (
	"id" text PRIMARY KEY,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_version" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"document_id" text NOT NULL,
	"number" integer NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"failure_kind" text,
	"failure_reason" text,
	"parsed_text" text,
	"text_items" jsonb,
	"page_sizes" jsonb,
	"current_attempt_id" uuid,
	"original_filename" text NOT NULL,
	"byte_size" integer NOT NULL,
	"sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "extraction_attempt" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"version_id" uuid NOT NULL,
	"attempt_no" integer NOT NULL,
	"state" text DEFAULT 'queued' NOT NULL,
	"resumed_from_attempt_id" uuid,
	"claim_token" uuid,
	"lease_until" timestamp with time zone,
	"worker_id" text,
	"error_kind" text,
	"error" text,
	"prompt" text,
	"raw_response" text,
	"response_reusable" boolean DEFAULT false NOT NULL,
	"reused_response_from_attempt_id" uuid,
	"provider" text,
	"model" text,
	"usage" jsonb,
	"enqueued_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "value" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"version_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"field" text NOT NULL,
	"field_type" text NOT NULL,
	"value" text,
	"llm_value" text,
	"evidence" text,
	"gap_kind" text,
	"gap_reason" text,
	"ambiguous" boolean DEFAULT false NOT NULL,
	"locations" jsonb DEFAULT '[]' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "version_file" (
	"version_id" uuid PRIMARY KEY,
	"bytes" bytea NOT NULL
);
--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "account" ("user_id");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "session" ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" ("identifier");--> statement-breakpoint
CREATE UNIQUE INDEX "document_version_number_idx" ON "document_version" ("document_id","number");--> statement-breakpoint
CREATE INDEX "document_version_updated_at_idx" ON "document_version" ("updated_at");--> statement-breakpoint
CREATE INDEX "document_version_status_idx" ON "document_version" ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "extraction_attempt_no_idx" ON "extraction_attempt" ("version_id","attempt_no");--> statement-breakpoint
CREATE UNIQUE INDEX "extraction_attempt_live_idx" ON "extraction_attempt" ("version_id") WHERE "state" in ('queued', 'running');--> statement-breakpoint
CREATE INDEX "extraction_attempt_state_idx" ON "extraction_attempt" ("state");--> statement-breakpoint
CREATE UNIQUE INDEX "value_version_field_idx" ON "value" ("version_id","field");--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "document_version" ADD CONSTRAINT "document_version_document_id_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "document"("id");--> statement-breakpoint
ALTER TABLE "extraction_attempt" ADD CONSTRAINT "extraction_attempt_version_id_document_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "document_version"("id");--> statement-breakpoint
ALTER TABLE "value" ADD CONSTRAINT "value_version_id_document_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "document_version"("id");--> statement-breakpoint
ALTER TABLE "value" ADD CONSTRAINT "value_attempt_id_extraction_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "extraction_attempt"("id");--> statement-breakpoint
ALTER TABLE "version_file" ADD CONSTRAINT "version_file_version_id_document_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "document_version"("id");