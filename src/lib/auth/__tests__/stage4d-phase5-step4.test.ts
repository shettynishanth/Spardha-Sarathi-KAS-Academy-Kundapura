import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS, ROLE_DEFINITIONS } from "../permissions";
import type { AuthContext } from "../scope";
import type { ExamResultStatusValue } from "../../validations/stage4d";
import type { ExamMarkStatusValue } from "../../validations/stage4d-phase5";

const INST_A = "11111111-1111-4111-8111-111111111111";
const INST_B = "22222222-2222-4222-8222-222222222222";
const BRANCH_A1 = "33333333-3333-4333-8333-333333333331";
const BRANCH_A2 = "33333333-3333-4333-8333-333333333332";
const YEAR_A1 = "44444444-4444-4444-8444-444444444441";
const COURSE_A1 = "55555555-5555-4555-8555-555555555551";
const BATCH_A1 = "66666666-6666-4666-8666-666666666661";
const EXAM_A1 = "77777777-7777-4777-8777-777777777771";
const SUBJ_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const REG_1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const MARK_1 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const HIST_1 = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const USER_ADMIN = "88888888-8888-4888-8888-888888888881";
const USER_BM = "88888888-8888-4888-8888-888888888882";
const USER_PRIN = "88888888-8888-4888-8888-888888888883";
const USER_FAC = "88888888-8888-4888-8888-888888888884";
const STU_1 = "99999999-9999-4999-8999-999999999991";

const TS_1 = new Date("2027-04-12T10:00:00.000Z");
const TS_2 = new Date("2027-04-12T10:05:00.000Z");

function permsForRole(roleCode: (typeof ROLE_DEFINITIONS)[number]["code"]) {
  return (
    ROLE_DEFINITIONS.find((r) => r.code === roleCode)?.permissions ?? []
  );
}

