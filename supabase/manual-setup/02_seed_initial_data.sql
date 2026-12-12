-- =============================================================================
-- FILE 2 OF 3 — RUN SECOND IN SUPABASE SQL EDITOR (AFTER 01_schema.sql)
-- Idempotent Initial System & Academic Configuration Seed
-- Matches prisma/seed.ts & src/lib/auth/permissions.ts 1:1.
-- Contains ZERO fake students, staff, attendance, fees, or fake Auth UIDs.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Canonical Permissions (39 permissions)
-- -----------------------------------------------------------------------------
INSERT INTO "permissions" ("code", "module", "action", "description") VALUES
  ('dashboard:view', 'dashboard', 'view', 'View ERP/portal dashboard overview'),
  ('students:view', 'students', 'view', 'View authorized student directory and profiles'),
  ('students:manage', 'students', 'manage', 'Create and update student records within branch scope'),
  ('guardians:view', 'guardians', 'view', 'View guardian records linked to authorized students'),
  ('guardians:manage', 'guardians', 'manage', 'Create, edit, and link guardian profiles to students'),
  ('documents:view', 'documents', 'view', 'Access authorized private documents via signed URLs'),
  ('documents:upload', 'documents', 'upload', 'Upload profile photos and supporting documents'),
  ('documents:archive', 'documents', 'archive', 'Archive or remove document records'),
  ('faculty:view', 'faculty', 'view', 'View faculty profiles within scope'),
  ('faculty:manage', 'faculty', 'manage', 'Manage faculty records and allocations'),
  ('staff:view', 'staff', 'view', 'View non-teaching and teaching staff directory'),
  ('staff:manage', 'staff', 'manage', 'Manage staff employment records'),
  ('courses:view', 'courses', 'view', 'View academic courses and syllabus catalog'),
  ('courses:manage', 'courses', 'manage', 'Create and edit academic courses'),
  ('batches:view', 'batches', 'view', 'View batch cohorts and capacity'),
  ('batches:manage', 'batches', 'manage', 'Create and manage batches'),
  ('attendance:view', 'attendance', 'view', 'View student/staff attendance summaries'),
  ('attendance:mark', 'attendance', 'mark', 'Mark daily or subject-wise attendance'),
  ('attendance:manage', 'attendance', 'manage', 'Edit recorded attendance and manage audited attendance corrections'),
  ('exams:view', 'exams', 'view', 'View examination schedules and published results'),
  ('exams:manage', 'exams', 'manage', 'Manage exams, marks entry, and result publication'),
  ('examinations:view', 'examinations', 'view', 'View examinations and schedules (portals: published own/ward results only)'),
  ('examinations:manage', 'examinations', 'manage', 'Create, edit, archive examinations and configure subjects/schedules'),
  ('examinations:register_students', 'examinations', 'register_students', 'Register or cancel eligible students for examinations'),
  ('examinations:marks_entry', 'examinations', 'marks_entry', 'Enter draft marks and submit marks for review within scope'),
  ('examinations:marks_correct', 'examinations', 'marks_correct', 'Modify submitted marks with mandatory reason and immutable history'),
  ('examinations:results_review', 'examinations', 'results_review', 'Review submitted examination marks or return for correction'),
  ('examinations:results_approve', 'examinations', 'results_approve', 'Approve calculated examination results (non-submitter only)'),
  ('examinations:results_publish', 'examinations', 'results_publish', 'Publish approved examination results to portals or reopen published exams'),
  ('examinations:reports_view', 'examinations', 'reports_view', 'View examination analytics reports and export result CSVs'),
  ('fees:view', 'fees', 'view', 'View fee accounts, dues, and receipts within scope'),
  ('fees:collect', 'fees', 'collect', 'Record fee payments and issue receipts'),
  ('reports:view', 'reports', 'view', 'View operational and academic analytics reports'),
  ('settings:view', 'settings', 'view', 'View institute, branch, and academic year configuration'),
  ('settings:manage', 'settings', 'manage', 'Modify institute and academic year settings'),
  ('branches:view', 'branches', 'view', 'View institute branches'),
  ('branches:manage', 'branches', 'manage', 'Create and configure institute branches'),
  ('users:manage', 'users', 'manage', 'Provision ERP users and assign roles'),
  ('audit:view', 'audit', 'view', 'Inspect security and administrative audit logs')
ON CONFLICT ("code") DO UPDATE SET
  "module" = EXCLUDED."module",
  "action" = EXCLUDED."action",
  "description" = EXCLUDED."description";

