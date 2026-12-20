CREATE TABLE "discussion_threads" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "course_id" uuid NOT NULL,
  "created_by" uuid NOT NULL,
  "title" varchar(200) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "discussion_threads_tenant_id_unique" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "discussion_posts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "thread_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "parent_post_id" uuid,
  "content" text NOT NULL,
  "is_flagged" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "discussion_posts_tenant_thread_id_unique" UNIQUE("tenant_id","thread_id","id")
);
--> statement-breakpoint
ALTER TABLE "discussion_threads" ADD CONSTRAINT "discussion_threads_tenant_course_fk" FOREIGN KEY ("tenant_id","course_id") REFERENCES "public"."courses"("tenant_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "discussion_threads" ADD CONSTRAINT "discussion_threads_tenant_creator_fk" FOREIGN KEY ("tenant_id","created_by") REFERENCES "public"."users"("tenant_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "discussion_posts" ADD CONSTRAINT "discussion_posts_tenant_thread_fk" FOREIGN KEY ("tenant_id","thread_id") REFERENCES "public"."discussion_threads"("tenant_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "discussion_posts" ADD CONSTRAINT "discussion_posts_tenant_author_fk" FOREIGN KEY ("tenant_id","user_id") REFERENCES "public"."users"("tenant_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "discussion_posts" ADD CONSTRAINT "discussion_posts_parent_same_thread_fk" FOREIGN KEY ("tenant_id","thread_id","parent_post_id") REFERENCES "public"."discussion_posts"("tenant_id","thread_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "discussion_threads_course_created_idx" ON "discussion_threads" USING btree ("tenant_id","course_id","created_at");
--> statement-breakpoint
CREATE INDEX "discussion_posts_thread_created_idx" ON "discussion_posts" USING btree ("tenant_id","thread_id","created_at","id");
--> statement-breakpoint
CREATE INDEX "discussion_posts_parent_idx" ON "discussion_posts" USING btree ("tenant_id","thread_id","parent_post_id");
