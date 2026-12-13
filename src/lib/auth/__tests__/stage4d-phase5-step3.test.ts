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
const BATCH_A2 = "66666666-6666-4666-8666-666666666662";
const EXAM_A1 = "77777777-7777-4777-8777-777777777771";
const SUBJ_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const SUBJ_2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const REG_1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const REG_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const REG_3 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3";
const MARK_1 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const USER_ADMIN = "88888888-8888-4888-8888-888888888881";
const USER_FAC = "88888888-8888-4888-8888-888888888882";
const FAC_1 = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
const STU_1 = "99999999-9999-4999-8999-999999999991";
const STU_2 = "99999999-9999-4999-8999-999999999992";
const STU_3 = "99999999-9999-4999-8999-999999999993";

const UPDATED_TS = new Date("2027-03-10T10:00:00.123Z");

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
    facultyBatchAssignment: { findMany: vi.fn() },
    examRegistration: { findMany: vi.fn() },
    examMark: {
      findMany: vi.fn(),
      createMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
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

function makeAdminCtx(overrides: Partial<AuthContext> = {}): AuthContext {
  return {
    userId: USER_ADMIN,
    authUserId: "auth-admin",
    email: "admin@inst-a.test",
    fullName: "Admin A",
    instituteId: INST_A,
    instituteName: "Institute A",
    instituteShortName: "InstA",
    defaultBranchId: BRANCH_A1,
    roles: ["INSTITUTE_ADMIN"],
    permissions: permsForRole("INSTITUTE_ADMIN"),
    isGlobalScope: true,
    allowedBranchIds: [BRANCH_A1],
    studentId: null,
    staffId: null,
    facultyId: null,
    guardianId: null,
    wardStudentIds: [],
    ...overrides,
  };
}

function makeFacultyCtx(overrides: Partial<AuthContext> = {}): AuthContext {
  return makeAdminCtx({
    userId: USER_FAC,
    authUserId: "auth-fac",
    email: "faculty@inst-a.test",
    fullName: "Faculty A",
    roles: ["FACULTY"],
    permissions: permsForRole("FACULTY"),
    isGlobalScope: false,
    allowedBranchIds: [BRANCH_A1],
    facultyId: FAC_1,
    ...overrides,
  });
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
    result_status: "DRAFT" as ExamResultStatusValue,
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

function makeRegWithStudent(params: {
  id: string;
  studentId: string;
  name: string;
  adm: string;
  batchId: string;
  status?: "REGISTERED" | "CANCELLED";
  deletedAt?: Date | null;
}) {
  return {
    id: params.id,
    studentId: params.studentId,
    status: params.status ?? ("REGISTERED" as const),
    student: {
      id: params.studentId,
      instituteId: INST_A,
      deletedAt: params.deletedAt ?? null,
      admissionNumber: params.adm,
      rollNumber: "R-1",
      batchId: params.batchId,
      user: { fullName: params.name },
      batch: {
        id: params.batchId,
        code: params.batchId === BATCH_A1 ? "B1" : "B2",
        name: params.batchId === BATCH_A1 ? "Batch 1" : "Batch 2",
      },
      enrollmentHistory: [
        {
          branchId: BRANCH_A1,
          academicYearId: YEAR_A1,
          courseId: COURSE_A1,
          batchId: params.batchId,
          effectiveFrom: new Date("2027-01-01T00:00:00.000Z"),
          effectiveTo: null,
          isCurrent: true,
          status: "ACTIVE",
        },
      ],
    },
  };
}

describe("Stage 4D Phase 5 Step 3 — Workspace & Faculty Scope", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("excludes CANCELLED/deleted students in workspace, enforces faculty batch & subject scope, and denies portal users", async () => {
    const { getExamMarksWorkspace } = await import(
      "@/lib/services/examination-marks"
    );

    // 1. Portal user denied 403
    await expect(
      getExamMarksWorkspace(
        makeAdminCtx({
          roles: ["STUDENT"],
          permissions: permsForRole("STUDENT"),
          isGlobalScope: false,
          studentId: STU_1,
        }),
        EXAM_A1
      )
    ).rejects.toThrow(/forbidden/i);

    // 2. Course-wide exam: Faculty assigned ONLY to BATCH_A1 and subject "GS1"
    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_A1,
      instituteId: INST_A,
      branchId: BRANCH_A1,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      batchId: null,
      code: "UPSC-CW-01",
      name: "Course Wide Test",
      examType: "MOCK_TEST",
      startDate: new Date("2027-04-10T00:00:00.000Z"),
      endDate: new Date("2027-04-12T00:00:00.000Z"),
      isActive: true,
      resultStatus: "DRAFT",
      branch: { id: BRANCH_A1, code: "DEL", name: "Delhi HQ" },
      academicYear: { id: YEAR_A1, code: "AY27", name: "2026-27" },
      course: { id: COURSE_A1, code: "UPSC", title: "UPSC GS" },
      batch: null,
      subjects: [
        {
          id: SUBJ_1,
          subjectCode: "GS1",
          subjectName: "General Studies Paper I",
          maxMarks: 100,
          passingMarks: 35,
          examDate: new Date("2027-04-10T00:00:00.000Z"),
          displayOrder: 1,
        },
        {
          id: SUBJ_2,
          subjectCode: "CSAT",
          subjectName: "CSAT Paper II",
          maxMarks: 100,
          passingMarks: 35,
          examDate: new Date("2027-04-11T00:00:00.000Z"),
          displayOrder: 2,
        },
      ],
    });
    mockPrisma.facultyBatchAssignment.findMany.mockResolvedValueOnce([
      {
        batchId: BATCH_A1,
        subject: "GS1",
        batch: {
          branchId: BRANCH_A1,
          academicYearId: YEAR_A1,
          courseId: COURSE_A1,
        },
      },
    ]);
    // Query already enforces status: "REGISTERED", student: { deletedAt: null }
    mockPrisma.examRegistration.findMany.mockResolvedValueOnce([
      makeRegWithStudent({
        id: REG_1,
        studentId: STU_1,
        name: "Batch 1 Student",
        adm: "ADM-1",
        batchId: BATCH_A1,
      }),
      makeRegWithStudent({
        id: REG_2,
        studentId: STU_2,
        name: "Batch 2 Student",
        adm: "ADM-2",
        batchId: BATCH_A2,
      }),
    ]);
    mockPrisma.examMark.findMany.mockResolvedValueOnce([
      {
        id: MARK_1,
        examSubjectId: SUBJ_1,
        registrationId: REG_1,
        studentId: STU_1,
        status: "EVALUATED",
        marksObtained: 0,
        remarks: null,
        isDraft: true,
        submittedAt: null,
        lastCorrectionReason: null,
        lastCorrectedAt: null,
        updatedAt: UPDATED_TS,
        enteredBy: { id: USER_FAC, fullName: "Faculty A" },
        submittedBy: null,
        lastCorrectedBy: null,
      },
    ]);

    const workspace = await getExamMarksWorkspace(makeFacultyCtx(), EXAM_A1);
    expect(workspace.status).toBe("OK");
    if (workspace.status === "OK") {
      // Only GS1 is exposed (CSAT filtered out), and only Batch 1 student appears in roster
      expect(workspace.subjects.map((s) => s.subjectCode)).toEqual(["GS1"]);
      expect(workspace.roster.map((r) => r.studentId)).toEqual([STU_1]);
      expect(workspace.roster[0]?.mark?.marksObtained).toBe(0);
      expect(workspace.facultyScope.hasUnassignedBatchOutstandingMarks).toBe(
        true
      );
      expect(workspace.canSubmitExamination).toBe(false);
    }

    // Verify Prisma registration query enforced status: "REGISTERED" and deletedAt: null
    const regFindCall = mockPrisma.examRegistration.findMany.mock.calls[0]?.[0];
    expect(regFindCall?.where).toMatchObject({
      status: "REGISTERED",
      student: { deletedAt: null },
    });

    // 3. Requesting unassigned subject CSAT explicitly -> FORBIDDEN
    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_A1,
      instituteId: INST_A,
      branchId: BRANCH_A1,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      batchId: BATCH_A1,
      code: "UPSC-01",
      name: "Test",
      examType: "MOCK_TEST",
      startDate: new Date("2027-04-10T00:00:00.000Z"),
      endDate: new Date("2027-04-12T00:00:00.000Z"),
      isActive: true,
      resultStatus: "DRAFT",
      branch: { id: BRANCH_A1, code: "DEL", name: "Delhi HQ" },
      academicYear: { id: YEAR_A1, code: "AY27", name: "2026-27" },
      course: { id: COURSE_A1, code: "UPSC", title: "UPSC GS" },
      batch: { id: BATCH_A1, code: "B1", name: "Batch 1" },
      subjects: [
        {
          id: SUBJ_2,
          subjectCode: "CSAT",
          subjectName: "CSAT Paper II",
          maxMarks: 100,
          passingMarks: 35,
          examDate: new Date("2027-04-11T00:00:00.000Z"),
          displayOrder: 1,
        },
      ],
    });
    mockPrisma.facultyBatchAssignment.findMany.mockResolvedValueOnce([
      {
        batchId: BATCH_A1,
        subject: "GS1",
        batch: {
          branchId: BRANCH_A1,
          academicYearId: YEAR_A1,
          courseId: COURSE_A1,
        },
      },
    ]);
    expect(
      await getExamMarksWorkspace(makeFacultyCtx(), EXAM_A1, SUBJ_2)
    ).toEqual({ status: "FORBIDDEN" });
  });
});

