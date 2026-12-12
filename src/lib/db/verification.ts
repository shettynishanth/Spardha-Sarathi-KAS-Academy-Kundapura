import type { PrismaClient } from "@prisma/client";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { validateDatabaseUrl } from "./status";

export const REQUIRED_TABLES = [
  "institutes",
  "branches",
  "academic_years",
  "courses",
  "batches",
  "number_sequences",
  "users",
  "roles",
  "permissions",
  "role_permissions",
  "user_role_assignments",
  "staff",
  "staff_status_history",
  "faculty",
  "faculty_branch_assignments",
  "faculty_batch_assignments",
  "students",
  "student_enrollment_history",
  "student_status_history",
  "guardians",
  "student_guardians",
  "document_records",
  "audit_logs",
  "notifications",
  "attendance_sessions",
  "attendance_records",
  "attendance_correction_history",
  "examinations",
  "exam_subjects",
  "exam_registrations",
  "exam_marks",
  "exam_mark_correction_history",
  "exam_student_results",
  "exam_status_transition_history",
] as const;

export const REQUIRED_ENUMS = [
  "UserStatus",
  "RoleCode",
  "StaffType",
  "EmploymentType",
  "EmploymentStatus",
  "StudentStatus",
  "GuardianRelation",
  "DocumentOwnerType",
  "DocumentCategory",
  "DocumentStatus",
  "AttendanceStatus",
  "ExamType",
  "ExamResultStatus",
  "ExamRegistrationStatus",
  "ExamMarkStatus",
  "ExamResultOutcome",
] as const;

export interface DatabaseVerificationReport {
  configured: boolean;
  connected: boolean;
  missingTables: string[];
  missingEnums: string[];
  seedPrerequisitesOk: boolean;
  counts: {
    institutes: number;
    branches: number;
    academicYears: number;
    courses: number;
    batches: number;
    roles: number;
    permissions: number;
    rolePermissions: number;
    numberSequences: number;
    users: number;
  } | null;
  errorMessage?: string;
}

export async function runDatabaseVerification(
  prisma: PrismaClient
): Promise<DatabaseVerificationReport> {
  const dbUrlCheck = validateDatabaseUrl(process.env.DATABASE_URL, "DATABASE_URL");
  if (!dbUrlCheck.valid) {
    return {
      configured: false,
      connected: false,
      missingTables: [...REQUIRED_TABLES],
      missingEnums: [...REQUIRED_ENUMS],
      seedPrerequisitesOk: false,
      counts: null,
      errorMessage: dbUrlCheck.diagnostic,
    };
  }

  try {
    await prisma.$queryRawUnsafe("SELECT 1 AS ok");
  } catch (err) {
    return {
      configured: true,
      connected: false,
      missingTables: [...REQUIRED_TABLES],
      missingEnums: [...REQUIRED_ENUMS],
      seedPrerequisitesOk: false,
      counts: null,
      errorMessage:
        err instanceof Error ? err.message : "Unable to connect to PostgreSQL.",
    };
  }

  const [tableRows, enumRows] = await Promise.all([
    prisma.$queryRawUnsafe<{ table_name: string }[]>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`
    ),
    prisma.$queryRawUnsafe<{ typname: string }[]>(
      `SELECT t.typname
       FROM pg_type t
       JOIN pg_namespace n ON n.oid = t.typnamespace
       WHERE n.nspname = 'public' AND t.typtype = 'e'`
    ),
  ]);

  const existingTables = new Set(tableRows.map((r) => r.table_name));
  const existingEnums = new Set(enumRows.map((r) => r.typname));

  const missingTables = REQUIRED_TABLES.filter((t) => !existingTables.has(t));
  const missingEnums = REQUIRED_ENUMS.filter((e) => !existingEnums.has(e));

  if (missingTables.length > 0 || missingEnums.length > 0) {
    return {
      configured: true,
      connected: true,
      missingTables,
      missingEnums,
      seedPrerequisitesOk: false,
      counts: null,
      errorMessage:
        "Database is reachable, but schema migration SQL has not been fully applied.",
    };
  }

  const [
    institutes,
    branches,
    academicYears,
    courses,
    batches,
    roles,
    permissions,
    rolePermissions,
    numberSequences,
    users,
    requiredStagePermissionsCount,
    compositeConstraintRows,
  ] = await Promise.all([
    prisma.institute.count(),
    prisma.branch.count(),
    prisma.academicYear.count(),
    prisma.course.count(),
    prisma.batch.count(),
    prisma.role.count(),
    prisma.permission.count(),
    prisma.rolePermission.count(),
    prisma.numberSequence.count(),
    prisma.user.count(),
    prisma.permission.count({
      where: {
        code: {
          in: [
            PERMISSIONS.ATTENDANCE_MANAGE,
            PERMISSIONS.EXAMINATIONS_VIEW,
            PERMISSIONS.EXAMINATIONS_MANAGE,
            PERMISSIONS.EXAMINATIONS_REGISTER_STUDENTS,
            PERMISSIONS.EXAMINATIONS_MARKS_ENTRY,
            PERMISSIONS.EXAMINATIONS_MARKS_CORRECT,
            PERMISSIONS.EXAMINATIONS_RESULTS_REVIEW,
            PERMISSIONS.EXAMINATIONS_RESULTS_APPROVE,
            PERMISSIONS.EXAMINATIONS_RESULTS_PUBLISH,
            PERMISSIONS.EXAMINATIONS_REPORTS_VIEW,
          ],
        },
      },
    }),
    prisma.$queryRawUnsafe<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conname IN (
         'att_records_session_scope_fkey',
         'exam_subjects_exam_inst_fkey',
         'exam_regs_exam_scope_fkey',
         'exam_marks_subject_scope_fkey',
         'exam_marks_reg_scope_fkey',
         'exam_results_exam_scope_fkey'
       )`
    ),
  ]);

  const seedPrerequisitesOk =
    institutes >= 1 &&
    branches >= 1 &&
    academicYears >= 1 &&
    courses >= 1 &&
    batches >= 1 &&
    roles >= 9 &&
    permissions >= 39 &&
    requiredStagePermissionsCount === 10 &&
    compositeConstraintRows.length === 6 &&
    rolePermissions > 0;

  return {
    configured: true,
    connected: true,
    missingTables: [],
    missingEnums: [],
    seedPrerequisitesOk,
    counts: {
      institutes,
      branches,
      academicYears,
      courses,
      batches,
      roles,
      permissions,
      rolePermissions,
      numberSequences,
      users,
    },
  };
}

