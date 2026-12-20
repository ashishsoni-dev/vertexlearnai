CREATE TABLE "course_ratings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "course_id" uuid NOT NULL,
  "student_id" uuid NOT NULL,
  "rating" integer NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "course_ratings_rating_range_check" CHECK ("course_ratings"."rating" BETWEEN 1 AND 5)
);
--> statement-breakpoint
ALTER TABLE "course_ratings" ADD CONSTRAINT "course_ratings_enrollment_fk" FOREIGN KEY ("tenant_id", "student_id", "course_id") REFERENCES "public"."enrollments"("tenant_id", "user_id", "course_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "course_ratings_tenant_course_student_unique" ON "course_ratings" USING btree ("tenant_id", "course_id", "student_id");