const { mockRequireApiPermission, mockRecordAuditLog, mockPrisma } = vi.hoisted(() => ({
  mockRequireApiPermission: vi.fn(),
  mockRecordAuditLog: vi.fn(),
  mockPrisma: {
    examination: { findUnique: vi.fn(), update: vi.fn() },
    examSubject: { findUnique: vi.fn() },
    examRegistration: { findMany: vi.fn(), findUnique: vi.fn() },
    examMark: { findUnique: vi.fn(), update: vi.fn() },
    examMarkCorrectionHistory: { findMany: vi.fn(), create: vi.fn() },
    examStatusTransitionHistory: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/audit/logger", () => ({
  recordAuditLog: (...args: unknown[]) => mockRecordAuditLog(...args),
}));
vi.mock("@/lib/auth/session", async () => ({
  AuthorizationError: class AuthorizationError extends Error {
    statusCode: number;
    constructor(message: string, statusCode = 403) {
      super(message);
      this.name = "AuthorizationError";
      this.statusCode = statusCode;
    }
  },
  requireApiPermission: (...args: unknown[]) =>
    mockRequireApiPermission(...args),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: mockPrisma,
}));

function makeCtx(
  role: (typeof ROLE_DEFINITIONS)[number]["code"],
  overrides: Partial<AuthContext> = {}
): AuthContext {
  const userByRole: Record<string, string> = {
    INSTITUTE_ADMIN: USER_ADMIN,
    BRANCH_MANAGER: USER_BM,
    PRINCIPAL: USER_PRIN,
    FACULTY: USER_FAC,
  };
  return {
    userId: userByRole[role] ?? USER_ADMIN,
    authUserId: `auth-${role.toLowerCase()}`,
    email: `${role.toLowerCase()}@inst-a.test`,
    fullName: `${role} User`,
    instituteId: INST_A,
    instituteName: "Institute A",
    instituteShortName: "InstA",
    defaultBranchId: BRANCH_A1,
    roles: [role],
    permissions: permsForRole(role),
    isGlobalScope: role === "SUPER_ADMIN" || role === "INSTITUTE_ADMIN" || role === "PRINCIPAL",
    allowedBranchIds: [BRANCH_A1],
    studentId: role === "STUDENT" ? STU_1 : null,
    staffId: null,
    facultyId: role === "FACULTY" ? "fac-1" : null,
    guardianId: null,
    wardStudentIds: role === "PARENT" ? [STU_1] : [],
    ...overrides,
  };
}

function makeLockedExamRow(overrides: Record<string, unknown> = {}) {
  return {
    id: EXAM_A1,
    institute_id: INST_A,
    branch_id: BRANCH_A1,
    academic_year_id: YEAR_A1,
    course_id: COURSE_A1,
    batch_id: BATCH_A1 as string | null,
    code: "UPSC-2027-01",
    name: "UPSC Prelims Mock 01",
    start_date: new Date("2027-04-10T00:00:00.000Z"),
    end_date: new Date("2027-04-12T00:00:00.000Z"),
    registration_deadline: null,
    is_active: true,
    result_status: "MARKS_SUBMITTED" as ExamResultStatusValue,
    ...overrides,
  };
}

function makeLockedSubjectRow(overrides: Record<string, unknown> = {}) {
  return {
    id: SUBJ_1,
    examination_id: EXAM_A1,
    institute_id: INST_A,
    subject_code: "GS1",
    subject_name: "General Studies Paper I",
    max_marks: 100,
    passing_marks: 35,
    ...overrides,
  };
}

function makeLockedTargetMarkRow(overrides: Record<string, unknown> = {}) {
  return {
    id: MARK_1,
    examination_id: EXAM_A1,
    exam_subject_id: SUBJ_1,
    registration_id: REG_1,
    institute_id: INST_A,
    student_id: STU_1,
    status: "EVALUATED" as ExamMarkStatusValue,
    marks_obtained: 72,
    remarks: "Initial entry",
    is_draft: false,
    updated_at: TS_1,
    ...overrides,
  };
}

describe("Stage 4D Phase 5 Step 4 — Review Start & Return for Correction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("starts review cleanly for authorized Principal, records transition history + audit, and rejects unauthorized/invalid transitions", async () => {
    const { startExaminationMarksReview } = await import(
      "@/lib/services/examination-marks-review"
    );

    // 1. FACULTY lacks EXAMINATIONS_RESULTS_REVIEW -> 403
    await expect(
      startExaminationMarksReview(makeCtx("FACULTY"), EXAM_A1)
    ).rejects.toThrow(/forbidden/i);

    // 2. Invalid transition (DRAFT or UNDER_REVIEW rejected)
    for (const badStatus of ["DRAFT", "UNDER_REVIEW", "APPROVED", "PUBLISHED"] as const) {
      mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
        cb({
          $queryRaw: vi
            .fn()
            .mockResolvedValue([makeLockedExamRow({ result_status: badStatus })]),
        })
      );
      await expect(
        startExaminationMarksReview(makeCtx("PRINCIPAL"), EXAM_A1)
      ).rejects.toThrow(/MARKS_SUBMITTED/i);
    }

    // 3. Valid start from MARKS_SUBMITTED -> UNDER_REVIEW
    const examUpdateMock = vi.fn().mockResolvedValue({
      id: EXAM_A1,
      code: "UPSC-2027-01",
      branchId: BRANCH_A1,
      resultStatus: "UNDER_REVIEW",
      reviewedAt: TS_2,
    });
    const transCreateMock = vi.fn().mockResolvedValue({ id: "trans-rev-1" });

    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"')) return [makeLockedExamRow()];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [
            {
              id: MARK_1,
              exam_subject_id: SUBJ_1,
              registration_id: REG_1,
              student_id: STU_1,
              status: "EVALUATED",
              marks_obtained: 72,
              is_draft: false,
            },
          ];
        }),
        examRegistration: {
          findMany: vi
            .fn()
            .mockResolvedValue([{ id: REG_1, studentId: STU_1, status: "REGISTERED" }]),
        },
        examination: { update: examUpdateMock },
        examStatusTransitionHistory: { create: transCreateMock },
      })
    );

    const started = await startExaminationMarksReview(makeCtx("PRINCIPAL"), EXAM_A1);
    expect(started.resultStatus).toBe("UNDER_REVIEW");
    expect(examUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          resultStatus: "UNDER_REVIEW",
          reviewedById: USER_PRIN,
        }),
      })
    );
    expect(transCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          previousStatus: "MARKS_SUBMITTED",
          newStatus: "UNDER_REVIEW",
          actedById: USER_PRIN,
        }),
      })
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "EXAM_MARKS_REVIEW_STARTED" })
    );
  });

  it("returns examination for correction with mandatory reason while preserving submitted marks and blocking APPROVED/PUBLISHED", async () => {
    const { returnExaminationMarksForCorrection } = await import(
      "@/lib/services/examination-marks-review"
    );

    // Invalid short reason rejected
    await expect(
      returnExaminationMarksForCorrection(makeCtx("PRINCIPAL"), EXAM_A1, "no")
    ).rejects.toThrow(/3/);

    // Rejected when already APPROVED or PUBLISHED
    for (const locked of ["APPROVED", "PUBLISHED", "DRAFT", "RETURNED_FOR_CORRECTION"] as const) {
      mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
        cb({
          $queryRaw: vi
            .fn()
            .mockResolvedValue([makeLockedExamRow({ result_status: locked })]),
        })
      );
      await expect(
        returnExaminationMarksForCorrection(
          makeCtx("PRINCIPAL"),
          EXAM_A1,
          "Need correction check"
        )
      ).rejects.toThrow(/MARKS_SUBMITTED.*UNDER_REVIEW/i);
    }

    // Valid return from UNDER_REVIEW preserves marks (never updates exam_marks)
    const examUpdateMock = vi.fn().mockResolvedValue({
      id: EXAM_A1,
      code: "UPSC-2027-01",
      branchId: BRANCH_A1,
      resultStatus: "RETURNED_FOR_CORRECTION",
      lastDecisionReason: "Recheck GS1 question 3 totals",
    });
    const transCreateMock = vi.fn().mockResolvedValue({ id: "trans-ret-1" });
    const markUpdateSpy = vi.fn();

    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi
          .fn()
          .mockResolvedValue([makeLockedExamRow({ result_status: "UNDER_REVIEW" })]),
        examination: { update: examUpdateMock },
        examStatusTransitionHistory: { create: transCreateMock },
        examMark: { update: markUpdateSpy },
      })
    );

    const returned = await returnExaminationMarksForCorrection(
      makeCtx("PRINCIPAL"),
      EXAM_A1,
      "Recheck GS1 question 3 totals"
    );
    expect(returned.resultStatus).toBe("RETURNED_FOR_CORRECTION");
    expect(markUpdateSpy).not.toHaveBeenCalled();
    expect(transCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          previousStatus: "UNDER_REVIEW",
          newStatus: "RETURNED_FOR_CORRECTION",
          reason: "Recheck GS1 question 3 totals",
        }),
      })
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "EXAM_MARKS_RETURNED_FOR_CORRECTION" })
    );
  });
});

