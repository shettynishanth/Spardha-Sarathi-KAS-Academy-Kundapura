-- =============================================================================
-- PENDING MIGRATION FILE — NOT APPLIED TO LIVE DATABASE
-- Stage 4A Optional Schema Extensions (Requires User Approval Before Execution)
-- =============================================================================
-- The live Supabase schema already supports core Course & Batch management:
--   courses(id, institute_id, code, title, vertical, duration_months, is_active, created_at, updated_at)
--   batches(id, institute_id, branch_id, course_id, academic_year_id, code, name, shift, max_capacity, is_active, created_at, updated_at)
--
-- Apply this file (and update prisma/schema.prisma) ONLY if you want dedicated
-- course descriptions/slugs, explicit course-to-branch applicability mapping,
-- or batch-level override start/end dates & schedule notes stored separately
-- from academic_years.start_date / end_date.

ALTER TABLE "public"."courses"
  ADD COLUMN IF NOT EXISTS "slug" TEXT,
  ADD COLUMN IF NOT EXISTS "description" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "courses_institute_id_slug_key"
  ON "public"."courses" ("institute_id", "slug")
  WHERE "slug" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "public"."course_branches" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "institute_id" UUID NOT NULL,
  "course_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "course_branches_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "course_branches_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "course_branches_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "course_branches_course_id_branch_id_key"
  ON "public"."course_branches" ("course_id", "branch_id");

ALTER TABLE "public"."batches"
  ADD COLUMN IF NOT EXISTS "start_date" DATE,
  ADD COLUMN IF NOT EXISTS "end_date" DATE,
  ADD COLUMN IF NOT EXISTS "schedule_notes" TEXT;
