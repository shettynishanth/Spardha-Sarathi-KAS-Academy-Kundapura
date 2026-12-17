import "server-only";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError } from "@/lib/auth/session";
import {
  canAccessBranch,
  hasNonPortalPermission,
  hasPortalPermission,
  type AuthContext,
} from "@/lib/auth/scope";
import { DomainError } from "@/lib/db/status";
import { isValidUuid } from "@/lib/validations/ids";
import type { ExamTypeValue } from "@/lib/validations/stage4d";
import type { ExamMarkStatusValue } from "@/lib/validations/stage4d-phase5";
import type { ExamResultOutcomeValue } from "@/lib/validations/stage4d-phase5-results";
import { portalStudentResultsQuerySchema } from "@/lib/validations/stage4d-phase6";
import { parseDecimalToScaledInt, formatScaledIntToString } from "./examination-results-scope";

export interface PortalPublishedSubjectScoreDto {
  examSubjectId: string;
  subjectCode: string;
  subjectName: string;
  maxMarks: number;
  passingMarks: number;
  markStatus: ExamMarkStatusValue;
  marksObtained: number | null;
  subjectOutcome: "PASS" | "FAIL" | "ABSENT" | "EXEMPT";
}

export interface PortalPublishedStudentScorecardDto {
  resultId: string;
  registrationId: string;
  studentId: string;
  studentName: string;
  admissionNumber: string;
  rollNumber: string | null;
  batch: { id: string; code: string; name: string } | null;
  totalObtained: number;
  totalMaxMarks: number;
  percentage: number | null;
  outcome: ExamResultOutcomeValue;
  evaluatedSubjectCount: number;
  absentSubjectCount: number;
  exemptSubjectCount: number;
  passedSubjectCount: number;
  failedSubjectCount: number;
  subjects: PortalPublishedSubjectScoreDto[];
}

export type PortalExamResultDetailPayload =
  | { status: "NOT_FOUND" }
  | { status: "FORBIDDEN" }
  | {
      status: "OK";
      examination: {
        id: string;
        code: string;
        name: string;
        examType: ExamTypeValue;
        startDate: string;
        endDate: string;
        publishedAt: string;
        branch: { code: string; name: string };
        academicYear: { code: string; name: string };
        course: { code: string; title: string };
      };
      scorecards: PortalPublishedStudentScorecardDto[];
    };

export interface StudentPublishedExamSummaryCardDto {
  resultId: string;
  examinationId: string;
  examinationCode: string;
  examinationName: string;
  examType: ExamTypeValue;
  startDate: string;
  endDate: string;
  publishedAt: string;
  courseCode: string;
  courseTitle: string;
  academicYearCode: string;
  batch: { id: string; code: string; name: string } | null;
  totalObtained: number;
  totalMaxMarks: number;
  percentage: number | null;
  outcome: ExamResultOutcomeValue;
  evaluatedSubjectCount: number;
  absentSubjectCount: number;
  exemptSubjectCount: number;
  passedSubjectCount: number;
  failedSubjectCount: number;
  subjects: PortalPublishedSubjectScoreDto[];
}

export type StudentPublishedResultsPayload =
  | { status: "NOT_FOUND" }
  | { status: "FORBIDDEN" }
  | {
      status: "OK";
      studentId: string;
      items: StudentPublishedExamSummaryCardDto[];
      totalCount: number;
      page: number;
      pageSize: number;
      totalPages: number;
    };

function deriveSubjectOutcome(params: {
  status: ExamMarkStatusValue;
  marksObtained: { toString(): string } | number | null;
  passingMarks: { toString(): string } | number;
}): "PASS" | "FAIL" | "ABSENT" | "EXEMPT" {
  if (params.status === "EXEMPT") return "EXEMPT";
  if (params.status === "ABSENT" || params.marksObtained === null) {
    return "ABSENT";
  }
  const obtainedScaled = parseDecimalToScaledInt(params.marksObtained);
  const passingScaled = parseDecimalToScaledInt(params.passingMarks);
  return obtainedScaled >= passingScaled ? "PASS" : "FAIL";
}

/**
 * Strictly returns published official results for self (STUDENT) or linked wards (PARENT)
 * for a single examination.
 * - Rejects unapproved/unpublished or inactive examinations (`NOT_FOUND`).
 * - Excludes internal remarks, correction history, and peer records.
 * - Scopes strictly to `getPortalStudentIds(ctx)` even on multi-role/dual-profile users.
 */