describe("Stage 4D Phase 5 Step 4 — Authorized Correction, Concurrency & Resubmission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("denies ordinary FACULTY correction, enforces max marks, ABSENT/EXEMPT null, reason, stale updatedAt, and APPROVED/PUBLISHED/DRAFT hard locks", async () => {
    const { correctSubmittedExamMark } = await import(
      "@/lib/services/examination-marks-review"
    );

    // 1. FACULTY denied 403
    await expect(
      correctSubmittedExamMark(makeCtx("FACULTY"), {
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        markId: MARK_1,
        status: "EVALUATED",
        marksObtained: 80,
        reason: "Faculty attempt",
        expectedUpdatedAt: TS_1.toISOString(),
      })
    ).rejects.toThrow(/forbidden/i);

    // 2. Missing reason rejected
    await expect(
      correctSubmittedExamMark(makeCtx("BRANCH_MANAGER"), {
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        markId: MARK_1,
        status: "EVALUATED",
        marksObtained: 80,
        reason: "ok",
        expectedUpdatedAt: TS_1.toISOString(),
      })
    ).rejects.toThrow(/3/);

    // 3. ABSENT with non-null marks rejected
    await expect(
      correctSubmittedExamMark(makeCtx("BRANCH_MANAGER"), {
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        markId: MARK_1,
        status: "ABSENT",
        marksObtained: 0,
        reason: "Marking absent",
        expectedUpdatedAt: TS_1.toISOString(),
      })
    ).rejects.toThrow(/must be blank\/null/i);

    // 4. Hard-locked in DRAFT, APPROVED, PUBLISHED
    for (const blockedStatus of ["DRAFT", "APPROVED", "PUBLISHED"] as const) {
      mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
        cb({
          $queryRaw: vi
            .fn()
            .mockResolvedValue([makeLockedExamRow({ result_status: blockedStatus })]),
        })
      );
      await expect(
        correctSubmittedExamMark(makeCtx("BRANCH_MANAGER"), {
          examinationId: EXAM_A1,
          examSubjectId: SUBJ_1,
          markId: MARK_1,
          status: "EVALUATED",
          marksObtained: 80,
          reason: "Attempted change",
          expectedUpdatedAt: TS_1.toISOString(),
        })
      ).rejects.toThrow(/not permitted/i);
    }

    // 5. Marks above subject max rejected
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"'))
            return [makeLockedExamRow({ result_status: "RETURNED_FOR_CORRECTION" })];
          if (sql.includes('FROM "exam_subjects"'))
            return [makeLockedSubjectRow({ max_marks: 100 })];
          return [makeLockedTargetMarkRow()];
        }),
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            examinationId: EXAM_A1,
            instituteId: INST_A,
            studentId: STU_1,
            status: "REGISTERED",
            student: { id: STU_1, instituteId: INST_A, deletedAt: null },
          }),
        },
      })
    );
    await expect(
      correctSubmittedExamMark(makeCtx("BRANCH_MANAGER"), {
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        markId: MARK_1,
        status: "EVALUATED",
        marksObtained: 105,
        reason: "Over max marks",
        expectedUpdatedAt: TS_1.toISOString(),
      })
    ).rejects.toThrow(/exceed subject maximum/i);

    // 6. Stale updatedAt rejected
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"')) return [makeLockedExamRow()];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [makeLockedTargetMarkRow({ updated_at: TS_2 })];
        }),
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            examinationId: EXAM_A1,
            instituteId: INST_A,
            studentId: STU_1,
            status: "REGISTERED",
            student: { id: STU_1, instituteId: INST_A, deletedAt: null },
          }),
        },
      })
    );
    await expect(
      correctSubmittedExamMark(makeCtx("BRANCH_MANAGER"), {
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        markId: MARK_1,
        status: "EVALUATED",
        marksObtained: 78,
        reason: "Stale client token",
        expectedUpdatedAt: TS_1.toISOString(),
      })
    ).rejects.toThrow(/modified concurrently/i);
  });

  it("captures previous locked values, inserts one immutable history entry, preserves isDraft=false, rolls back atomically, and serializes concurrent corrections", async () => {
    const { correctSubmittedExamMark } = await import(
      "@/lib/services/examination-marks-review"
    );

    const histCreateMock = vi.fn().mockResolvedValue({ id: HIST_1 });
    const markUpdateMock = vi.fn().mockResolvedValue({
      id: MARK_1,
      examinationId: EXAM_A1,
      examSubjectId: SUBJ_1,
      studentId: STU_1,
      status: "EVALUATED",
      marksObtained: 84.5,
      remarks: "Recounted paper",
      isDraft: false,
      lastCorrectionReason: "Retotaled Q4 (+12.5)",
      lastCorrectedAt: TS_2,
      updatedAt: TS_2,
    });

    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"'))
            return [makeLockedExamRow({ result_status: "RETURNED_FOR_CORRECTION" })];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [
            makeLockedTargetMarkRow({
              marks_obtained: 72,
              status: "EVALUATED",
              remarks: "Initial entry",
            }),
          ];
        }),
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            examinationId: EXAM_A1,
            instituteId: INST_A,
            studentId: STU_1,
            status: "REGISTERED",
            student: { id: STU_1, instituteId: INST_A, deletedAt: null },
          }),
        },
        examMarkCorrectionHistory: { create: histCreateMock },
        examMark: { update: markUpdateMock },
      })
    );

    const corrected = await correctSubmittedExamMark(makeCtx("BRANCH_MANAGER"), {
      examinationId: EXAM_A1,
      examSubjectId: SUBJ_1,
      markId: MARK_1,
      status: "EVALUATED",
      marksObtained: 84.5,
      remarks: "Recounted paper",
      reason: "Retotaled Q4 (+12.5)",
      expectedUpdatedAt: TS_1.toISOString(),
    });

    expect(corrected.historyId).toBe(HIST_1);
    expect(corrected.mark.marksObtained).toBe(84.5);
    expect(corrected.mark.isDraft).toBe(false);
    expect(histCreateMock).toHaveBeenCalledTimes(1);
    const histData = histCreateMock.mock.calls[0]?.[0]?.data;
    expect(histData).toMatchObject({
      examMarkId: MARK_1,
      examinationId: EXAM_A1,
      examSubjectId: SUBJ_1,
      studentId: STU_1,
      previousMarks: 72,
      newMarks: 84.5,
      previousStatus: "EVALUATED",
      newStatus: "EVALUATED",
      reason: "Retotaled Q4 (+12.5)",
      correctedById: USER_BM,
    });
    expect(histData).not.toHaveProperty("previousRemarks");
    expect(histData).not.toHaveProperty("newRemarks");
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EXAM_MARK_CORRECTED",
        metadata: expect.objectContaining({
          previousRemarks: "Initial entry",
          newRemarks: "Recounted paper",
        }),
      })
    );

    // Atomic rollback if examMark.update throws (does not emit audit log)
    mockRecordAuditLog.mockClear();
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"')) return [makeLockedExamRow()];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [makeLockedTargetMarkRow()];
        }),
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            examinationId: EXAM_A1,
            instituteId: INST_A,
            studentId: STU_1,
            status: "REGISTERED",
            student: { id: STU_1, instituteId: INST_A, deletedAt: null },
          }),
        },
        examMarkCorrectionHistory: { create: vi.fn().mockResolvedValue({ id: HIST_1 }) },
        examMark: {
          update: vi.fn().mockRejectedValue(new Error("Trigger violation")),
        },
      })
    );
    await expect(
      correctSubmittedExamMark(makeCtx("BRANCH_MANAGER"), {
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        markId: MARK_1,
        status: "EVALUATED",
        marksObtained: 85,
        reason: "Rollback test",
        expectedUpdatedAt: TS_1.toISOString(),
      })
    ).rejects.toThrow(/trigger violation/i);
    expect(mockRecordAuditLog).not.toHaveBeenCalled();

    // Concurrent corrections serialized via FOR UPDATE: 1st succeeds & updates timestamp, 2nd fails stale check
    let currentMarkState = makeLockedTargetMarkRow({ updated_at: TS_1 });
    let histCounter = 0;
    let lockChain = Promise.resolve();

    mockPrisma.$transaction.mockImplementation(async (cb) => {
      const prev = lockChain;
      let release!: () => void;
      lockChain = new Promise<void>((res) => {
        release = res;
      });
      await prev;
      try {
        return await cb({
          $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
            const sql = strings.join("?");
            if (sql.includes('FROM "examinations"')) return [makeLockedExamRow()];
            if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
            return [currentMarkState];
          }),
          examRegistration: {
            findUnique: vi.fn().mockResolvedValue({
              id: REG_1,
              examinationId: EXAM_A1,
              instituteId: INST_A,
              studentId: STU_1,
              status: "REGISTERED",
              student: { id: STU_1, instituteId: INST_A, deletedAt: null },
            }),
          },
          examMarkCorrectionHistory: {
            create: vi.fn().mockImplementation(async () => {
              histCounter += 1;
              return { id: HIST_1 };
            }),
          },
          examMark: {
            update: vi.fn().mockImplementation(async ({ data }) => {
              currentMarkState = makeLockedTargetMarkRow({
                marks_obtained: data.marksObtained,
                updated_at: TS_2,
              });
              return {
                id: MARK_1,
                examinationId: EXAM_A1,
                examSubjectId: SUBJ_1,
                studentId: STU_1,
                status: data.status,
                marksObtained: data.marksObtained,
                remarks: data.remarks,
                isDraft: false,
                lastCorrectionReason: data.lastCorrectionReason,
                lastCorrectedAt: TS_2,
                updatedAt: TS_2,
              };
            }),
          },
        });
      } finally {
        release();
      }
    });

    const [corr1, corr2] = await Promise.allSettled([
      correctSubmittedExamMark(makeCtx("BRANCH_MANAGER"), {
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        markId: MARK_1,
        status: "EVALUATED",
        marksObtained: 80,
        reason: "First correction",
        expectedUpdatedAt: TS_1.toISOString(),
      }),
      correctSubmittedExamMark(makeCtx("INSTITUTE_ADMIN"), {
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        markId: MARK_1,
        status: "EVALUATED",
        marksObtained: 82,
        reason: "Concurrent second correction",
        expectedUpdatedAt: TS_1.toISOString(),
      }),
    ]);

    expect(corr1.status).toBe("fulfilled");
    expect(corr2.status).toBe("rejected");
    expect(histCounter).toBe(1);
  });

  it("resubmits returned marks ONLY for EXAMINATIONS_MARKS_CORRECT, blocks incomplete marks, and enforces history isolation", async () => {
    const {
      resubmitReturnedExaminationMarks,
      getExamMarkCorrectionHistory,
    } = await import("@/lib/services/examination-marks-review");

    // 1. FACULTY denied resubmission
    await expect(
      resubmitReturnedExaminationMarks(makeCtx("FACULTY"), EXAM_A1)
    ).rejects.toThrow(/forbidden/i);

    // 2. Incomplete marks block resubmission
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"'))
            return [makeLockedExamRow({ result_status: "RETURNED_FOR_CORRECTION" })];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return []; // missing mark!
        }),
        examRegistration: {
          findMany: vi
            .fn()
            .mockResolvedValue([{ id: REG_1, studentId: STU_1, status: "REGISTERED" }]),
        },
      })
    );
    await expect(
      resubmitReturnedExaminationMarks(makeCtx("BRANCH_MANAGER"), EXAM_A1)
    ).rejects.toThrow(/missing marks/i);

    // 3. Complete submitted marks (EXEMPT / 0 marks) resubmit cleanly
    const transMock = vi.fn().mockResolvedValue({ id: "trans-resub-1" });
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"'))
            return [makeLockedExamRow({ result_status: "RETURNED_FOR_CORRECTION" })];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [
            {
              id: MARK_1,
              exam_subject_id: SUBJ_1,
              registration_id: REG_1,
              student_id: STU_1,
              status: "EXEMPT",
              marks_obtained: null,
              is_draft: false,
            },
          ];
        }),
        examRegistration: {
          findMany: vi
            .fn()
            .mockResolvedValue([{ id: REG_1, studentId: STU_1, status: "REGISTERED" }]),
        },
        examination: {
          update: vi.fn().mockResolvedValue({
            id: EXAM_A1,
            code: "UPSC-2027-01",
            branchId: BRANCH_A1,
            resultStatus: "MARKS_SUBMITTED",
            submittedAt: TS_2,
          }),
        },
        examStatusTransitionHistory: { create: transMock },
      })
    );
    const resub = await resubmitReturnedExaminationMarks(
      makeCtx("BRANCH_MANAGER"),
      EXAM_A1,
      "All corrections verified"
    );
    expect(resub.resultStatus).toBe("MARKS_SUBMITTED");
    expect(transMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          previousStatus: "RETURNED_FOR_CORRECTION",
          newStatus: "MARKS_SUBMITTED",
        }),
      })
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "EXAM_MARKS_RESUBMITTED" })
    );

    // 4. Correction history denies portal users, foreign institutes, and foreign branches
    await expect(
      getExamMarkCorrectionHistory(makeCtx("STUDENT"), EXAM_A1)
    ).rejects.toThrow(/forbidden/i);

    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_A1,
      instituteId: INST_B,
      branchId: BRANCH_A1,
      code: "EXT",
      name: "External",
    });
    expect(
      await getExamMarkCorrectionHistory(makeCtx("INSTITUTE_ADMIN"), EXAM_A1)
    ).toEqual({ status: "NOT_FOUND" });

    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_A1,
      instituteId: INST_A,
      branchId: BRANCH_A2,
      code: "B2",
      name: "Branch 2 Exam",
    });
    expect(
      await getExamMarkCorrectionHistory(makeCtx("BRANCH_MANAGER"), EXAM_A1)
    ).toEqual({ status: "FORBIDDEN" });
  });
});