describe("Stage 4D Phase 5 Step 3 — Draft Save, Subject Submit & Exam Submit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("saves drafts atomically (zero vs null, 2 decimals, ABSENT/EXEMPT) with FOR UPDATE locks and rejects stale/over-max/cancelled/P2002", async () => {
    const { saveDraftExamMarks } = await import(
      "@/lib/services/examination-marks"
    );

    const querySqlTexts: string[] = [];
    const createManyMock = vi.fn().mockResolvedValue({ count: 2 });
    const updateMock = vi.fn().mockResolvedValue({});

    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          querySqlTexts.push(sql);
          if (sql.includes('FROM "examinations"')) return [makeLockedExamRow()];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [
            {
              id: MARK_1,
              registration_id: REG_1,
              student_id: STU_1,
              status: "EVALUATED" as ExamMarkStatusValue,
              marks_obtained: null,
              remarks: null,
              is_draft: true,
              updated_at: UPDATED_TS,
            },
          ];
        }),
        examRegistration: {
          findMany: vi.fn().mockResolvedValue([
            makeRegWithStudent({
              id: REG_1,
              studentId: STU_1,
              name: "Stu 1",
              adm: "A1",
              batchId: BATCH_A1,
            }),
            makeRegWithStudent({
              id: REG_2,
              studentId: STU_2,
              name: "Stu 2",
              adm: "A2",
              batchId: BATCH_A1,
            }),
            makeRegWithStudent({
              id: REG_3,
              studentId: STU_3,
              name: "Stu 3",
              adm: "A3",
              batchId: BATCH_A1,
            }),
          ]),
        },
        examMark: { createMany: createManyMock, update: updateMock },
      })
    );

    const saveRes = await saveDraftExamMarks(makeAdminCtx(), {
      examinationId: EXAM_A1,
      examSubjectId: SUBJ_1,
      entries: [
        {
          registrationId: REG_1,
          studentId: STU_1,
          status: "EVALUATED",
          marksObtained: 0,
          remarks: "Zero score recorded",
          expectedUpdatedAt: UPDATED_TS.toISOString(),
        },
        {
          registrationId: REG_2,
          studentId: STU_2,
          status: "EVALUATED",
          marksObtained: 78.75,
          expectedUpdatedAt: null,
        },
        {
          registrationId: REG_3,
          studentId: STU_3,
          status: "ABSENT",
          marksObtained: null,
          expectedUpdatedAt: null,
        },
      ],
    });

    expect(saveRes).toMatchObject({
      createdCount: 2,
      updatedCount: 1,
      savedCount: 3,
    });
    expect(querySqlTexts.every((s) => s.includes("FOR UPDATE"))).toBe(true);
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "EXAM_MARKS_DRAFT_SAVED" })
    );

    // Atomic bulk rollback: 2nd item stale updatedAt aborts BEFORE any create/update
    const atomicCreateSpy = vi.fn();
    const atomicUpdateSpy = vi.fn();
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"')) return [makeLockedExamRow()];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [
            {
              id: MARK_1,
              registration_id: REG_1,
              student_id: STU_1,
              status: "EVALUATED" as ExamMarkStatusValue,
              marks_obtained: 50,
              remarks: null,
              is_draft: true,
              updated_at: new Date("2027-03-10T10:05:00.000Z"),
            },
          ];
        }),
        examRegistration: {
          findMany: vi.fn().mockResolvedValue([
            makeRegWithStudent({
              id: REG_1,
              studentId: STU_1,
              name: "Stu 1",
              adm: "A1",
              batchId: BATCH_A1,
            }),
            makeRegWithStudent({
              id: REG_2,
              studentId: STU_2,
              name: "Stu 2",
              adm: "A2",
              batchId: BATCH_A1,
            }),
          ]),
        },
        examMark: { createMany: atomicCreateSpy, update: atomicUpdateSpy },
      })
    );

    await expect(
      saveDraftExamMarks(makeAdminCtx(), {
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        entries: [
          {
            registrationId: REG_2,
            studentId: STU_2,
            status: "EVALUATED",
            marksObtained: 80,
            expectedUpdatedAt: null,
          },
          {
            registrationId: REG_1,
            studentId: STU_1,
            status: "EVALUATED",
            marksObtained: 90,
            expectedUpdatedAt: UPDATED_TS.toISOString(), // stale!
          },
        ],
      })
    ).rejects.toThrow(/modified concurrently/i);
    expect(atomicCreateSpy).not.toHaveBeenCalled();
    expect(atomicUpdateSpy).not.toHaveBeenCalled();

    // Exceeding subject maxMarks rejected inside locked tx
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"')) return [makeLockedExamRow()];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow({ max_marks: 100 })];
          return [];
        }),
        examRegistration: {
          findMany: vi.fn().mockResolvedValue([
            makeRegWithStudent({
              id: REG_1,
              studentId: STU_1,
              name: "Stu 1",
              adm: "A1",
              batchId: BATCH_A1,
            }),
          ]),
        },
      })
    );
    await expect(
      saveDraftExamMarks(makeAdminCtx(), {
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        entries: [
          {
            registrationId: REG_1,
            studentId: STU_1,
            status: "EVALUATED",
            marksObtained: 101,
            expectedUpdatedAt: null,
          },
        ],
      })
    ).rejects.toThrow(/exceed subject maximum/i);

    // Cancelled registration rejected
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"')) return [makeLockedExamRow()];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [];
        }),
        examRegistration: {
          findMany: vi.fn().mockResolvedValue([
            makeRegWithStudent({
              id: REG_1,
              studentId: STU_1,
              name: "Stu 1",
              adm: "A1",
              batchId: BATCH_A1,
              status: "CANCELLED",
            }),
          ]),
        },
      })
    );
    await expect(
      saveDraftExamMarks(makeAdminCtx(), {
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        entries: [
          {
            registrationId: REG_1,
            studentId: STU_1,
            status: "EVALUATED",
            marksObtained: 50,
            expectedUpdatedAt: null,
          },
        ],
      })
    ).rejects.toThrow(/cancelled registrations/i);

    // P2002 mapped cleanly
    mockPrisma.$transaction.mockRejectedValueOnce({ code: "P2002" });
    await expect(
      saveDraftExamMarks(makeAdminCtx(), {
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        entries: [
          {
            registrationId: REG_1,
            studentId: STU_1,
            status: "EVALUATED",
            marksObtained: 50,
          },
        ],
      })
    ).rejects.toThrow(/duplicate mark conflict/i);
  });

  it("submits complete subject marks, rejects incomplete or duplicate submissions, and executes examination submission with transition history", async () => {
    const { submitSubjectExamMarks, submitExaminationMarks } = await import(
      "@/lib/services/examination-marks"
    );

    // 1. Incomplete subject rejected (EVALUATED + null marks)
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"')) return [makeLockedExamRow()];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [
            {
              id: MARK_1,
              registration_id: REG_1,
              student_id: STU_1,
              status: "EVALUATED" as ExamMarkStatusValue,
              marks_obtained: null,
              remarks: null,
              is_draft: true,
              updated_at: UPDATED_TS,
            },
          ];
        }),
        examRegistration: {
          findMany: vi
            .fn()
            .mockResolvedValue([{ id: REG_1, studentId: STU_1, status: "REGISTERED" }]),
        },
      })
    );
    await expect(
      submitSubjectExamMarks(makeAdminCtx(), {
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
      })
    ).rejects.toThrow(/missing or incomplete/i);

    // 2. Complete subject (0 marks + ABSENT) flips isDraft -> false and records audit
    const updateManyMock = vi.fn().mockResolvedValue({ count: 2 });
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"')) return [makeLockedExamRow()];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [
            {
              id: MARK_1,
              registration_id: REG_1,
              student_id: STU_1,
              status: "EVALUATED" as ExamMarkStatusValue,
              marks_obtained: 0,
              remarks: null,
              is_draft: true,
              updated_at: UPDATED_TS,
            },
            {
              id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc2",
              registration_id: REG_2,
              student_id: STU_2,
              status: "ABSENT" as ExamMarkStatusValue,
              marks_obtained: null,
              remarks: null,
              is_draft: true,
              updated_at: UPDATED_TS,
            },
          ];
        }),
        examRegistration: {
          findMany: vi.fn().mockResolvedValue([
            { id: REG_1, studentId: STU_1, status: "REGISTERED" },
            { id: REG_2, studentId: STU_2, status: "REGISTERED" },
          ]),
        },
        examMark: { updateMany: updateManyMock },
      })
    );

    const subjSubmitRes = await submitSubjectExamMarks(makeAdminCtx(), {
      examinationId: EXAM_A1,
      examSubjectId: SUBJ_1,
    });
    expect(subjSubmitRes.submittedCount).toBe(2);
    expect(updateManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          isDraft: false,
          submittedById: USER_ADMIN,
        }),
      })
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "EXAM_SUBJECT_MARKS_SUBMITTED" })
    );

    // 3. Duplicate subject submission rejected
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"')) return [makeLockedExamRow()];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [
            {
              id: MARK_1,
              registration_id: REG_1,
              student_id: STU_1,
              status: "EVALUATED" as ExamMarkStatusValue,
              marks_obtained: 80,
              remarks: null,
              is_draft: false,
              updated_at: UPDATED_TS,
            },
          ];
        }),
        examRegistration: {
          findMany: vi
            .fn()
            .mockResolvedValue([{ id: REG_1, studentId: STU_1, status: "REGISTERED" }]),
        },
      })
    );
    await expect(
      submitSubjectExamMarks(makeAdminCtx(), {
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
      })
    ).rejects.toThrow(/already been submitted/i);

    // 4. Faculty cannot submit examination when unassigned batch on course-wide exam has draft marks
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"'))
            return [makeLockedExamRow({ batch_id: null })];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [
            {
              id: MARK_1,
              exam_subject_id: SUBJ_1,
              registration_id: REG_1,
              student_id: STU_1,
              status: "EVALUATED" as ExamMarkStatusValue,
              marks_obtained: 80,
              remarks: null,
              is_draft: false,
              updated_at: UPDATED_TS,
            },
            {
              id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc2",
              exam_subject_id: SUBJ_1,
              registration_id: REG_2,
              student_id: STU_2,
              status: "EVALUATED" as ExamMarkStatusValue,
              marks_obtained: 70,
              remarks: null,
              is_draft: true, // BATCH_A2 still draft!
              updated_at: UPDATED_TS,
            },
          ];
        }),
        facultyBatchAssignment: {
          findMany: vi.fn().mockResolvedValue([
            {
              batchId: BATCH_A1,
              subject: "GS1",
              batch: {
                branchId: BRANCH_A1,
                academicYearId: YEAR_A1,
                courseId: COURSE_A1,
              },
            },
          ]),
        },
        examRegistration: {
          findMany: vi.fn().mockResolvedValue([
            makeRegWithStudent({
              id: REG_1,
              studentId: STU_1,
              name: "S1",
              adm: "A1",
              batchId: BATCH_A1,
            }),
            makeRegWithStudent({
              id: REG_2,
              studentId: STU_2,
              name: "S2",
              adm: "A2",
              batchId: BATCH_A2,
            }),
          ]),
        },
      })
    );

    await expect(
      submitExaminationMarks(makeFacultyCtx(), EXAM_A1)
    ).rejects.toThrow(/unassigned batches/i);

    // 5. Complete examination submission transitions to MARKS_SUBMITTED and inserts ExamStatusTransitionHistory
    const examUpdateMock = vi.fn().mockResolvedValue({
      id: EXAM_A1,
      code: "UPSC-2027-01",
      branchId: BRANCH_A1,
      resultStatus: "MARKS_SUBMITTED",
      submittedAt: new Date(),
    });
    const transitionCreateMock = vi.fn().mockResolvedValue({ id: "trans-1" });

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
              status: "EVALUATED" as ExamMarkStatusValue,
              marks_obtained: 85,
              remarks: null,
              is_draft: false,
              updated_at: UPDATED_TS,
            },
          ];
        }),
        examRegistration: {
          findMany: vi.fn().mockResolvedValue([
            makeRegWithStudent({
              id: REG_1,
              studentId: STU_1,
              name: "S1",
              adm: "A1",
              batchId: BATCH_A1,
            }),
          ]),
        },
        examination: { update: examUpdateMock },
        examStatusTransitionHistory: { create: transitionCreateMock },
      })
    );

    const examSubmitRes = await submitExaminationMarks(
      makeAdminCtx(),
      EXAM_A1,
      "Ready for Principal review"
    );
    expect(examSubmitRes.resultStatus).toBe("MARKS_SUBMITTED");
    expect(transitionCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          examinationId: EXAM_A1,
          previousStatus: "DRAFT",
          newStatus: "MARKS_SUBMITTED",
          actedById: USER_ADMIN,
        }),
      })
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "EXAM_MARKS_SUBMITTED" })
    );
  });
});