-- -----------------------------------------------------------------------------
-- 2. Canonical 9 System Roles
-- -----------------------------------------------------------------------------
INSERT INTO "roles" ("code", "name", "description", "hierarchy_level", "is_system", "updated_at") VALUES
  ('SUPER_ADMIN'::"RoleCode", 'Super Admin', 'Unrestricted institute-wide system, branch, RBAC, and operational authority.', 100, true, CURRENT_TIMESTAMP),
  ('INSTITUTE_ADMIN'::"RoleCode", 'Institute Admin', 'Institute-wide administrative, operational, branch, and user management authority.', 90, true, CURRENT_TIMESTAMP),
  ('PRINCIPAL'::"RoleCode", 'Principal', 'Institute-wide academic leadership covering faculty, courses, exams, and analytics.', 80, true, CURRENT_TIMESTAMP),
  ('BRANCH_MANAGER'::"RoleCode", 'Branch Manager', 'Branch-scoped operational manager across admissions, students, staff, attendance, and reporting.', 70, true, CURRENT_TIMESTAMP),
  ('ACCOUNTANT'::"RoleCode", 'Accountant', 'Branch-scoped fee accounting, payment collection, and financial reporting.', 60, true, CURRENT_TIMESTAMP),
  ('ADMISSION_STAFF'::"RoleCode", 'Admission Staff', 'Branch-scoped admission desk, student onboarding, and batch enquiry handling.', 50, true, CURRENT_TIMESTAMP),
  ('FACULTY'::"RoleCode", 'Faculty', 'Teaching faculty access for assigned batches, attendance marking, and exam evaluation.', 40, true, CURRENT_TIMESTAMP),
  ('STUDENT'::"RoleCode", 'Student', 'Self-scoped student access for attendance, courses, exam results, and own fee status.', 20, true, CURRENT_TIMESTAMP),
  ('PARENT'::"RoleCode", 'Parent', 'Ward-scoped guardian access for linked student attendance, exam outcomes, and fee dues.', 10, true, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO UPDATE SET
  "name" = EXCLUDED."name",
  "description" = EXCLUDED."description",
  "hierarchy_level" = EXCLUDED."hierarchy_level",
  "updated_at" = CURRENT_TIMESTAMP;

-- -----------------------------------------------------------------------------
-- 3. Role-Permission Mappings (Exact match to ROLE_DEFINITIONS)
-- -----------------------------------------------------------------------------
WITH mappings ("role_code", "perm_code") AS (
  -- SUPER_ADMIN (all 39 permissions)
  SELECT 'SUPER_ADMIN'::"RoleCode", "code" FROM "permissions"
  UNION ALL
  -- INSTITUTE_ADMIN (all 39 permissions)
  SELECT 'INSTITUTE_ADMIN'::"RoleCode", "code" FROM "permissions"
  UNION ALL
  -- PRINCIPAL
  SELECT 'PRINCIPAL'::"RoleCode", unnest(ARRAY[
    'dashboard:view', 'students:view', 'students:manage', 'guardians:view', 'documents:view',
    'faculty:view', 'faculty:manage', 'staff:view', 'courses:view', 'courses:manage',
    'batches:view', 'batches:manage', 'attendance:view', 'exams:view', 'exams:manage',
    'examinations:view', 'examinations:manage', 'examinations:results_review',
    'examinations:results_approve', 'examinations:results_publish', 'examinations:reports_view',
    'fees:view', 'reports:view', 'settings:view', 'branches:view', 'audit:view'
  ])
  UNION ALL
  -- BRANCH_MANAGER
  SELECT 'BRANCH_MANAGER'::"RoleCode", unnest(ARRAY[
    'dashboard:view', 'students:view', 'students:manage', 'guardians:view', 'guardians:manage',
    'documents:view', 'documents:upload', 'documents:archive', 'faculty:view', 'faculty:manage',
    'staff:view', 'staff:manage', 'courses:view', 'batches:view', 'batches:manage',
    'attendance:view', 'attendance:mark', 'attendance:manage', 'exams:view', 'exams:manage',
    'examinations:view', 'examinations:manage', 'examinations:register_students',
    'examinations:marks_entry', 'examinations:marks_correct', 'examinations:results_review',
    'examinations:reports_view', 'fees:view', 'reports:view', 'settings:view', 'branches:view', 'audit:view'
  ])
  UNION ALL
  -- ACCOUNTANT
  SELECT 'ACCOUNTANT'::"RoleCode", unnest(ARRAY[
    'dashboard:view', 'students:view', 'fees:view', 'fees:collect', 'reports:view'
  ])
  UNION ALL
  -- ADMISSION_STAFF
  SELECT 'ADMISSION_STAFF'::"RoleCode", unnest(ARRAY[
    'dashboard:view', 'students:view', 'students:manage', 'guardians:view', 'guardians:manage',
    'documents:view', 'documents:upload', 'courses:view', 'batches:view', 'fees:view'
  ])
  UNION ALL
  -- FACULTY
  SELECT 'FACULTY'::"RoleCode", unnest(ARRAY[
    'dashboard:view', 'students:view', 'faculty:view', 'courses:view', 'batches:view',
    'attendance:view', 'attendance:mark', 'exams:view', 'exams:manage',
    'examinations:view', 'examinations:marks_entry'
  ])
  UNION ALL
  -- STUDENT
  SELECT 'STUDENT'::"RoleCode", unnest(ARRAY[
    'dashboard:view', 'students:view', 'documents:view', 'guardians:view', 'courses:view',
    'batches:view', 'attendance:view', 'exams:view', 'examinations:view', 'fees:view'
  ])
  UNION ALL
  -- PARENT
  SELECT 'PARENT'::"RoleCode", unnest(ARRAY[
    'dashboard:view', 'students:view', 'documents:view', 'guardians:view', 'courses:view',
    'attendance:view', 'exams:view', 'examinations:view', 'fees:view'
  ])
)
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM mappings m
JOIN "roles" r ON r."code" = m."role_code"
JOIN "permissions" p ON p."code" = m."perm_code"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

-- -----------------------------------------------------------------------------
-- 4. Default Institute, Branches, Academic Year, Courses, Batches & Sequences
-- -----------------------------------------------------------------------------
INSERT INTO "institutes" ("code", "name", "short_name", "email", "phone", "website", "is_active", "updated_at")
VALUES (
  'TAKSHASHILA',
  'Takshashila Academy of Civil & Competitive Studies',
  'Takshashila Academy',
  'admissions@takshashila-academy.example',
  '+91 80 4123 7890',
  'https://takshashila-academy.example',
  true,
  CURRENT_TIMESTAMP
)
ON CONFLICT ("code") DO UPDATE SET
  "name" = EXCLUDED."name",
  "short_name" = EXCLUDED."short_name",
  "email" = EXCLUDED."email",
  "phone" = EXCLUDED."phone",
  "website" = EXCLUDED."website",
  "is_active" = true,
  "updated_at" = CURRENT_TIMESTAMP;

WITH inst AS (
  SELECT "id" FROM "institutes" WHERE "code" = 'TAKSHASHILA'
)
INSERT INTO "branches" ("institute_id", "code", "name", "city", "state", "address", "phone", "email", "is_headquarters", "is_active", "updated_at")
SELECT inst."id", v.code, v.name, v.city, v.state, v.address, v.phone, v.email, v.is_hq, true, CURRENT_TIMESTAMP
FROM inst
CROSS JOIN (VALUES
  ('BLR-MAIN', 'Bengaluru Central Campus (HQ)', 'Bengaluru', 'Karnataka', 'No. 42, Academic Enclave, Vijayanagar 2nd Stage, Bengaluru – 560040', '+91 80 4123 7890', 'bengaluru@takshashila-academy.example', true),
  ('DEL-ORN', 'New Delhi Academic Centre', 'New Delhi', 'Delhi', 'Plot 18, Institutional Block, Old Rajinder Nagar, New Delhi – 110060', '+91 11 4567 3210', 'delhi@takshashila-academy.example', false),
  ('HYD-ASH', 'Hyderabad Study Centre', 'Hyderabad', 'Telangana', '3rd Floor, Vidya Bhavan, Ashok Nagar Crossroads, Hyderabad – 500020', '+91 40 2765 4321', 'hyderabad@takshashila-academy.example', false)
) AS v(code, name, city, state, address, phone, email, is_hq)
ON CONFLICT ("institute_id", "code") DO UPDATE SET
  "name" = EXCLUDED."name",
  "city" = EXCLUDED."city",
  "state" = EXCLUDED."state",
  "address" = EXCLUDED."address",
  "phone" = EXCLUDED."phone",
  "email" = EXCLUDED."email",
  "is_headquarters" = EXCLUDED."is_headquarters",
  "is_active" = true,
  "updated_at" = CURRENT_TIMESTAMP;

WITH inst AS (
  SELECT "id" FROM "institutes" WHERE "code" = 'TAKSHASHILA'
)
INSERT INTO "academic_years" ("institute_id", "code", "name", "start_date", "end_date", "is_current", "is_active", "updated_at")
SELECT inst."id", '2026-27', 'Academic Session 2026–27', DATE '2026-04-01', DATE '2027-03-31', true, true, CURRENT_TIMESTAMP
FROM inst
ON CONFLICT ("institute_id", "code") DO UPDATE SET
  "name" = EXCLUDED."name",
  "start_date" = EXCLUDED."start_date",
  "end_date" = EXCLUDED."end_date",
  "is_current" = true,
  "is_active" = true,
  "updated_at" = CURRENT_TIMESTAMP;

WITH inst AS (
  SELECT "id" FROM "institutes" WHERE "code" = 'TAKSHASHILA'
)
INSERT INTO "courses" ("institute_id", "code", "title", "vertical", "duration_months", "is_active", "updated_at")
SELECT inst."id", v.code, v.title, v.vertical, v.duration_months, true, CURRENT_TIMESTAMP
FROM inst
CROSS JOIN (VALUES
  ('UPSC-GS-2027', 'UPSC CSE GS Prelims-cum-Mains Integrated', 'UPSC CSE', 12),
  ('PSC-FND-2027', 'State PSC Integrated Foundation', 'State PSC', 10),
  ('SSC-CGL-2027', 'SSC CGL & CHSL Tier I + II Comprehensive', 'SSC & Railways', 6),
  ('BNK-PO-2027', 'Banking (IBPS / SBI PO & Clerk) Mastery', 'Banking & Insurance', 5),
  ('DEF-CDS-2027', 'Defence CDS / NDA / AFCAT Officer Batch', 'Defence', 6)
) AS v(code, title, vertical, duration_months)
ON CONFLICT ("institute_id", "code") DO UPDATE SET
  "title" = EXCLUDED."title",
  "vertical" = EXCLUDED."vertical",
  "duration_months" = EXCLUDED."duration_months",
  "is_active" = true,
  "updated_at" = CURRENT_TIMESTAMP;

WITH inst AS (
  SELECT "id" FROM "institutes" WHERE "code" = 'TAKSHASHILA'
),
ay AS (
  SELECT ay."id", ay."institute_id"
  FROM "academic_years" ay
  JOIN inst ON inst."id" = ay."institute_id"
  WHERE ay."code" = '2026-27'
)
INSERT INTO "batches" ("institute_id", "branch_id", "course_id", "academic_year_id", "code", "name", "shift", "max_capacity", "is_active", "updated_at")
SELECT
  b."institute_id",
  b."id",
  c."id",
  ay."id",
  b."code" || '-' || spec.suffix,
  b."city" || ' ' || spec.label,
  spec.shift,
  spec.max_cap,
  true,
  CURRENT_TIMESTAMP
FROM "branches" b
JOIN ay ON ay."institute_id" = b."institute_id"
CROSS JOIN (VALUES
  ('UPSC-GS-2027', 'UPSC-M1', 'UPSC Morning Batch 01', 'MORNING', 45),
  ('SSC-CGL-2027', 'SSC-A1', 'SSC Afternoon Batch 01', 'AFTERNOON', 60)
) AS spec(course_code, suffix, label, shift, max_cap)
JOIN "courses" c ON c."institute_id" = b."institute_id" AND c."code" = spec.course_code
WHERE b."is_active" = true
ON CONFLICT ("institute_id", "code") DO UPDATE SET
  "is_active" = true,
  "updated_at" = CURRENT_TIMESTAMP;

-- Initial Atomic Numbering Sequence Keys (ADM & EMP per active branch)
INSERT INTO "number_sequences" ("institute_id", "scope_key", "last_value", "updated_at")
SELECT b."institute_id", 'ADM:2026:' || b."code", 0, CURRENT_TIMESTAMP
FROM "branches" b
JOIN "institutes" i ON i."id" = b."institute_id" AND i."code" = 'TAKSHASHILA'
UNION ALL
SELECT b."institute_id", 'EMP:' || b."code", 0, CURRENT_TIMESTAMP
FROM "branches" b
JOIN "institutes" i ON i."id" = b."institute_id" AND i."code" = 'TAKSHASHILA'
ON CONFLICT ("institute_id", "scope_key") DO NOTHING;

COMMIT;
