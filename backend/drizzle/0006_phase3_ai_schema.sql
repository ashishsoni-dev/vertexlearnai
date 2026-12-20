CREATE TYPE "public"."ai_chat_sender" AS ENUM('user', 'ai');--> statement-breakpoint
CREATE TYPE "public"."ai_explanation_mode" AS ENUM('beginner', 'intermediate', 'advanced');--> statement-breakpoint
CREATE TYPE "public"."document_chunk_source_type" AS ENUM('lecture_transcript', 'synthetic_document', 'public_document', 'licensed_document');--> statement-breakpoint
CREATE TABLE "ai_chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"sender" "ai_chat_sender" NOT NULL,
	"content" text NOT NULL,
	"source_lecture_ids" uuid[] DEFAULT '{}' NOT NULL,
	"citations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_chat_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"mode" "ai_explanation_mode" DEFAULT 'intermediate' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_chat_sessions_tenant_id_unique" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "document_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"module_id" uuid NOT NULL,
	"lecture_id" uuid NOT NULL,
	"source_type" "document_chunk_source_type" NOT NULL,
	"source_hash" varchar(64) NOT NULL,
	"chunk_index" integer NOT NULL,
	"content" text NOT NULL,
	"source_timestamp_seconds" integer,
	"source_page_number" integer,
	"source_metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"embedding" vector(1536),
	"embedding_model" varchar(100),
	"embedded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_chunks_tenant_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "document_chunks_hash_length_check" CHECK (length("document_chunks"."source_hash") = 64),
	CONSTRAINT "document_chunks_index_non_negative_check" CHECK ("document_chunks"."chunk_index" >= 0),
	CONSTRAINT "document_chunks_timestamp_non_negative_check" CHECK ("document_chunks"."source_timestamp_seconds" IS NULL OR "document_chunks"."source_timestamp_seconds" >= 0),
	CONSTRAINT "document_chunks_page_positive_check" CHECK ("document_chunks"."source_page_number" IS NULL OR "document_chunks"."source_page_number" >= 1)
);
--> statement-breakpoint
CREATE TABLE "flashcards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"module_id" uuid NOT NULL,
	"generation_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"source_lecture_id" uuid,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"order_index" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "flashcards_order_non_negative_check" CHECK ("flashcards"."order_index" >= 0)
);
--> statement-breakpoint
CREATE TABLE "study_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"plan_json" jsonb NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "quizzes" ADD COLUMN "is_ai_generated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "quizzes" ADD COLUMN "generated_from_lecture_id" uuid;--> statement-breakpoint
ALTER TABLE "lectures" ADD CONSTRAINT "lectures_tenant_module_id_unique" UNIQUE("tenant_id","module_id","id");--> statement-breakpoint
ALTER TABLE "modules" ADD CONSTRAINT "modules_tenant_course_id_unique" UNIQUE("tenant_id","course_id","id");--> statement-breakpoint
ALTER TABLE "ai_chat_messages" ADD CONSTRAINT "ai_chat_messages_tenant_session_fk" FOREIGN KEY ("tenant_id","session_id") REFERENCES "public"."ai_chat_sessions"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_chat_sessions" ADD CONSTRAINT "ai_chat_sessions_tenant_user_fk" FOREIGN KEY ("tenant_id","user_id") REFERENCES "public"."users"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_chat_sessions" ADD CONSTRAINT "ai_chat_sessions_tenant_course_fk" FOREIGN KEY ("tenant_id","course_id") REFERENCES "public"."courses"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_tenant_course_module_fk" FOREIGN KEY ("tenant_id","course_id","module_id") REFERENCES "public"."modules"("tenant_id","course_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_tenant_module_lecture_fk" FOREIGN KEY ("tenant_id","module_id","lecture_id") REFERENCES "public"."lectures"("tenant_id","module_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_tenant_module_fk" FOREIGN KEY ("tenant_id","module_id") REFERENCES "public"."modules"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_tenant_module_source_lecture_fk" FOREIGN KEY ("tenant_id","module_id","source_lecture_id") REFERENCES "public"."lectures"("tenant_id","module_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plans" ADD CONSTRAINT "study_plans_tenant_user_fk" FOREIGN KEY ("tenant_id","user_id") REFERENCES "public"."users"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plans" ADD CONSTRAINT "study_plans_tenant_course_fk" FOREIGN KEY ("tenant_id","course_id") REFERENCES "public"."courses"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_chat_messages_session_created_idx" ON "ai_chat_messages" USING btree ("tenant_id","session_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_chat_sessions_user_course_created_idx" ON "ai_chat_sessions" USING btree ("tenant_id","user_id","course_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "document_chunks_source_chunk_unique" ON "document_chunks" USING btree ("tenant_id","course_id","lecture_id","source_hash","chunk_index");--> statement-breakpoint
CREATE INDEX "document_chunks_tenant_course_lecture_idx" ON "document_chunks" USING btree ("tenant_id","course_id","lecture_id");--> statement-breakpoint
CREATE INDEX "document_chunks_embedding_cosine_idx" ON "document_chunks" USING ivfflat ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "flashcards_generation_order_unique" ON "flashcards" USING btree ("tenant_id","module_id","generation_id","order_index");--> statement-breakpoint
CREATE INDEX "flashcards_module_created_idx" ON "flashcards" USING btree ("tenant_id","module_id","created_at");--> statement-breakpoint
CREATE INDEX "study_plans_user_course_generated_idx" ON "study_plans" USING btree ("tenant_id","user_id","course_id","generated_at");--> statement-breakpoint
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_tenant_module_source_lecture_fk" FOREIGN KEY ("tenant_id","module_id","generated_from_lecture_id") REFERENCES "public"."lectures"("tenant_id","module_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "quizzes_ai_source_idx" ON "quizzes" USING btree ("tenant_id","generated_from_lecture_id");--> statement-breakpoint
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_ai_source_requires_ai_flag_check" CHECK ("quizzes"."generated_from_lecture_id" IS NULL OR "quizzes"."is_ai_generated" = true);--> statement-breakpoint