export interface TenantHealthReport {
  configured: boolean;
  connected: boolean;
  missingTables: string[];
  missingEnums: string[];
  seedPrerequisitesOk: boolean;
  instituteCounts: {
    branches: number;
    academicYears: number;
    courses: number;
    batches: number;
    users: number;
  } | null;
  errorMessage?: string;
}

/**
 * Runs a strictly tenant-scoped database health check for authenticated ERP administrators.
 * Never returns cross-institute counts or raw PostgreSQL driver error details.
 */
export async function runTenantDatabaseHealthCheck(
  prisma: PrismaClient,
  instituteId: string
): Promise<TenantHealthReport> {
  const dbUrlCheck = validateDatabaseUrl(process.env.DATABASE_URL, "DATABASE_URL");
  if (!dbUrlCheck.valid) {
    return {
      configured: false,
      connected: false,
      missingTables: [...REQUIRED_TABLES],
      missingEnums: [...REQUIRED_ENUMS],
      seedPrerequisitesOk: false,
      instituteCounts: null,
      errorMessage: "Database connection is not configured.",
    };
  }

  try {
    await prisma.$queryRaw`SELECT 1 AS ok`;
  } catch {
    return {
      configured: true,
      connected: false,
      missingTables: [...REQUIRED_TABLES],
      missingEnums: [...REQUIRED_ENUMS],
      seedPrerequisitesOk: false,
      instituteCounts: null,
      errorMessage: "Unable to reach PostgreSQL database.",
    };
  }

  const [tableRows, enumRows] = await Promise.all([
    prisma.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'
    `,
    prisma.$queryRaw<{ typname: string }[]>`
      SELECT t.typname
      FROM pg_type t
      JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname = 'public' AND t.typtype = 'e'
    `,
  ]);

  const existingTables = new Set(tableRows.map((r) => r.table_name));
  const existingEnums = new Set(enumRows.map((r) => r.typname));

  const missingTables = REQUIRED_TABLES.filter((t) => !existingTables.has(t));
  const missingEnums = REQUIRED_ENUMS.filter((e) => !existingEnums.has(e));

  if (missingTables.length > 0 || missingEnums.length > 0) {
    return {
      configured: true,
      connected: true,
      missingTables,
      missingEnums,
      seedPrerequisitesOk: false,
      instituteCounts: null,
      errorMessage:
        "Database is reachable, but schema migrations have not been fully applied.",
    };
  }

  const [branches, academicYears, courses, batches, users, roles, permissions] =
    await Promise.all([
      prisma.branch.count({ where: { instituteId } }),
      prisma.academicYear.count({ where: { instituteId } }),
      prisma.course.count({ where: { instituteId } }),
      prisma.batch.count({ where: { instituteId } }),
      prisma.user.count({ where: { instituteId } }),
      prisma.role.count(),
      prisma.permission.count(),
    ]);

  const seedPrerequisitesOk =
    branches >= 1 &&
    academicYears >= 1 &&
    courses >= 1 &&
    batches >= 1 &&
    roles >= 9 &&
    permissions >= 39;

  return {
    configured: true,
    connected: true,
    missingTables: [],
    missingEnums: [],
    seedPrerequisitesOk,
    instituteCounts: {
      branches,
      academicYears,
      courses,
      batches,
      users,
    },
  };
}
