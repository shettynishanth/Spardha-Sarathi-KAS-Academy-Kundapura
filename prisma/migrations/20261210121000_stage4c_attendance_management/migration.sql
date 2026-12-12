-- Stage 4C: Attendance Management (Additive Migration)
-- Do NOT apply without explicit review and approval.
-- Apply with: npx prisma migrate deploy

-- 1. CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'ON_LEAVE');

-- 2. CreateTable: attendance_sessions
CREATE TABLE "attendance_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "institute_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "attendance_date" DATE NOT NULL,
    "marked_by_user_id" UUID NOT NULL,
    "marked_by_faculty_id" UUID,
    "last_modified_by_user_id" UUID,
    "last_modified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "attendance_sessions_pkey" PRIMARY KEY ("id")
);

-- 3. CreateTable: attendance_records
CREATE TABLE "attendance_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "session_id" UUID NOT NULL,
    "institute_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "attendance_date" DATE NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "remarks" TEXT,
    "marked_by_user_id" UUID NOT NULL,
    "last_modified_by_user_id" UUID,
    "last_correction_reason" TEXT,
    "last_modified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id")
);

-- 4. CreateTable: attendance_correction_history
CREATE TABLE "attendance_correction_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "attendance_record_id" UUID NOT NULL,
    "previous_status" "AttendanceStatus" NOT NULL,
    "new_status" "AttendanceStatus" NOT NULL,
    "previous_remarks" TEXT,
    "new_remarks" TEXT,
    "reason" TEXT NOT NULL,
    "corrected_by_id" UUID NOT NULL,
    "corrected_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_correction_history_pkey" PRIMARY KEY ("id")
);

-- 5. CreateIndex: attendance_sessions
CREATE UNIQUE INDEX "attendance_sessions_batch_id_attendance_date_key" ON "attendance_sessions"("batch_id", "attendance_date");
CREATE UNIQUE INDEX "att_sessions_scope_id_key" ON "attendance_sessions"("id", "institute_id", "branch_id", "academic_year_id", "course_id", "batch_id", "attendance_date");
CREATE INDEX "attendance_sessions_institute_id_attendance_date_idx" ON "attendance_sessions"("institute_id", "attendance_date" DESC);
CREATE INDEX "attendance_sessions_institute_id_branch_id_attendance_date_idx" ON "attendance_sessions"("institute_id", "branch_id", "attendance_date" DESC);
CREATE INDEX "att_sessions_course_ay_date_idx" ON "attendance_sessions"("course_id", "academic_year_id", "attendance_date" DESC);

-- 6. CreateIndex: attendance_records
CREATE UNIQUE INDEX "attendance_records_batch_id_student_id_attendance_date_key" ON "attendance_records"("batch_id", "student_id", "attendance_date");
CREATE UNIQUE INDEX "attendance_records_session_id_student_id_key" ON "attendance_records"("session_id", "student_id");
CREATE INDEX "attendance_records_institute_id_branch_id_attendance_date_idx" ON "attendance_records"("institute_id", "branch_id", "attendance_date" DESC);
CREATE INDEX "attendance_records_student_id_attendance_date_idx" ON "attendance_records"("student_id", "attendance_date" DESC);
CREATE INDEX "attendance_records_batch_id_attendance_date_status_idx" ON "attendance_records"("batch_id", "attendance_date" DESC, "status");
CREATE INDEX "attendance_records_institute_id_status_attendance_date_idx" ON "attendance_records"("institute_id", "status", "attendance_date" DESC);

-- 7. CreateIndex: attendance_correction_history
CREATE INDEX "att_corr_hist_record_corrected_at_idx" ON "attendance_correction_history"("attendance_record_id", "corrected_at" DESC);
CREATE INDEX "attendance_correction_history_corrected_by_id_corrected_at_idx" ON "attendance_correction_history"("corrected_by_id", "corrected_at" DESC);

-- 8. AddForeignKey: attendance_sessions
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_institute_id_fkey" FOREIGN KEY ("institute_id") REFERENCES "institutes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_academic_year_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_marked_by_user_id_fkey" FOREIGN KEY ("marked_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_marked_by_faculty_id_fkey" FOREIGN KEY ("marked_by_faculty_id") REFERENCES "faculty"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_last_modified_by_user_id_fkey" FOREIGN KEY ("last_modified_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 9. AddForeignKey: attendance_records
ALTER TABLE "attendance_records" ADD CONSTRAINT "att_records_session_scope_fkey" FOREIGN KEY ("session_id", "institute_id", "branch_id", "academic_year_id", "course_id", "batch_id", "attendance_date") REFERENCES "attendance_sessions"("id", "institute_id", "branch_id", "academic_year_id", "course_id", "batch_id", "attendance_date") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_institute_id_fkey" FOREIGN KEY ("institute_id") REFERENCES "institutes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_academic_year_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_marked_by_user_id_fkey" FOREIGN KEY ("marked_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_last_modified_by_user_id_fkey" FOREIGN KEY ("last_modified_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 10. AddForeignKey: attendance_correction_history
ALTER TABLE "attendance_correction_history" ADD CONSTRAINT "attendance_correction_history_attendance_record_id_fkey" FOREIGN KEY ("attendance_record_id") REFERENCES "attendance_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_correction_history" ADD CONSTRAINT "attendance_correction_history_corrected_by_id_fkey" FOREIGN KEY ("corrected_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
