CREATE TYPE "public"."content_report_status" AS ENUM ('pending', 'resolved', 'dismissed');
--> statement-breakpoint
ALTER TABLE "discussion_posts" ADD COLUMN "is_hidden" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "discussion_posts" ADD COLUMN "hidden_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "discussion_posts" ADD COLUMN "hidden_by" uuid;
--> statement-breakpoint
ALTER TABLE "discussion_posts" ADD CONSTRAINT "discussion_posts_tenant_hidden_by_fk" FOREIGN KEY ("tenant_id", "hidden_by") REFERENCES "public"."users"("tenant_id", "id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "discussion_posts" ADD CONSTRAINT "discussion_posts_hidden_state_check" CHECK (("discussion_posts"."is_hidden" = false AND "discussion_posts"."hidden_at" IS NULL AND "discussion_posts"."hidden_by" IS NULL) OR ("discussion_posts"."is_hidden" = true AND "discussion_posts"."hidden_at" IS NOT NULL AND "discussion_posts"."hidden_by" IS NOT NULL));
--> statement-breakpoint
CREATE INDEX "discussion_posts_hidden_idx" ON "discussion_posts" USING btree ("tenant_id", "is_hidden");
--> statement-breakpoint
CREATE TABLE "content_reports" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "thread_id" uuid NOT NULL,
  "post_id" uuid NOT NULL,
  "reporter_id" uuid NOT NULL,
  "reason" text NOT NULL,
  "status" "content_report_status" DEFAULT 'pending' NOT NULL,
  "reviewer_id" uuid,
  "reviewed_at" timestamp with time zone,
  "resolution_note" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "content_reports_review_state_check" CHECK (("content_reports"."status" = 'pending' AND "content_reports"."reviewer_id" IS NULL AND "content_reports"."reviewed_at" IS NULL) OR ("content_reports"."status" IN ('resolved', 'dismissed') AND "content_reports"."reviewer_id" IS NOT NULL AND "content_reports"."reviewed_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_tenant_post_fk" FOREIGN KEY ("tenant_id", "thread_id", "post_id") REFERENCES "public"."discussion_posts"("tenant_id", "thread_id", "id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_tenant_reporter_fk" FOREIGN KEY ("tenant_id", "reporter_id") REFERENCES "public"."users"("tenant_id", "id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_tenant_reviewer_fk" FOREIGN KEY ("tenant_id", "reviewer_id") REFERENCES "public"."users"("tenant_id", "id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "content_reports_tenant_status_created_idx" ON "content_reports" USING btree ("tenant_id", "status", "created_at");
--> statement-breakpoint
CREATE INDEX "content_reports_target_post_idx" ON "content_reports" USING btree ("tenant_id", "thread_id", "post_id");
--> statement-breakpoint
CREATE INDEX "content_reports_reporter_idx" ON "content_reports" USING btree ("tenant_id", "reporter_id", "created_at");
