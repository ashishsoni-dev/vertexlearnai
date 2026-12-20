CREATE TYPE "public"."ai_provider_quota_metric" AS ENUM('rpm', 'tpm', 'rpd');--> statement-breakpoint
CREATE TYPE "public"."ai_provider_quota_reservation_status" AS ENUM('reserved', 'settled', 'unknown');--> statement-breakpoint
CREATE TABLE "provider_quota_buckets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" varchar(32) NOT NULL,
	"model_id" varchar(100) NOT NULL,
	"scope_key" varchar(128) NOT NULL,
	"metric" "ai_provider_quota_metric" NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"window_end" timestamp with time zone NOT NULL,
	"limit_units" bigint NOT NULL,
	"warning_units" bigint NOT NULL,
	"hard_stop_units" bigint NOT NULL,
	"used_units" bigint DEFAULT 0 NOT NULL,
	"reserved_units" bigint DEFAULT 0 NOT NULL,
	"policy_fingerprint" varchar(64) NOT NULL,
	"policy_verified_at" timestamp with time zone NOT NULL,
	"policy_valid_until" timestamp with time zone NOT NULL,
	"source_label" varchar(160) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "provider_quota_bucket_scope_window_unique" UNIQUE("provider","model_id","scope_key","metric","window_start"),
	CONSTRAINT "provider_quota_bucket_window_check" CHECK ("provider_quota_buckets"."window_end" > "provider_quota_buckets"."window_start"),
	CONSTRAINT "provider_quota_bucket_limit_check" CHECK ("provider_quota_buckets"."limit_units" > 0 AND "provider_quota_buckets"."warning_units" > 0 AND "provider_quota_buckets"."hard_stop_units" > 0 AND "provider_quota_buckets"."warning_units" < "provider_quota_buckets"."hard_stop_units" AND "provider_quota_buckets"."hard_stop_units" <= "provider_quota_buckets"."limit_units"),
	CONSTRAINT "provider_quota_bucket_usage_check" CHECK ("provider_quota_buckets"."used_units" >= 0 AND "provider_quota_buckets"."reserved_units" >= 0),
	CONSTRAINT "provider_quota_bucket_fingerprint_check" CHECK (length("provider_quota_buckets"."policy_fingerprint") = 64),
	CONSTRAINT "provider_quota_bucket_policy_window_check" CHECK ("provider_quota_buckets"."policy_valid_until" > "provider_quota_buckets"."policy_verified_at")
);
--> statement-breakpoint
CREATE TABLE "provider_quota_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"idempotency_key" varchar(240) NOT NULL,
	"provider" varchar(32) NOT NULL,
	"model_id" varchar(100) NOT NULL,
	"scope_key" varchar(128) NOT NULL,
	"rpm_bucket_id" uuid NOT NULL,
	"tpm_bucket_id" uuid NOT NULL,
	"rpd_bucket_id" uuid NOT NULL,
	"estimated_input_tokens" bigint NOT NULL,
	"actual_input_tokens" bigint,
	"status" "ai_provider_quota_reservation_status" DEFAULT 'reserved' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"settled_at" timestamp with time zone,
	CONSTRAINT "provider_quota_reservation_idempotency_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "provider_quota_reservation_tokens_check" CHECK ("provider_quota_reservations"."estimated_input_tokens" > 0 AND ("provider_quota_reservations"."actual_input_tokens" IS NULL OR "provider_quota_reservations"."actual_input_tokens" >= 0)),
	CONSTRAINT "provider_quota_reservation_state_check" CHECK (("provider_quota_reservations"."status" = 'reserved' AND "provider_quota_reservations"."settled_at" IS NULL AND "provider_quota_reservations"."actual_input_tokens" IS NULL) OR ("provider_quota_reservations"."status" IN ('settled', 'unknown') AND "provider_quota_reservations"."settled_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "provider_quota_reservations" ADD CONSTRAINT "provider_quota_reservation_rpm_bucket_fk" FOREIGN KEY ("rpm_bucket_id") REFERENCES "public"."provider_quota_buckets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_quota_reservations" ADD CONSTRAINT "provider_quota_reservation_tpm_bucket_fk" FOREIGN KEY ("tpm_bucket_id") REFERENCES "public"."provider_quota_buckets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_quota_reservations" ADD CONSTRAINT "provider_quota_reservation_rpd_bucket_fk" FOREIGN KEY ("rpd_bucket_id") REFERENCES "public"."provider_quota_buckets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "provider_quota_bucket_scope_model_idx" ON "provider_quota_buckets" USING btree ("scope_key","provider","model_id","window_start");--> statement-breakpoint
CREATE INDEX "provider_quota_reservation_model_status_idx" ON "provider_quota_reservations" USING btree ("scope_key","provider","model_id","status","created_at");