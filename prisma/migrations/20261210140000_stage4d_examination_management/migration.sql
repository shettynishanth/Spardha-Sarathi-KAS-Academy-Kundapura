-- Stage 4D: Examination Management (Additive Migration)
-- Do NOT apply without explicit review and approval.
-- For manually provisioned Supabase DBs, execute atomically inside BEGIN; ... COMMIT; in Supabase SQL Editor.

-- 1. CreateEnum
CREATE TYPE "ExamType" AS ENUM ('MOCK_TEST', 'WEEKLY_TEST', 'MONTHLY_TEST', 'UNIT_TEST', 'MID_TERM', 'FINAL_EXAM', 'MODEL_EXAM', 'PRACTICE_TEST', 'OTHER');
CREATE TYPE "ExamResultStatus" AS ENUM ('DRAFT', 'MARKS_SUBMITTED', 'UNDER_REVIEW', 'RETURNED_FOR_CORRECTION', 'APPROVED', 'PUBLISHED');
CREATE TYPE "ExamRegistrationStatus" AS ENUM ('REGISTERED', 'CANCELLED');
CREATE TYPE "ExamMarkStatus" AS ENUM ('EVALUATED', 'ABSENT', 'EXEMPT');
CREATE TYPE "ExamResultOutcome" AS ENUM ('PASS', 'FAIL', 'ABSENT', 'EXEMPT');

-- 2. CreateTable: examinations
CREATE TABLE "examinations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "institute_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "batch_id" UUID,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "exam_type" "ExamType" NOT NULL,
    "description" TEXT,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "registration_deadline" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "result_status" "ExamResultStatus" NOT NULL DEFAULT 'DRAFT',
    "created_by_id" UUID NOT NULL,
    "submitted_by_id" UUID,
    "submitted_at" TIMESTAMPTZ(6),
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "published_by_id" UUID,
    "published_at" TIMESTAMPTZ(6),
    "last_decision_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "examinations_pkey" PRIMARY KEY ("id")
);

-- 3. CreateTable: exam_subjects
CREATE TABLE "exam_subjects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "examination_id" UUID NOT NULL,
    "institute_id" UUID NOT NULL,
    "subject_code" TEXT NOT NULL,
    "subject_name" TEXT NOT NULL,
    "max_marks" DECIMAL(7,2) NOT NULL,
    "passing_marks" DECIMAL(7,2) NOT NULL,
    "exam_date" DATE NOT NULL,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "instructions" TEXT,
    "display_order" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "exam_subjects_pkey" PRIMARY KEY ("id")
);

-- 4. CreateTable: exam_registrations
CREATE TABLE "exam_registrations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "examination_id" UUID NOT NULL,
    "institute_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "status" "ExamRegistrationStatus" NOT NULL DEFAULT 'REGISTERED',
    "registered_by_id" UUID NOT NULL,
    "registered_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_reason" TEXT,
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "exam_registrations_pkey" PRIMARY KEY ("id")
);

-- 5. CreateTable: exam_marks
CREATE TABLE "exam_marks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "examination_id" UUID NOT NULL,
    "exam_subject_id" UUID NOT NULL,
    "registration_id" UUID NOT NULL,
    "institute_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "status" "ExamMarkStatus" NOT NULL DEFAULT 'EVALUATED',
    "marks_obtained" DECIMAL(7,2),
    "remarks" TEXT,
    "is_draft" BOOLEAN NOT NULL DEFAULT true,
    "entered_by_id" UUID NOT NULL,
    "submitted_by_id" UUID,
    "submitted_at" TIMESTAMPTZ(6),
    "last_corrected_by_id" UUID,
    "last_correction_reason" TEXT,
    "last_corrected_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "exam_marks_pkey" PRIMARY KEY ("id")
);

-- 6. CreateTable: exam_mark_correction_history
CREATE TABLE "exam_mark_correction_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "exam_mark_id" UUID NOT NULL,
    "examination_id" UUID NOT NULL,
    "exam_subject_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "previous_marks" DECIMAL(7,2),
    "new_marks" DECIMAL(7,2),
    "previous_status" "ExamMarkStatus" NOT NULL,
    "new_status" "ExamMarkStatus" NOT NULL,
    "reason" TEXT NOT NULL,
    "corrected_by_id" UUID NOT NULL,
    "corrected_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exam_mark_correction_history_pkey" PRIMARY KEY ("id")
);

-- 7. CreateTable: exam_student_results
CREATE TABLE "exam_student_results" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "examination_id" UUID NOT NULL,
    "institute_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "batch_id" UUID,
    "student_id" UUID NOT NULL,
    "total_obtained" DECIMAL(9,2) NOT NULL,
    "total_max_marks" DECIMAL(9,2) NOT NULL,
    "percentage" DECIMAL(5,2),
    "outcome" "ExamResultOutcome" NOT NULL,
    "evaluated_subject_count" INTEGER NOT NULL DEFAULT 0,
    "absent_subject_count" INTEGER NOT NULL DEFAULT 0,
    "exempt_subject_count" INTEGER NOT NULL DEFAULT 0,
    "passed_subject_count" INTEGER NOT NULL DEFAULT 0,
    "failed_subject_count" INTEGER NOT NULL DEFAULT 0,
    "calculated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "exam_student_results_pkey" PRIMARY KEY ("id")
);