export async function getPortalExaminationResultDetail(
  ctx: AuthContext,
  examinationId: string
): Promise<PortalExamResultDetailPayload> {
  const canPortalStudentView = hasPortalPermission(
    ctx,
    "STUDENT",
    PERMISSIONS.EXAMINATIONS_VIEW
  );
  const canPortalParentView = hasPortalPermission(
    ctx,
    "PARENT",
    PERMISSIONS.EXAMINATIONS_VIEW
  );
  const portalStudentIds = Array.from(
    new Set([
      ...(canPortalStudentView && ctx.studentId ? [ctx.studentId] : []),
      ...(canPortalParentView ? ctx.wardStudentIds : []),
    ])
  );

  if (portalStudentIds.length === 0) {
    return { status: "FORBIDDEN" };
  }

  if (!isValidUuid(examinationId)) {
    return { status: "NOT_FOUND" };
  }

  const examination = await prisma.examination.findUnique({
    where: { id: examinationId },
    select: {
      id: true,
      instituteId: true,
      code: true,
      name: true,
      examType: true,
      startDate: true,
      endDate: true,
      isActive: true,
      resultStatus: true,
      publishedAt: true,
      branch: { select: { code: true, name: true } },
      academicYear: { select: { code: true, name: true } },
      course: { select: { code: true, title: true } },
      subjects: {
        orderBy: [
          { displayOrder: "asc" },
          { examDate: "asc" },
          { startTime: "asc" },
        ],
        select: {
          id: true,
          subjectCode: true,
          subjectName: true,
          maxMarks: true,
          passingMarks: true,
        },
      },
    },
  });

  if (
    !examination ||
    examination.instituteId !== ctx.instituteId ||
    !examination.isActive ||
    examination.resultStatus !== "PUBLISHED" ||
    !examination.publishedAt
  ) {
    return { status: "NOT_FOUND" };
  }

  const results = await prisma.examStudentResult.findMany({
    where: {
      examinationId: examination.id,
      instituteId: ctx.instituteId,
      studentId: { in: portalStudentIds },
      registration: { status: "REGISTERED" },
      student: { deletedAt: null },
    },
    orderBy: [{ student: { admissionNumber: "asc" } }],
    select: {
      id: true,
      registrationId: true,
      studentId: true,
      totalObtained: true,
      totalMaxMarks: true,
      percentage: true,
      outcome: true,
      evaluatedSubjectCount: true,
      absentSubjectCount: true,
      exemptSubjectCount: true,
      passedSubjectCount: true,
      failedSubjectCount: true,
      batch: { select: { id: true, code: true, name: true } },
      student: {
        select: {
          admissionNumber: true,
          rollNumber: true,
          user: { select: { fullName: true } },
        },
      },
    },
  });

  if (results.length === 0) {
    const anyReg = await prisma.examRegistration.findFirst({
      where: {
        examinationId: examination.id,
        instituteId: ctx.instituteId,
        studentId: { in: portalStudentIds },
        status: "REGISTERED",
        student: { deletedAt: null },
      },
      select: { id: true },
    });
    if (!anyReg) {
      return { status: "FORBIDDEN" };
    }
  }

  const marks = await prisma.examMark.findMany({
    where: {
      examinationId: examination.id,
      instituteId: ctx.instituteId,
      registrationId: { in: results.map((r) => r.registrationId) },
      isDraft: false,
    },
    select: {
      registrationId: true,
      examSubjectId: true,
      status: true,
      marksObtained: true,
    },
  });

  const markMap = new Map<string, (typeof marks)[number]>();
  for (const m of marks) {
    markMap.set(`${m.registrationId}:${m.examSubjectId}`, m);
  }

  const scorecards: PortalPublishedStudentScorecardDto[] = results.map(
    (resRow) => ({
      resultId: resRow.id,
      registrationId: resRow.registrationId,
      studentId: resRow.studentId,
      studentName: resRow.student.user.fullName,
      admissionNumber: resRow.student.admissionNumber,
      rollNumber: resRow.student.rollNumber,
      batch: resRow.batch,
      totalObtained: Number(
        formatScaledIntToString(parseDecimalToScaledInt(resRow.totalObtained))
      ),
      totalMaxMarks: Number(
        formatScaledIntToString(parseDecimalToScaledInt(resRow.totalMaxMarks))
      ),
      percentage:
        resRow.percentage !== null
          ? Number(
              formatScaledIntToString(
                parseDecimalToScaledInt(resRow.percentage)
              )
            )
          : null,
      outcome: resRow.outcome as ExamResultOutcomeValue,
      evaluatedSubjectCount: resRow.evaluatedSubjectCount,
      absentSubjectCount: resRow.absentSubjectCount,
      exemptSubjectCount: resRow.exemptSubjectCount,
      passedSubjectCount: resRow.passedSubjectCount,
      failedSubjectCount: resRow.failedSubjectCount,
      subjects: examination.subjects.map((subj) => {
        const mark = markMap.get(`${resRow.registrationId}:${subj.id}`);
        const markStatus: ExamMarkStatusValue =
          (mark?.status as ExamMarkStatusValue | undefined) ?? "ABSENT";
        return {
          examSubjectId: subj.id,
          subjectCode: subj.subjectCode,
          subjectName: subj.subjectName,
          maxMarks: Number(subj.maxMarks),
          passingMarks: Number(subj.passingMarks),
          markStatus,
          marksObtained:
            mark && mark.marksObtained !== null
              ? Number(mark.marksObtained)
              : null,
          subjectOutcome: deriveSubjectOutcome({
            status: markStatus,
            marksObtained: mark?.marksObtained ?? null,
            passingMarks: subj.passingMarks,
          }),
        };
      }),
    })
  );

  return {
    status: "OK",
    examination: {
      id: examination.id,
      code: examination.code,
      name: examination.name,
      examType: examination.examType as ExamTypeValue,
      startDate: examination.startDate.toISOString().slice(0, 10),
      endDate: examination.endDate.toISOString().slice(0, 10),
      publishedAt: examination.publishedAt.toISOString(),
      branch: examination.branch,
      academicYear: examination.academicYear,
      course: examination.course,
    },
    scorecards,
  };
}

