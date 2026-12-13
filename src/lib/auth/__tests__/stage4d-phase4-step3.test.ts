import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "../permissions";
import type { AuthContext } from "../scope";
import type { ExamResultStatusValue } from "../../validations/stage4d";
import { getTodayIsoInKolkata } from "../../validations/stage4c";

const INST_A = "11111111-1111-4111-8111-111111111111";
const INST_B = "22222222-2222-4222-8222-222222222222";
const BRANCH_A1 = "33333333-3333-4333-8333-333333333331";
const BRANCH_A2 = "33333333-3333-4333-8333-333333333332";
const YEAR_A1 = "44444444-4444-4444-8444-444444444441";
const COURSE_A1 = "55555555-5555-4555-8555-555555555551";
const BATCH_A1 = "66666666-6666-4666-8666-666666666661";
const BATCH_A2 = "66666666-6666-4666-8666-666666666662";
const EXAM_A1 = "77777777-7777-4777-8777-777777777771";
const REG_1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const REG_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const USER_ADMIN = "88888888-8888-4888-8888-888888888881";
const STU_1 = "99999999-9999-4999-8999-999999999991";
const STU_2 = "99999999-9999-4999-8999-999999999992";
const STU_3 = "99999999-9999-4999-8999-999999999993";

const { mockRequireApiPermission, mockRecordAuditLog, mockPrisma } = vi.hoisted(() => ({
  mockRequireApiPermission: vi.fn(),
  mockRecordAuditLog: vi.fn(),
  mockPrisma: {
    examination: { findUnique: vi.fn() },
    student: { findUnique: vi.fn(), findMany: vi.fn() },
    examRegistration: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      createMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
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

function makeCtx(overrides: Partial<AuthContext> = {}): AuthContext {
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
    permissions: [
      PERMISSIONS.EXAMINATIONS_VIEW,
      PERMISSIONS.EXAMINATIONS_MANAGE,
      PERMISSIONS.EXAMINATIONS_REGISTER_STUDENTS,
    ],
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
    registration_deadline: null as Date | null,
    is_active: true,
    result_status: "DRAFT" as ExamResultStatusValue,
    ...overrides,
  };
}

function makeEnrollmentRow(overrides: Record<string, unknown> = {}) {
  return {
    branchId: BRANCH_A1,
    academicYearId: YEAR_A1,
    courseId: COURSE_A1,
    batchId: BATCH_A1 as string | null,
    effectiveFrom: new Date("2027-01-01T00:00:00.000Z"),
    effectiveTo: null as Date | null,
    isCurrent: true,
    status: "ACTIVE",
    ...overrides,
  };
}

function makeStudentRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: STU_1,
    instituteId: INST_A,
    deletedAt: null as Date | null,
    academicStatus: "ACTIVE",
    enrollmentHistory: [makeEnrollmentRow()],
    ...overrides,
  };
}

function makeRegistrationDbRow(overrides: Record<string, unknown> = {}) {
  return {
    id: REG_1,
    examinationId: EXAM_A1,
    branchId: BRANCH_A1,
    studentId: STU_1,
    status: "REGISTERED" as const,
    registeredAt: new Date("2027-03-01T10:00:00.000Z"),
    cancelledReason: null as string | null,
    cancelledAt: null as Date | null,
    registeredBy: { id: USER_ADMIN, fullName: "Admin A" },
    cancelledBy: null as { id: string; fullName: string } | null,
    _count: { marks: 0, examResults: 0 },
    student: {
      id: STU_1,
      admissionNumber: "ADM-001",
      rollNumber: "R-01",
      academicStatus: "ACTIVE",
      user: { fullName: "Aarav Sharma" },
      batch: { id: BATCH_A1, code: "UPSC-B1", name: "Morning Batch" },
    },
    ...overrides,
  };
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function makeUuidList(count: number): string[] {
  return Array.from({ length: count }, (_, idx) => {
    const suffix = String(idx + 1).padStart(12, "0");
    return `12345678-1234-4123-8123-${suffix}`;
  });
}

describe("Stage 4D Phase 4 Step 3 — Student Registration Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("registers an eligible student inside FOR UPDATE locked tx and rejects active duplicates + P2002 conflicts", async () => {
    const { registerExamStudent } = await import(
      "@/lib/services/examination-registration"
    );

    const callOrder: string[] = [];
    const queryRawCalls: string[] = [];
    const createMock = vi.fn().mockImplementation(async () => {
      callOrder.push("CREATE_REG");
      return makeRegistrationDbRow();
    });

    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          callOrder.push("FOR_UPDATE_LOCK");
          queryRawCalls.push(strings.join("?"));
          return [makeLockedExamRow()];
        }),
        student: { findUnique: vi.fn().mockResolvedValue(makeStudentRecord()) },
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: createMock,
        },
      })
    );

    const created = await registerExamStudent(makeCtx(), {
      examinationId: EXAM_A1,
      studentId: STU_1,
    });

    expect(created.mode).toBe("CREATE");
    expect(created.registration.id).toBe(REG_1);
    expect(created.registration.status).toBe("REGISTERED");
    expect(queryRawCalls[0]).toContain("FOR UPDATE");
    expect(callOrder[0]).toBe("FOR_UPDATE_LOCK");
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          examinationId: EXAM_A1,
          instituteId: INST_A,
          branchId: BRANCH_A1,
          studentId: STU_1,
          registeredById: USER_ADMIN,
        }),
      })
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EXAM_STUDENT_REGISTERED",
        entityType: "ExamRegistration",
        entityId: REG_1,
      })
    );

    // Reject duplicate active registration
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: { findUnique: vi.fn().mockResolvedValue(makeStudentRecord()) },
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            status: "REGISTERED",
            cancelledReason: null,
          }),
        },
      })
    );
    await expect(
      registerExamStudent(makeCtx(), { examinationId: EXAM_A1, studentId: STU_1 })
    ).rejects.toThrow(/already registered/i);

    // Map Prisma P2002 unique violation cleanly to DomainError
    mockPrisma.$transaction.mockRejectedValueOnce({ code: "P2002" });
    await expect(
      registerExamStudent(makeCtx(), { examinationId: EXAM_A1, studentId: STU_1 })
    ).rejects.toThrow(/already registered/i);
  });

  it("reactivates a CANCELLED registration via both registerExamStudent and reactivateExamRegistration and clears cancellation metadata", async () => {
    const { registerExamStudent, reactivateExamRegistration } = await import(
      "@/lib/services/examination-registration"
    );

    const updateMock1 = vi.fn().mockResolvedValue(makeRegistrationDbRow());
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: { findUnique: vi.fn().mockResolvedValue(makeStudentRecord()) },
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            status: "CANCELLED",
            cancelledReason: "Schedule conflict resolved",
          }),
          update: updateMock1,
        },
      })
    );

    const res1 = await registerExamStudent(makeCtx(), {
      examinationId: EXAM_A1,
      studentId: STU_1,
    });
    expect(res1.mode).toBe("REACTIVATE");
    expect(updateMock1).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: REG_1 },
        data: expect.objectContaining({
          status: "REGISTERED",
          registeredById: USER_ADMIN,
          cancelledReason: null,
          cancelledById: null,
          cancelledAt: null,
        }),
      })
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EXAM_REGISTRATION_REACTIVATED",
        entityId: REG_1,
      })
    );

    // Explicit reactivateExamRegistration clears cancellation metadata too
    const updateMock2 = vi.fn().mockResolvedValue(makeRegistrationDbRow());
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            examinationId: EXAM_A1,
            instituteId: INST_A,
            studentId: STU_1,
            status: "CANCELLED",
            cancelledReason: "Medical leave",
          }),
          update: updateMock2,
        },
        student: { findUnique: vi.fn().mockResolvedValue(makeStudentRecord()) },
      })
    );

    const res2 = await reactivateExamRegistration(makeCtx(), {
      examinationId: EXAM_A1,
      registrationId: REG_1,
    });
    expect(res2.status).toBe("REGISTERED");
    expect(updateMock2).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          cancelledReason: null,
          cancelledById: null,
          cancelledAt: null,
        }),
      })
    );
  });

  it("enforces bulk limit of 500, rejects 501, rolls back atomically on one ineligible student, and handles mixed create/reactivate/alreadyRegistered", async () => {
    const { bulkRegisterExamStudents } = await import(
      "@/lib/services/examination-registration"
    );

    // 501 studentIds rejected upfront before transaction
    await expect(
      bulkRegisterExamStudents(makeCtx(), {
        examinationId: EXAM_A1,
        studentIds: makeUuidList(501),
      })
    ).rejects.toThrow(/cannot exceed 500/i);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();

    // Exact 500 limit accepted
    const uuids500 = makeUuidList(500);
    const createMany500 = vi.fn().mockResolvedValue({ count: 500 });
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: {
          findMany: vi.fn().mockResolvedValue(
            uuids500.map((id) => makeStudentRecord({ id }))
          ),
        },
        examRegistration: {
          findMany: vi.fn().mockResolvedValue([]),
          createMany: createMany500,
        },
      })
    );
    const res500 = await bulkRegisterExamStudents(makeCtx(), {
      examinationId: EXAM_A1,
      studentIds: uuids500,
    });
    expect(res500.registeredCount).toBe(500);
    expect(res500.ineligibleCount).toBe(0);
    expect(createMany500).toHaveBeenCalledTimes(1);

    // Atomic bulk rollback when 1 student is ineligible (never commits the other 2)
    const createManySpy = vi.fn();
    const updateManySpy = vi.fn();
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: {
          findMany: vi.fn().mockResolvedValue([
            makeStudentRecord({ id: STU_1 }),
            makeStudentRecord({ id: STU_2 }),
            makeStudentRecord({ id: STU_3, academicStatus: "SUSPENDED" }),
          ]),
        },
        examRegistration: {
          findMany: vi.fn().mockResolvedValue([]),
          createMany: createManySpy,
          updateMany: updateManySpy,
        },
      })
    );

    await expect(
      bulkRegisterExamStudents(makeCtx(), {
        examinationId: EXAM_A1,
        studentIds: [STU_1, STU_2, STU_3],
      })
    ).rejects.toThrow(/bulk registration aborted/i);
    expect(createManySpy).not.toHaveBeenCalled();
    expect(updateManySpy).not.toHaveBeenCalled();

    // Mixed batch: 1 new + 1 cancelled (reactivate) + 1 already registered -> 0 ineligible
    const createManyMixed = vi.fn().mockResolvedValue({ count: 1 });
    const updateManyMixed = vi.fn().mockResolvedValue({ count: 1 });
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: {
          findMany: vi.fn().mockResolvedValue([
            makeStudentRecord({ id: STU_1 }),
            makeStudentRecord({ id: STU_2 }),
            makeStudentRecord({ id: STU_3 }),
          ]),
        },
        examRegistration: {
          findMany: vi.fn().mockResolvedValue([
            { id: REG_2, studentId: STU_2, status: "CANCELLED" },
            { id: REG_1, studentId: STU_3, status: "REGISTERED" },
          ]),
          createMany: createManyMixed,
          updateMany: updateManyMixed,
        },
      })
    );

    const mixedSummary = await bulkRegisterExamStudents(makeCtx(), {
      examinationId: EXAM_A1,
      studentIds: [STU_1, STU_2, STU_3],
    });
    expect(mixedSummary).toEqual({
      examinationId: EXAM_A1,
      examinationCode: "UPSC-2027-01",
      requestedCount: 3,
      eligibleCount: 2,
      registeredCount: 1,
      reactivatedCount: 1,
      alreadyRegisteredCount: 1,
      ineligibleCount: 0,
    });
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EXAM_STUDENTS_BULK_REGISTERED",
        entityId: EXAM_A1,
      })
    );
  });

  it("blocks individual and bulk reactivation when linked marks or results exist and rolls back on bulk updateMany count mismatch", async () => {
    const {
      registerExamStudent,
      reactivateExamRegistration,
      bulkRegisterExamStudents,
    } = await import("@/lib/services/examination-registration");

    // 1. Individual reactivation via registerExamStudent blocked when ExamMark exists
    const singleUpdateBlockedSpy1 = vi.fn();
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: { findUnique: vi.fn().mockResolvedValue(makeStudentRecord()) },
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            status: "CANCELLED",
            cancelledReason: "Cancelled after partial evaluation",
            _count: { marks: 1, examResults: 0 },
          }),
          update: singleUpdateBlockedSpy1,
        },
      })
    );
    await expect(
      registerExamStudent(makeCtx(), {
        examinationId: EXAM_A1,
        studentId: STU_1,
      })
    ).rejects.toThrow(/recorded marks or calculated results/i);
    expect(singleUpdateBlockedSpy1).not.toHaveBeenCalled();

    // 2. Individual reactivation via registerExamStudent blocked when ExamStudentResult exists
    const singleUpdateBlockedSpy2 = vi.fn();
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: { findUnique: vi.fn().mockResolvedValue(makeStudentRecord()) },
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            status: "CANCELLED",
            cancelledReason: "Cancelled after result",
            _count: { marks: 0, examResults: 1 },
          }),
          update: singleUpdateBlockedSpy2,
        },
      })
    );
    await expect(
      registerExamStudent(makeCtx(), {
        examinationId: EXAM_A1,
        studentId: STU_1,
      })
    ).rejects.toThrow(/recorded marks or calculated results/i);
    expect(singleUpdateBlockedSpy2).not.toHaveBeenCalled();

    // 3. Explicit reactivateExamRegistration blocked when linked marks or results exist
    const explicitUpdateBlockedSpy = vi.fn();
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            examinationId: EXAM_A1,
            instituteId: INST_A,
            studentId: STU_1,
            status: "CANCELLED",
            cancelledReason: "Has marks",
            _count: { marks: 2, examResults: 1 },
          }),
          update: explicitUpdateBlockedSpy,
        },
        student: { findUnique: vi.fn().mockResolvedValue(makeStudentRecord()) },
      })
    );
    await expect(
      reactivateExamRegistration(makeCtx(), {
        examinationId: EXAM_A1,
        registrationId: REG_1,
      })
    ).rejects.toThrow(/recorded marks or calculated results/i);
    expect(explicitUpdateBlockedSpy).not.toHaveBeenCalled();

    // 4. Bulk registration aborts atomically when a cancelled registration has linked marks/results
    const bulkCreateBlockedSpy = vi.fn();
    const bulkUpdateBlockedSpy = vi.fn();
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: {
          findMany: vi.fn().mockResolvedValue([
            makeStudentRecord({ id: STU_1 }),
            makeStudentRecord({ id: STU_2 }),
          ]),
        },
        examRegistration: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: REG_2,
              studentId: STU_2,
              status: "CANCELLED",
              _count: { marks: 1, examResults: 0 },
            },
          ]),
          createMany: bulkCreateBlockedSpy,
          updateMany: bulkUpdateBlockedSpy,
        },
      })
    );
    await expect(
      bulkRegisterExamStudents(makeCtx(), {
        examinationId: EXAM_A1,
        studentIds: [STU_1, STU_2],
      })
    ).rejects.toThrow(/recorded marks or calculated results/i);
    expect(bulkCreateBlockedSpy).not.toHaveBeenCalled();
    expect(bulkUpdateBlockedSpy).not.toHaveBeenCalled();

    // 5. Bulk registration throws DomainError and rolls back when updateMany count mismatches
    mockRecordAuditLog.mockClear();
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: {
          findMany: vi.fn().mockResolvedValue([
            makeStudentRecord({ id: STU_1 }),
            makeStudentRecord({ id: STU_2 }),
          ]),
        },
        examRegistration: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: REG_1,
              studentId: STU_1,
              status: "CANCELLED",
              _count: { marks: 0, examResults: 0 },
            },
            {
              id: REG_2,
              studentId: STU_2,
              status: "CANCELLED",
              _count: { marks: 0, examResults: 0 },
            },
          ]),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }), // expected 2
        },
      })
    );
    await expect(
      bulkRegisterExamStudents(makeCtx(), {
        examinationId: EXAM_A1,
        studentIds: [STU_1, STU_2],
      })
    ).rejects.toThrow(/could not be reactivated/i);
    expect(mockRecordAuditLog).not.toHaveBeenCalled();
  });

  it("enforces batch-specific, course-wide, historical transfer/withdrawal, deleted/inactive, and Kolkata deadline rules", async () => {
    const { registerExamStudent } = await import(
      "@/lib/services/examination-registration"
    );

    // 1. Batch-specific exam rejects student in BATCH_A2
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi
          .fn()
          .mockResolvedValue([makeLockedExamRow({ batch_id: BATCH_A1 })]),
        student: {
          findUnique: vi.fn().mockResolvedValue(
            makeStudentRecord({
              enrollmentHistory: [makeEnrollmentRow({ batchId: BATCH_A2 })],
            })
          ),
        },
        examRegistration: { findUnique: vi.fn().mockResolvedValue(null) },
      })
    );
    await expect(
      registerExamStudent(makeCtx(), { examinationId: EXAM_A1, studentId: STU_1 })
    ).rejects.toThrow(/batch/i);

    // 2. Course-wide exam (batch_id: null) accepts student in BATCH_A2 of same course
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi
          .fn()
          .mockResolvedValue([makeLockedExamRow({ batch_id: null })]),
        student: {
          findUnique: vi.fn().mockResolvedValue(
            makeStudentRecord({
              enrollmentHistory: [makeEnrollmentRow({ batchId: BATCH_A2 })],
            })
          ),
        },
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue(makeRegistrationDbRow()),
        },
      })
    );
    const courseWideRes = await registerExamStudent(makeCtx(), {
      examinationId: EXAM_A1,
      studentId: STU_1,
    });
    expect(courseWideRes.mode).toBe("CREATE");

    // 3. Historical TRANSFERRED row overlapping exam window (2027-04-11 > 2027-04-10) is eligible
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: {
          findUnique: vi.fn().mockResolvedValue(
            makeStudentRecord({
              enrollmentHistory: [
                makeEnrollmentRow({
                  status: "TRANSFERRED",
                  isCurrent: false,
                  effectiveTo: new Date("2027-04-11T00:00:00.000Z"),
                }),
              ],
            })
          ),
        },
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue(makeRegistrationDbRow()),
        },
      })
    );
    const transferRes = await registerExamStudent(makeCtx(), {
      examinationId: EXAM_A1,
      studentId: STU_1,
    });
    expect(transferRes.mode).toBe("CREATE");

    // 4. Historical WITHDRAWN ending on exam start date (exclusive effectiveTo) is ineligible
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: {
          findUnique: vi.fn().mockResolvedValue(
            makeStudentRecord({
              enrollmentHistory: [
                makeEnrollmentRow({
                  status: "WITHDRAWN",
                  isCurrent: false,
                  effectiveTo: new Date("2027-04-10T00:00:00.000Z"),
                }),
              ],
            })
          ),
        },
        examRegistration: { findUnique: vi.fn().mockResolvedValue(null) },
      })
    );
    await expect(
      registerExamStudent(makeCtx(), { examinationId: EXAM_A1, studentId: STU_1 })
    ).rejects.toThrow(/eligible active enrollment/i);

    // 5. Deleted or SUSPENDED student rejected
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: {
          findUnique: vi
            .fn()
            .mockResolvedValue(makeStudentRecord({ deletedAt: new Date() })),
        },
        examRegistration: { findUnique: vi.fn().mockResolvedValue(null) },
      })
    );
    await expect(
      registerExamStudent(makeCtx(), { examinationId: EXAM_A1, studentId: STU_1 })
    ).rejects.toThrow(/deleted student/i);

    // 6. Registration deadline passed in Kolkata date rejects; exact today deadline allows
    const todayKolkata = getTodayIsoInKolkata();
    const yesterdayKolkata = shiftIsoDate(todayKolkata, -1);

    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([
          makeLockedExamRow({
            registration_deadline: new Date(`${yesterdayKolkata}T00:00:00.000Z`),
          }),
        ]),
        student: { findUnique: vi.fn().mockResolvedValue(makeStudentRecord()) },
        examRegistration: { findUnique: vi.fn().mockResolvedValue(null) },
      })
    );
    await expect(
      registerExamStudent(makeCtx(), { examinationId: EXAM_A1, studentId: STU_1 })
    ).rejects.toThrow(/deadline/i);

    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([
          makeLockedExamRow({
            registration_deadline: new Date(`${todayKolkata}T00:00:00.000Z`),
          }),
        ]),
        student: { findUnique: vi.fn().mockResolvedValue(makeStudentRecord()) },
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue(makeRegistrationDbRow()),
        },
      })
    );
    const todayRes = await registerExamStudent(makeCtx(), {
      examinationId: EXAM_A1,
      studentId: STU_1,
    });
    expect(todayRes.mode).toBe("CREATE");
  });

  it("enforces cancellation reason, DRAFT workflow lock, marks/results guard, and cancellation metadata", async () => {
    const { cancelExamRegistration } = await import(
      "@/lib/services/examination-registration"
    );

    // Reason shorter than 3 characters rejected
    await expect(
      cancelExamRegistration(makeCtx(), {
        examinationId: EXAM_A1,
        registrationId: REG_1,
        reason: "no",
      })
    ).rejects.toThrow(/at least 3 characters/i);

    // Blocked when ExamMark exists
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            examinationId: EXAM_A1,
            instituteId: INST_A,
            studentId: STU_1,
            status: "REGISTERED",
            _count: { marks: 1, examResults: 0 },
          }),
        },
      })
    );
    await expect(
      cancelExamRegistration(makeCtx(), {
        examinationId: EXAM_A1,
        registrationId: REG_1,
        reason: "Duplicate entry",
      })
    ).rejects.toThrow(/recorded marks or calculated results/i);

    // Blocked when ExamStudentResult exists
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            examinationId: EXAM_A1,
            instituteId: INST_A,
            studentId: STU_1,
            status: "REGISTERED",
            _count: { marks: 0, examResults: 1 },
          }),
        },
      })
    );
    await expect(
      cancelExamRegistration(makeCtx(), {
        examinationId: EXAM_A1,
        registrationId: REG_1,
        reason: "Student transferred",
      })
    ).rejects.toThrow(/recorded marks or calculated results/i);

    // Blocked in non-DRAFT status
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi
          .fn()
          .mockResolvedValue([
            makeLockedExamRow({ result_status: "MARKS_SUBMITTED" }),
          ]),
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            examinationId: EXAM_A1,
            instituteId: INST_A,
            studentId: STU_1,
            status: "REGISTERED",
            _count: { marks: 0, examResults: 0 },
          }),
        },
      })
    );
    await expect(
      cancelExamRegistration(makeCtx(), {
        examinationId: EXAM_A1,
        registrationId: REG_1,
        reason: "Student withdrew",
      })
    ).rejects.toThrow(/DRAFT/i);

    // Succeeds and sets cancelledReason, cancelledById, cancelledAt + audit log
    const updateCancelMock = vi.fn().mockResolvedValue(
      makeRegistrationDbRow({
        status: "CANCELLED",
        cancelledReason: "Student transferred out",
        cancelledAt: new Date("2027-03-05T12:00:00.000Z"),
        cancelledBy: { id: USER_ADMIN, fullName: "Admin A" },
      })
    );
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            examinationId: EXAM_A1,
            instituteId: INST_A,
            studentId: STU_1,
            status: "REGISTERED",
            _count: { marks: 0, examResults: 0 },
          }),
          update: updateCancelMock,
        },
      })
    );

    const cancelled = await cancelExamRegistration(makeCtx(), {
      examinationId: EXAM_A1,
      registrationId: REG_1,
      reason: "Student transferred out",
    });
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.cancelledReason).toBe("Student transferred out");
    expect(updateCancelMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "CANCELLED",
          cancelledReason: "Student transferred out",
          cancelledById: USER_ADMIN,
        }),
      })
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EXAM_REGISTRATION_CANCELLED",
        entityId: REG_1,
      })
    );
  });

  it("enforces EXAMINATIONS_REGISTER_STUDENTS vs EXAMINATIONS_MANAGE, branch/institute isolation, concurrency lock, and portal isolation", async () => {
    const {
      getEligibleExamStudents,
      getExamRegistrations,
      registerExamStudent,
      bulkRegisterExamStudents,
      cancelExamRegistration,
      reactivateExamRegistration,
    } = await import("@/lib/services/examination-registration");

    // 1. PRINCIPAL has EXAMINATIONS_MANAGE + EXAMINATIONS_VIEW, NOT EXAMINATIONS_REGISTER_STUDENTS -> 403 everywhere
    const principalWithoutRegPerm = makeCtx({
      roles: ["PRINCIPAL"],
      permissions: [
        PERMISSIONS.EXAMINATIONS_VIEW,
        PERMISSIONS.EXAMINATIONS_MANAGE,
      ],
    });

    await expect(
      getEligibleExamStudents(principalWithoutRegPerm, EXAM_A1)
    ).rejects.toThrow(/forbidden/i);
    await expect(
      registerExamStudent(principalWithoutRegPerm, {
        examinationId: EXAM_A1,
        studentId: STU_1,
      })
    ).rejects.toThrow(/forbidden/i);
    await expect(
      bulkRegisterExamStudents(principalWithoutRegPerm, {
        examinationId: EXAM_A1,
        studentIds: [STU_1],
      })
    ).rejects.toThrow(/forbidden/i);
    await expect(
      cancelExamRegistration(principalWithoutRegPerm, {
        examinationId: EXAM_A1,
        registrationId: REG_1,
        reason: "Unauthorized check",
      })
    ).rejects.toThrow(/forbidden/i);
    await expect(
      reactivateExamRegistration(principalWithoutRegPerm, {
        examinationId: EXAM_A1,
        registrationId: REG_1,
      })
    ).rejects.toThrow(/forbidden/i);

    // 2. Branch manager cannot register or query eligible students for another branch
    const branchMgrCtx = makeCtx({
      roles: ["BRANCH_MANAGER"],
      isGlobalScope: false,
      allowedBranchIds: [BRANCH_A1],
    });
    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_A1,
      instituteId: INST_A,
      branchId: BRANCH_A2,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      batchId: null,
      code: "B2",
      name: "B2 Exam",
      examType: "MOCK_TEST",
      startDate: new Date("2027-04-10T00:00:00.000Z"),
      endDate: new Date("2027-04-12T00:00:00.000Z"),
      registrationDeadline: null,
      isActive: true,
      resultStatus: "DRAFT",
    });
    expect(await getEligibleExamStudents(branchMgrCtx, EXAM_A1)).toEqual({
      status: "FORBIDDEN",
    });

    // Cross-institute student rejected
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: {
          findUnique: vi
            .fn()
            .mockResolvedValue(makeStudentRecord({ instituteId: INST_B })),
        },
        examRegistration: { findUnique: vi.fn().mockResolvedValue(null) },
      })
    );
    await expect(
      registerExamStudent(makeCtx(), { examinationId: EXAM_A1, studentId: STU_1 })
    ).rejects.toThrow(/not found in your institute/i);

    // 3. Portal STUDENT gets ONLY own active registration with redacted staff metadata
    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_A1,
      instituteId: INST_A,
      branchId: BRANCH_A1,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      batchId: BATCH_A1,
      code: "UPSC-2027-01",
      name: "UPSC Prelims Mock 01",
      examType: "MOCK_TEST",
      startDate: new Date("2027-04-10T00:00:00.000Z"),
      endDate: new Date("2027-04-12T00:00:00.000Z"),
      registrationDeadline: null,
      isActive: true,
      resultStatus: "PUBLISHED",
    });
    mockPrisma.examRegistration.findFirst.mockResolvedValueOnce({ id: REG_1 });
    mockPrisma.examRegistration.findMany.mockResolvedValueOnce([
      makeRegistrationDbRow({
        cancelledReason: null,
        registeredBy: { id: USER_ADMIN, fullName: "Admin A" },
      }),
    ]);
    mockPrisma.examRegistration.count
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1);

    const portalRegs = await getExamRegistrations(
      makeCtx({
        roles: ["STUDENT"],
        permissions: [PERMISSIONS.EXAMINATIONS_VIEW],
        isGlobalScope: false,
        studentId: STU_1,
      }),
      EXAM_A1
    );
    expect(portalRegs.status).toBe("OK");
    if (portalRegs.status === "OK") {
      expect(portalRegs.isPortalOnlyView).toBe(true);
      expect(portalRegs.items).toHaveLength(1);
      expect(portalRegs.items[0]?.registeredBy).toBeNull();
      expect(portalRegs.summary.cancelledCount).toBe(0);
    }

    // Portal actor with tampered registration permission is still blocked 403
    await expect(
      registerExamStudent(
        makeCtx({
          roles: ["PARENT"],
          permissions: [
            PERMISSIONS.EXAMINATIONS_VIEW,
            PERMISSIONS.EXAMINATIONS_REGISTER_STUDENTS,
          ],
          isGlobalScope: false,
          wardStudentIds: [STU_1],
        }),
        { examinationId: EXAM_A1, studentId: STU_1 }
      )
    ).rejects.toThrow(/forbidden/i);

    // 4. Concurrent duplicate registration serialized by FOR UPDATE lock
    let existingConcurrentReg: {
      id: string;
      status: "REGISTERED";
      cancelledReason: null;
    } | null = null;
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
          $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
          student: { findUnique: vi.fn().mockResolvedValue(makeStudentRecord()) },
          examRegistration: {
            findUnique: vi.fn().mockImplementation(async () => existingConcurrentReg),
            create: vi.fn().mockImplementation(async () => {
              existingConcurrentReg = {
                id: REG_1,
                status: "REGISTERED",
                cancelledReason: null,
              };
              return makeRegistrationDbRow();
            }),
          },
        });
      } finally {
        release();
      }
    });

    const [c1, c2] = await Promise.allSettled([
      registerExamStudent(makeCtx(), { examinationId: EXAM_A1, studentId: STU_1 }),
      registerExamStudent(makeCtx(), { examinationId: EXAM_A1, studentId: STU_1 }),
    ]);
    expect(c1.status).toBe("fulfilled");
    expect(c2.status).toBe("rejected");
    if (c2.status === "rejected") {
      expect(c2.reason.message).toMatch(/already registered/i);
    }
  });
});