-- 8. CreateTable: exam_status_transition_history
CREATE TABLE "exam_status_transition_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "examination_id" UUID NOT NULL,
    "previous_status" "ExamResultStatus" NOT NULL,
    "new_status" "ExamResultStatus" NOT NULL,
    "reason" TEXT,
    "acted_by_id" UUID NOT NULL,
    "acted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exam_status_transition_history_pkey" PRIMARY KEY ("id")
);

-- 9. CreateIndex: examinations
CREATE UNIQUE INDEX "examinations_institute_id_code_key" ON "examinations"("institute_id", "code");
CREATE UNIQUE INDEX "exams_scope_id_key" ON "examinations"("id", "institute_id", "branch_id", "academic_year_id", "course_id");
CREATE UNIQUE INDEX "exams_branch_scope_key" ON "examinations"("id", "institute_id", "branch_id");
CREATE UNIQUE INDEX "exams_inst_scope_key" ON "examinations"("id", "institute_id");
CREATE INDEX "exams_inst_branch_active_start_idx" ON "examinations"("institute_id", "branch_id", "is_active", "start_date" DESC);
CREATE INDEX "exams_inst_res_status_start_idx" ON "examinations"("institute_id", "result_status", "start_date" DESC);
CREATE INDEX "exams_course_ay_batch_idx" ON "examinations"("course_id", "academic_year_id", "batch_id");

-- 10. CreateIndex: exam_subjects
CREATE UNIQUE INDEX "exam_subjects_examination_id_subject_code_key" ON "exam_subjects"("examination_id", "subject_code");
CREATE UNIQUE INDEX "exam_subjects_scope_id_key" ON "exam_subjects"("id", "examination_id", "institute_id");
CREATE INDEX "exam_subjects_examination_id_display_order_idx" ON "exam_subjects"("examination_id", "display_order");
CREATE INDEX "exam_subjects_institute_id_exam_date_idx" ON "exam_subjects"("institute_id", "exam_date");

-- 11. CreateIndex: exam_registrations
CREATE UNIQUE INDEX "exam_registrations_examination_id_student_id_key" ON "exam_registrations"("examination_id", "student_id");
CREATE UNIQUE INDEX "exam_regs_scope_id_key" ON "exam_registrations"("id", "examination_id", "institute_id", "student_id");
CREATE INDEX "exam_regs_inst_branch_status_idx" ON "exam_registrations"("institute_id", "branch_id", "status");
CREATE INDEX "exam_registrations_student_id_status_idx" ON "exam_registrations"("student_id", "status");

-- 12. CreateIndex: exam_marks
CREATE UNIQUE INDEX "exam_marks_exam_subject_id_student_id_key" ON "exam_marks"("exam_subject_id", "student_id");
CREATE UNIQUE INDEX "exam_marks_exam_subject_id_registration_id_key" ON "exam_marks"("exam_subject_id", "registration_id");
CREATE UNIQUE INDEX "exam_marks_hist_scope_key" ON "exam_marks"("id", "examination_id", "exam_subject_id", "student_id");
CREATE INDEX "exam_marks_examination_id_is_draft_status_idx" ON "exam_marks"("examination_id", "is_draft", "status");
CREATE INDEX "exam_marks_student_id_examination_id_idx" ON "exam_marks"("student_id", "examination_id");

-- 13. CreateIndex: exam_mark_correction_history
CREATE INDEX "exam_mark_corr_mark_at_idx" ON "exam_mark_correction_history"("exam_mark_id", "corrected_at" DESC);
CREATE INDEX "exam_mark_corr_exam_at_idx" ON "exam_mark_correction_history"("examination_id", "corrected_at" DESC);
CREATE INDEX "exam_mark_corr_user_at_idx" ON "exam_mark_correction_history"("corrected_by_id", "corrected_at" DESC);

-- 14. CreateIndex: exam_student_results
CREATE UNIQUE INDEX "exam_student_results_examination_id_student_id_key" ON "exam_student_results"("examination_id", "student_id");
CREATE INDEX "exam_results_inst_branch_outcome_idx" ON "exam_student_results"("institute_id", "branch_id", "outcome");
CREATE INDEX "exam_results_student_calc_at_idx" ON "exam_student_results"("student_id", "calculated_at" DESC);
CREATE INDEX "exam_results_course_ay_batch_idx" ON "exam_student_results"("course_id", "academic_year_id", "batch_id");

-- 15. CreateIndex: exam_status_transition_history
CREATE INDEX "exam_trans_hist_exam_acted_at_idx" ON "exam_status_transition_history"("examination_id", "acted_at" DESC);
CREATE INDEX "exam_trans_hist_user_acted_at_idx" ON "exam_status_transition_history"("acted_by_id", "acted_at" DESC);