/**
 * Returns published examination results for a single student profile (`/erp/students/[id]`),
 * enforcing `canAccessStudentRecord()` + `EXAMINATIONS_VIEW` + `isActive && PUBLISHED` ONLY.
 */
export async function getStudentPublishedExamResults(
  ctx: AuthContext,
  studentId: string,
  rawQuery: Partial<
    Omit<
      ReturnType<typeof portalStudentResultsQuerySchema.parse>,
      "studentId"
    >
  > = {}
): Promise<StudentPublishedResultsPayload> {
  const canNonPortalExamView = hasNonPortalPermission(
    ctx,
    PERMISSIONS.EXAMINATIONS_VIEW
  );
  const canStudentPortalExamView = hasPortalPermission(
    ctx,
    "STUDENT",
    PERMISSIONS.EXAMINATIONS_VIEW
  );
  const canParentPortalExamView = hasPortalPermission(
    ctx,
    "PARENT",
    PERMISSIONS.EXAMINATIONS_VIEW
  );

  if (
    !canNonPortalExamView &&
    !canStudentPortalExamView &&
    !canParentPortalExamView
  ) {
    throw new AuthorizationError(
      "Forbidden: missing 'examinations:view' permission.",
      403
    );
  }

  if (!isValidUuid(studentId)) {
    return { status: "NOT_FOUND" };
  }

  const parsed = portalStudentResultsQuerySchema.safeParse({
    studentId,
    search: rawQuery.search,
    page: rawQuery.page,
    pageSize: rawQuery.pageSize,
  });
  if (!parsed.success) {
    throw new DomainError(
      parsed.error.issues[0]?.message ?? "Invalid student results query."
    );
  }
  const filters = parsed.data;

  const student = await prisma.student.findUnique({
    where: { id: filters.studentId },
    select: {
      id: true,
      instituteId: true,
      branchId: true,
      deletedAt: true,
    },
  });

  if (
    !student ||
    student.instituteId !== ctx.instituteId ||
    student.deletedAt !== null
  ) {
    return { status: "NOT_FOUND" };
  }

  const authorizedByStaff =
    canNonPortalExamView && canAccessBranch(ctx, student.branchId);
  const authorizedByStudentSelf =
    canStudentPortalExamView && ctx.studentId === student.id;
  const authorizedByParentWard =
    canParentPortalExamView && ctx.wardStudentIds.includes(student.id);

  if (!authorizedByStaff && !authorizedByStudentSelf && !authorizedByParentWard) {
    return { status: "FORBIDDEN" };
  }

  const searchFilter = filters.search
    ? {
        OR: [
          {
            code: {
              contains: filters.search,
              mode: "insensitive" as const,
            },
          },
          {
            name: {
              contains: filters.search,
              mode: "insensitive" as const,
            },
          },
        ],
      }
    : {};

  const whereClause = {
    instituteId: ctx.instituteId,
    studentId: student.id,
    registration: { status: "REGISTERED" as const },
    examination: {
      instituteId: ctx.instituteId,
      isActive: true,
      resultStatus: "PUBLISHED" as const,
      publishedAt: { not: null },
      ...searchFilter,
    },
  };

  const [rows, totalCount] = await Promise.all([
    prisma.examStudentResult.findMany({
      where: whereClause,
      orderBy: [{ examination: { publishedAt: "desc" } }],
      skip: (filters.page - 1) * filters.pageSize,
      take: filters.pageSize,
      select: {
        id: true,
        registrationId: true,
        totalObtained: true,
        totalMaxMarks: true,
        percentage: true,
        outcome: true,
        evaluatedSubjectCount: true,
        absentSubjectCount: true,
        exemptSubjectCount: true,
        passedSubjectCount: true,
        failedSubjectCount: true,
        batch: { select: { id: true, code: true, name: true } },
        examination: {
          select: {
            id: true,
            code: true,
            name: true,
            examType: true,
            startDate: true,
            endDate: true,
            publishedAt: true,
            course: { select: { code: true, title: true } },
            academicYear: { select: { code: true } },
            subjects: {
              orderBy: [
                { displayOrder: "asc" },
                { examDate: "asc" },
                { startTime: "asc" },
              ],
              select: {
                id: true,
                subjectCode: true,
                subjectName: true,
                maxMarks: true,
                passingMarks: true,
              },
            },
          },
        },
      },
    }),
    prisma.examStudentResult.count({ where: whereClause }),
  ]);

  const marks =
    rows.length > 0
      ? await prisma.examMark.findMany({
          where: {
            instituteId: ctx.instituteId,
            studentId: student.id,
            registrationId: { in: rows.map((r) => r.registrationId) },
            isDraft: false,
          },
          select: {
            registrationId: true,
            examSubjectId: true,
            status: true,
            marksObtained: true,
          },
        })
      : [];

  const markMap = new Map<string, (typeof marks)[number]>();
  for (const m of marks) {
    markMap.set(`${m.registrationId}:${m.examSubjectId}`, m);
  }

  const items: StudentPublishedExamSummaryCardDto[] = rows.map((row) => ({
    resultId: row.id,
    examinationId: row.examination.id,
    examinationCode: row.examination.code,
    examinationName: row.examination.name,
    examType: row.examination.examType as ExamTypeValue,
    startDate: row.examination.startDate.toISOString().slice(0, 10),
    endDate: row.examination.endDate.toISOString().slice(0, 10),
    publishedAt: row.examination.publishedAt
      ? row.examination.publishedAt.toISOString()
      : new Date(0).toISOString(),
    courseCode: row.examination.course.code,
    courseTitle: row.examination.course.title,
    academicYearCode: row.examination.academicYear.code,
    batch: row.batch,
    totalObtained: Number(row.totalObtained),
    totalMaxMarks: Number(row.totalMaxMarks),
    percentage: row.percentage !== null ? Number(row.percentage) : null,
    outcome: row.outcome as ExamResultOutcomeValue,
    evaluatedSubjectCount: row.evaluatedSubjectCount,
    absentSubjectCount: row.absentSubjectCount,
    exemptSubjectCount: row.exemptSubjectCount,
    passedSubjectCount: row.passedSubjectCount,
    failedSubjectCount: row.failedSubjectCount,
    subjects: row.examination.subjects.map((subj) => {
      const mark = markMap.get(`${row.registrationId}:${subj.id}`);
      const markStatus: ExamMarkStatusValue =
        (mark?.status as ExamMarkStatusValue | undefined) ?? "ABSENT";
      return {
        examSubjectId: subj.id,
        subjectCode: subj.subjectCode,
        subjectName: subj.subjectName,
        maxMarks: Number(subj.maxMarks),
        passingMarks: Number(subj.passingMarks),
        markStatus,
        marksObtained:
          mark && mark.marksObtained !== null ? Number(mark.marksObtained) : null,
        subjectOutcome: deriveSubjectOutcome({
          status: markStatus,
          marksObtained: mark?.marksObtained ?? null,
          passingMarks: subj.passingMarks,
        }),
      };
    }),
  }));

  return {
    status: "OK",
    studentId: student.id,
    items,
    totalCount,
    page: filters.page,
    pageSize: filters.pageSize,
    totalPages: Math.max(1, Math.ceil(totalCount / filters.pageSize)),
  };
}