describe("Stage 4D Phase 4 Step 3 — Server Actions & API Routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("enforces same-origin, permission separation, UUID checks, and no-store headers on registration routes & actions", async () => {
    const {
      registerExamStudentAction,
      bulkRegisterExamStudentsAction,
      cancelExamRegistrationAction,
      reactivateExamRegistrationAction,
    } = await import("@/app/erp/exams/actions");
    const { GET: getRegs, POST: postRegs } = await import(
      "@/app/api/erp/exams/[id]/registrations/route"
    );
    const { PATCH: patchReg } = await import(
      "@/app/api/erp/exams/[id]/registrations/[registrationId]/route"
    );

    // PRINCIPAL lacking EXAMINATIONS_REGISTER_STUDENTS denied in actions
    mockRequireApiPermission.mockRejectedValueOnce(
      new (await import("@/lib/auth/session")).AuthorizationError(
        "Forbidden: missing required permission 'examinations:register_students'.",
        403
      )
    );
    const deniedAction = await registerExamStudentAction(EXAM_A1, STU_1);
    expect(deniedAction.ok).toBe(false);
    expect(deniedAction.message).toMatch(/forbidden/i);

    mockRequireApiPermission.mockResolvedValue(makeCtx());

    // Valid single register action
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: { findUnique: vi.fn().mockResolvedValue(makeStudentRecord()) },
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue(makeRegistrationDbRow()),
        },
      })
    );
    const okSingleAction = await registerExamStudentAction(EXAM_A1, STU_1);
    expect(okSingleAction.ok).toBe(true);
    expect(okSingleAction.createdId).toBe(REG_1);

    // Valid bulk action (501 rejected cleanly by Zod inside action)
    const badBulkAction = await bulkRegisterExamStudentsAction(
      EXAM_A1,
      makeUuidList(501)
    );
    expect(badBulkAction.ok).toBe(false);
    expect(badBulkAction.message).toMatch(/500/);

    // Short cancel reason rejected cleanly inside action
    const badCancelAction = await cancelExamRegistrationAction(
      EXAM_A1,
      REG_1,
      "no"
    );
    expect(badCancelAction.ok).toBe(false);

    // Valid reactivate action
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            examinationId: EXAM_A1,
            instituteId: INST_A,
            studentId: STU_1,
            status: "CANCELLED",
            cancelledReason: "Error",
          }),
          update: vi.fn().mockResolvedValue(makeRegistrationDbRow()),
        },
        student: { findUnique: vi.fn().mockResolvedValue(makeStudentRecord()) },
      })
    );
    const okReactivateAction = await reactivateExamRegistrationAction(
      EXAM_A1,
      REG_1
    );
    expect(okReactivateAction.ok).toBe(true);

    // API: Cross-origin POST & PATCH rejected 403 with no-store
    const crossPost = await postRegs(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/registrations`,
        {
          method: "POST",
          headers: { origin: "https://evil.test" },
        }
      ),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(crossPost.status).toBe(403);
    expect(crossPost.headers.get("cache-control")).toContain("no-store");

    const missingOriginPatch = await patchReg(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/registrations/${REG_1}`,
        { method: "PATCH" }
      ),
      { params: Promise.resolve({ id: EXAM_A1, registrationId: REG_1 }) }
    );
    expect(missingOriginPatch.status).toBe(403);
    expect(missingOriginPatch.headers.get("cache-control")).toContain("no-store");

    // API: GET invalid UUID & unknown mode return 400 with no-store
    const badGet = await getRegs(
      new Request(
        "https://erp.academy.edu/api/erp/exams/not-a-uuid/registrations"
      ),
      { params: Promise.resolve({ id: "not-a-uuid" }) }
    );
    expect(badGet.status).toBe(400);
    expect(badGet.headers.get("cache-control")).toContain("no-store");

    // API: Portal user denied GET ?mode=eligible with 403 + no-store
    mockRequireApiPermission.mockResolvedValueOnce(
      makeCtx({
        roles: ["STUDENT"],
        permissions: [PERMISSIONS.EXAMINATIONS_VIEW],
        isGlobalScope: false,
        studentId: STU_1,
      })
    );
    const portalEligibleRes = await getRegs(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/registrations?mode=eligible`
      ),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(portalEligibleRes.status).toBe(403);
    expect(portalEligibleRes.headers.get("cache-control")).toContain("no-store");

    // API: Same-origin POST individual -> 201 + no-store
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: { findUnique: vi.fn().mockResolvedValue(makeStudentRecord()) },
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue(makeRegistrationDbRow()),
        },
      })
    );
    const okPostSingle = await postRegs(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/registrations`,
        {
          method: "POST",
          headers: {
            origin: "https://erp.academy.edu",
            "content-type": "application/json",
          },
          body: JSON.stringify({ studentId: STU_1 }),
        }
      ),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(okPostSingle.status).toBe(201);
    expect(okPostSingle.headers.get("cache-control")).toContain("no-store");

    // API: Same-origin POST bulk -> 200 + no-store
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        student: {
          findMany: vi.fn().mockResolvedValue([makeStudentRecord()]),
        },
        examRegistration: {
          findMany: vi.fn().mockResolvedValue([]),
          createMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
      })
    );
    const okPostBulk = await postRegs(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/registrations`,
        {
          method: "POST",
          headers: {
            origin: "https://erp.academy.edu",
            "content-type": "application/json",
          },
          body: JSON.stringify({ studentIds: [STU_1] }),
        }
      ),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(okPostBulk.status).toBe(200);
    expect(okPostBulk.headers.get("cache-control")).toContain("no-store");

    // API: Same-origin PATCH cancel -> 200 + no-store
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            examinationId: EXAM_A1,
            instituteId: INST_A,
            studentId: STU_1,
            status: "REGISTERED",
            _count: { marks: 0, examResults: 0 },
          }),
          update: vi.fn().mockResolvedValue(
            makeRegistrationDbRow({
              status: "CANCELLED",
              cancelledReason: "Withdrawn on request",
              cancelledAt: new Date("2027-03-05T12:00:00.000Z"),
            })
          ),
        },
      })
    );
    const okPatchCancel = await patchReg(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/registrations/${REG_1}`,
        {
          method: "PATCH",
          headers: {
            origin: "https://erp.academy.edu",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            action: "CANCEL",
            reason: "Withdrawn on request",
          }),
        }
      ),
      { params: Promise.resolve({ id: EXAM_A1, registrationId: REG_1 }) }
    );
    expect(okPatchCancel.status).toBe(200);
    expect(okPatchCancel.headers.get("cache-control")).toContain("no-store");

    // API: Same-origin PATCH reactivate -> 200 + no-store
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examRegistration: {
          findUnique: vi.fn().mockResolvedValue({
            id: REG_1,
            examinationId: EXAM_A1,
            instituteId: INST_A,
            studentId: STU_1,
            status: "CANCELLED",
            cancelledReason: "Withdrawn on request",
          }),
          update: vi.fn().mockResolvedValue(makeRegistrationDbRow()),
        },
        student: { findUnique: vi.fn().mockResolvedValue(makeStudentRecord()) },
      })
    );
    const okPatchReactivate = await patchReg(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/registrations/${REG_1}`,
        {
          method: "PATCH",
          headers: {
            origin: "https://erp.academy.edu",
            "content-type": "application/json",
          },
          body: JSON.stringify({ action: "REACTIVATE" }),
        }
      ),
      { params: Promise.resolve({ id: EXAM_A1, registrationId: REG_1 }) }
    );
    expect(okPatchReactivate.status).toBe(200);
    expect(okPatchReactivate.headers.get("cache-control")).toContain("no-store");
  });
});