-- 16. AddForeignKey: examinations
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_institute_id_fkey" FOREIGN KEY ("institute_id") REFERENCES "institutes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_academic_year_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_published_by_id_fkey" FOREIGN KEY ("published_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 17. AddForeignKey: exam_subjects
ALTER TABLE "exam_subjects" ADD CONSTRAINT "exam_subjects_exam_inst_fkey" FOREIGN KEY ("examination_id", "institute_id") REFERENCES "examinations"("id", "institute_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_subjects" ADD CONSTRAINT "exam_subjects_institute_id_fkey" FOREIGN KEY ("institute_id") REFERENCES "institutes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 18. AddForeignKey: exam_registrations
ALTER TABLE "exam_registrations" ADD CONSTRAINT "exam_regs_exam_scope_fkey" FOREIGN KEY ("examination_id", "institute_id", "branch_id") REFERENCES "examinations"("id", "institute_id", "branch_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_registrations" ADD CONSTRAINT "exam_registrations_institute_id_fkey" FOREIGN KEY ("institute_id") REFERENCES "institutes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_registrations" ADD CONSTRAINT "exam_registrations_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_registrations" ADD CONSTRAINT "exam_registrations_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_registrations" ADD CONSTRAINT "exam_registrations_registered_by_id_fkey" FOREIGN KEY ("registered_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_registrations" ADD CONSTRAINT "exam_registrations_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 19. AddForeignKey: exam_marks
ALTER TABLE "exam_marks" ADD CONSTRAINT "exam_marks_exam_inst_fkey" FOREIGN KEY ("examination_id", "institute_id") REFERENCES "examinations"("id", "institute_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_marks" ADD CONSTRAINT "exam_marks_subject_scope_fkey" FOREIGN KEY ("exam_subject_id", "examination_id", "institute_id") REFERENCES "exam_subjects"("id", "examination_id", "institute_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_marks" ADD CONSTRAINT "exam_marks_reg_scope_fkey" FOREIGN KEY ("registration_id", "examination_id", "institute_id", "student_id") REFERENCES "exam_registrations"("id", "examination_id", "institute_id", "student_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_marks" ADD CONSTRAINT "exam_marks_institute_id_fkey" FOREIGN KEY ("institute_id") REFERENCES "institutes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_marks" ADD CONSTRAINT "exam_marks_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_marks" ADD CONSTRAINT "exam_marks_entered_by_id_fkey" FOREIGN KEY ("entered_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_marks" ADD CONSTRAINT "exam_marks_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "exam_marks" ADD CONSTRAINT "exam_marks_last_corrected_by_id_fkey" FOREIGN KEY ("last_corrected_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 20. AddForeignKey: exam_mark_correction_history
ALTER TABLE "exam_mark_correction_history" ADD CONSTRAINT "exam_mark_corr_mark_scope_fkey" FOREIGN KEY ("exam_mark_id", "examination_id", "exam_subject_id", "student_id") REFERENCES "exam_marks"("id", "examination_id", "exam_subject_id", "student_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_mark_correction_history" ADD CONSTRAINT "exam_mark_correction_history_examination_id_fkey" FOREIGN KEY ("examination_id") REFERENCES "examinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_mark_correction_history" ADD CONSTRAINT "exam_mark_correction_history_exam_subject_id_fkey" FOREIGN KEY ("exam_subject_id") REFERENCES "exam_subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_mark_correction_history" ADD CONSTRAINT "exam_mark_correction_history_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_mark_correction_history" ADD CONSTRAINT "exam_mark_correction_history_corrected_by_id_fkey" FOREIGN KEY ("corrected_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 21. AddForeignKey: exam_student_results
ALTER TABLE "exam_student_results" ADD CONSTRAINT "exam_results_exam_scope_fkey" FOREIGN KEY ("examination_id", "institute_id", "branch_id", "academic_year_id", "course_id") REFERENCES "examinations"("id", "institute_id", "branch_id", "academic_year_id", "course_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_student_results" ADD CONSTRAINT "exam_student_results_institute_id_fkey" FOREIGN KEY ("institute_id") REFERENCES "institutes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_student_results" ADD CONSTRAINT "exam_student_results_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_student_results" ADD CONSTRAINT "exam_student_results_academic_year_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_student_results" ADD CONSTRAINT "exam_student_results_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_student_results" ADD CONSTRAINT "exam_student_results_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_student_results" ADD CONSTRAINT "exam_student_results_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 22. AddForeignKey: exam_status_transition_history
ALTER TABLE "exam_status_transition_history" ADD CONSTRAINT "exam_status_transition_history_examination_id_fkey" FOREIGN KEY ("examination_id") REFERENCES "examinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_status_transition_history" ADD CONSTRAINT "exam_status_transition_history_acted_by_id_fkey" FOREIGN KEY ("acted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