describe("Stage 4D Phase 5 Step 4 — API Routes & Server Actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("enforces same-origin, permission separation, UUID validation, and no-store headers on review, correct, and corrections routes & actions", async () => {
    const {
      startExaminationMarksReviewAction,
      returnExaminationMarksForCorrectionAction,
      correctSubmittedExamMarkAction,
      resubmitReturnedExaminationMarksAction,
    } = await import("@/app/erp/exams/actions");
    const { POST: postReview } = await import(
      "@/app/api/erp/exams/[id]/marks/review/route"
    );
    const { PATCH: patchCorrect } = await import(
      "@/app/api/erp/exams/[id]/marks/[markId]/correct/route"
    );
    const { GET: getCorrections } = await import(
      "@/app/api/erp/exams/[id]/marks/[markId]/corrections/route"
    );

    // Cross-origin review & correct rejected 403 + no-store
    const crossReview = await postReview(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/marks/review`,
        {
          method: "POST",
          headers: { origin: "https://evil.test" },
        }
      ),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(crossReview.status).toBe(403);
    expect(crossReview.headers.get("cache-control")).toContain("no-store");

    const crossCorrect = await patchCorrect(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/marks/${MARK_1}/correct`,
        {
          method: "PATCH",
          headers: { origin: "http://erp.academy.edu" },
        }
      ),
      { params: Promise.resolve({ id: EXAM_A1, markId: MARK_1 }) }
    );
    expect(crossCorrect.status).toBe(403);
    expect(crossCorrect.headers.get("cache-control")).toContain("no-store");

    // PRINCIPAL cannot RESUBMIT on /marks/review (lacks EXAMINATIONS_MARKS_CORRECT)
    mockRequireApiPermission.mockResolvedValue(makeCtx("PRINCIPAL"));
    const principalResubmitRes = await postReview(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/marks/review`,
        {
          method: "POST",
          headers: {
            origin: "https://erp.academy.edu",
            "content-type": "application/json",
          },
          body: JSON.stringify({ action: "RESUBMIT" }),
        }
      ),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(principalResubmitRes.status).toBe(403);
    expect(principalResubmitRes.headers.get("cache-control")).toContain(
      "no-store"
    );

    // Invalid UUID on corrections GET returns 400 + no-store
    const badCorrGet = await getCorrections(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/marks/bad-id/corrections`
      ),
      { params: Promise.resolve({ id: EXAM_A1, markId: "bad-id" }) }
    );
    expect(badCorrGet.status).toBe(400);
    expect(badCorrGet.headers.get("cache-control")).toContain("no-store");

    // Server action authorization check
    mockRequireApiPermission.mockResolvedValueOnce(makeCtx("FACULTY"));
    const deniedReturnAction = await returnExaminationMarksForCorrectionAction(
      EXAM_A1,
      "Need correction"
    );
    expect(deniedReturnAction.ok).toBe(false);
    expect(deniedReturnAction.message).toMatch(/forbidden/i);

    mockRequireApiPermission.mockResolvedValueOnce(makeCtx("PRINCIPAL"));
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"')) return [makeLockedExamRow()];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [
            {
              id: MARK_1,
              exam_subject_id: SUBJ_1,
              registration_id: REG_1,
              student_id: STU_1,
              status: "EVALUATED",
              marks_obtained: 72,
              is_draft: false,
            },
          ];
        }),
        examRegistration: {
          findMany: vi
            .fn()
            .mockResolvedValue([{ id: REG_1, studentId: STU_1, status: "REGISTERED" }]),
        },
        examination: {
          update: vi.fn().mockResolvedValue({
            id: EXAM_A1,
            code: "UPSC-2027-01",
            branchId: BRANCH_A1,
            resultStatus: "UNDER_REVIEW",
            reviewedAt: TS_2,
          }),
        },
        examStatusTransitionHistory: {
          create: vi.fn().mockResolvedValue({ id: "t-1" }),
        },
      })
    );
    const okReviewAction = await startExaminationMarksReviewAction(EXAM_A1);
    expect(okReviewAction.ok).toBe(true);

    mockRequireApiPermission.mockResolvedValueOnce(makeCtx("BRANCH_MANAGER"));
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"'))
            return [makeLockedExamRow({ result_status: "RETURNED_FOR_CORRECTION" })];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [makeLockedTargetMarkRow()];
        }),
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            examinationId: EXAM_A1,
            instituteId: INST_A,
            studentId: STU_1,
            status: "REGISTERED",
            student: { id: STU_1, instituteId: INST_A, deletedAt: null },
          }),
        },
        examMarkCorrectionHistory: {
          create: vi.fn().mockResolvedValue({ id: HIST_1 }),
        },
        examMark: {
          update: vi.fn().mockResolvedValue({
            id: MARK_1,
            examinationId: EXAM_A1,
            examSubjectId: SUBJ_1,
            studentId: STU_1,
            status: "EVALUATED",
            marksObtained: 78,
            remarks: null,
            isDraft: false,
            lastCorrectionReason: "Fix score",
            lastCorrectedAt: TS_2,
            updatedAt: TS_2,
          }),
        },
      })
    );
    const okCorrectAction = await correctSubmittedExamMarkAction({
      examinationId: EXAM_A1,
      examSubjectId: SUBJ_1,
      markId: MARK_1,
      status: "EVALUATED",
      marksObtained: 78,
      reason: "Fix score",
      expectedUpdatedAt: TS_1.toISOString(),
    });
    expect(okCorrectAction.ok).toBe(true);

    mockRequireApiPermission.mockResolvedValueOnce(makeCtx("FACULTY"));
    const deniedResubmitAction = await resubmitReturnedExaminationMarksAction(
      EXAM_A1
    );
    expect(deniedResubmitAction.ok).toBe(false);
    expect(deniedResubmitAction.message).toMatch(/forbidden/i);
  });
});