describe("Stage 4D Phase 5 Step 3 — Isolation, Server Actions & API Routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("enforces branch/institute isolation, same-origin checks, no-store headers, and server actions", async () => {
    const {
      saveDraftExamMarksAction,
      submitSubjectExamMarksAction,
      submitExaminationMarksAction,
    } = await import("@/app/erp/exams/actions");
    const { GET: getMarks, PUT: putMarks } = await import(
      "@/app/api/erp/exams/[id]/marks/route"
    );
    const { POST: postSubmit } = await import(
      "@/app/api/erp/exams/[id]/marks/submit/route"
    );

    // 1. PRINCIPAL lacks EXAMINATIONS_MARKS_ENTRY -> denied cleanly in action
    mockRequireApiPermission.mockRejectedValueOnce(
      new (await import("@/lib/auth/session")).AuthorizationError(
        "Forbidden: missing required permission 'examinations:marks_entry'.",
        403
      )
    );
    const principalDenied = await saveDraftExamMarksAction({
      examinationId: EXAM_A1,
      examSubjectId: SUBJ_1,
      entries: [
        {
          registrationId: REG_1,
          studentId: STU_1,
          status: "EVALUATED",
          marksObtained: 50,
        },
      ],
    });
    expect(principalDenied.ok).toBe(false);
    expect(principalDenied.message).toMatch(/forbidden/i);

    // 2. Branch Manager isolated to BRANCH_A1 denied BRANCH_A2 exam
    const bmCtx = makeAdminCtx({
      roles: ["BRANCH_MANAGER"],
      permissions: permsForRole("BRANCH_MANAGER"),
      isGlobalScope: false,
      allowedBranchIds: [BRANCH_A1],
    });
    mockRequireApiPermission.mockResolvedValue(bmCtx);
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi
          .fn()
          .mockResolvedValue([makeLockedExamRow({ branch_id: BRANCH_A2 })]),
      })
    );
    const foreignBranchAction = await submitExaminationMarksAction(EXAM_A1);
    expect(foreignBranchAction.ok).toBe(false);
    expect(foreignBranchAction.message).toMatch(/forbidden/i);

    // 3. Cross-origin PUT and POST rejected 403 with no-store
    const crossPut = await putMarks(
      new Request(`https://erp.academy.edu/api/erp/exams/${EXAM_A1}/marks`, {
        method: "PUT",
        headers: { origin: "https://evil.test" },
      }),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(crossPut.status).toBe(403);
    expect(crossPut.headers.get("cache-control")).toContain("no-store");

    const missingOriginSubmit = await postSubmit(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/marks/submit`,
        { method: "POST" }
      ),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(missingOriginSubmit.status).toBe(403);
    expect(missingOriginSubmit.headers.get("cache-control")).toContain("no-store");

    // 4. Invalid UUID query on GET returns 400 with no-store
    const badGet = await getMarks(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/marks?examSubjectId=bad`
      ),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(badGet.status).toBe(400);
    expect(badGet.headers.get("cache-control")).toContain("no-store");

    // 5. Foreign institute hidden as 404 on GET
    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_A1,
      instituteId: INST_B,
      branchId: BRANCH_A1,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      batchId: BATCH_A1,
      code: "FOREIGN",
      name: "Foreign Exam",
      examType: "MOCK_TEST",
      startDate: new Date("2027-04-10T00:00:00.000Z"),
      endDate: new Date("2027-04-12T00:00:00.000Z"),
      isActive: true,
      resultStatus: "DRAFT",
      branch: { id: BRANCH_A1, code: "B1", name: "B1" },
      academicYear: { id: YEAR_A1, code: "AY27", name: "AY27" },
      course: { id: COURSE_A1, code: "C1", title: "C1" },
      batch: { id: BATCH_A1, code: "B1", name: "B1" },
      subjects: [],
    });
    const foreignGet = await getMarks(
      new Request(`https://erp.academy.edu/api/erp/exams/${EXAM_A1}/marks`),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(foreignGet.status).toBe(404);
    expect(foreignGet.headers.get("cache-control")).toContain("no-store");

    // 6. Same-origin PUT draft & POST submit succeed with 200 and no-store
    mockRequireApiPermission.mockResolvedValue(makeAdminCtx());
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"')) return [makeLockedExamRow()];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [];
        }),
        examRegistration: {
          findMany: vi.fn().mockResolvedValue([
            makeRegWithStudent({
              id: REG_1,
              studentId: STU_1,
              name: "S1",
              adm: "A1",
              batchId: BATCH_A1,
            }),
          ]),
        },
        examMark: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
      })
    );
    const okPut = await putMarks(
      new Request(`https://erp.academy.edu/api/erp/exams/${EXAM_A1}/marks`, {
        method: "PUT",
        headers: {
          origin: "https://erp.academy.edu",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          examSubjectId: SUBJ_1,
          entries: [
            {
              registrationId: REG_1,
              studentId: STU_1,
              status: "EVALUATED",
              marksObtained: 88,
            },
          ],
        }),
      }),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(okPut.status).toBe(200);
    expect(okPut.headers.get("cache-control")).toContain("no-store");

    // Submit subject action
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          const sql = strings.join("?");
          if (sql.includes('FROM "examinations"')) return [makeLockedExamRow()];
          if (sql.includes('FROM "exam_subjects"')) return [makeLockedSubjectRow()];
          return [
            {
              id: MARK_1,
              registration_id: REG_1,
              student_id: STU_1,
              status: "EVALUATED" as ExamMarkStatusValue,
              marks_obtained: 88,
              remarks: null,
              is_draft: true,
              updated_at: UPDATED_TS,
            },
          ];
        }),
        examRegistration: {
          findMany: vi
            .fn()
            .mockResolvedValue([{ id: REG_1, studentId: STU_1, status: "REGISTERED" }]),
        },
        examMark: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      })
    );
    const okSubjectAction = await submitSubjectExamMarksAction({
      examinationId: EXAM_A1,
      examSubjectId: SUBJ_1,
    });
    expect(okSubjectAction.ok).toBe(true);

    // Discriminated POST submit invalid scope rejected cleanly
    const badSubmitScope = await postSubmit(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/marks/submit`,
        {
          method: "POST",
          headers: {
            origin: "https://erp.academy.edu",
            "content-type": "application/json",
          },
          body: JSON.stringify({ scope: "INVALID" }),
        }
      ),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(badSubmitScope.status).toBe(400);
    expect(badSubmitScope.headers.get("cache-control")).toContain("no-store");
  });
});
