CREATE TYPE "public"."payment_status" AS ENUM('success', 'failed', 'refunded');
--> statement-breakpoint
CREATE TABLE "payments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "course_id" uuid NOT NULL,
  "amount" numeric(10, 2) NOT NULL,
  "status" "payment_status" NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "payments_tenant_id_unique" UNIQUE("tenant_id", "id"),
  CONSTRAINT "payments_amount_positive_check" CHECK ("payments"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_user_fk" FOREIGN KEY ("tenant_id", "user_id") REFERENCES "public"."users"("tenant_id", "id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_course_fk" FOREIGN KEY ("tenant_id", "course_id") REFERENCES "public"."courses"("tenant_id", "id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "payments_tenant_status_created_idx" ON "payments" USING btree ("tenant_id", "status", "created_at");
--> statement-breakpoint
CREATE INDEX "payments_tenant_course_idx" ON "payments" USING btree ("tenant_id", "course_id");
--> statement-breakpoint
CREATE INDEX "payments_tenant_user_idx" ON "payments" USING btree ("tenant_id", "user_id");
