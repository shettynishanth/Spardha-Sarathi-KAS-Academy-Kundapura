import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "../permissions";
import type { AuthContext } from "../scope";
import { NIL_UUID } from "../../validations/ids";
import {
  enrollStudentSchema,
  isValidCalendarDateString,
  transferBatchSchema,
  withdrawEnrollmentSchema,
} from "../../validations/stage4b";
import {
  buildEnrollmentWhereClause,
  evaluateBatchCapacityForEnrollment,
  evaluateBatchTransferEligibility,
  evaluateStudentEnrollmentEligibility,
  evaluateWithdrawalEligibility,
  formatEnrollmentRef,
  parseEnrollmentStatusFilter,
} from "../../services/enrollment-scope";

const INST_A = "11111111-1111-4111-8111-111111111111";
const INST_B = "22222222-2222-4222-8222-222222222222";
const BRANCH_A1 = "33333333-3333-4333-8333-333333333331";
const BRANCH_A2 = "33333333-3333-4333-8333-333333333332";
const COURSE_1 = "44444444-4444-4444-8444-444444444441";
const YEAR_1 = "55555555-5555-4555-8555-555555555551";
const BATCH_1 = "66666666-6666-4666-8666-666666666661";
const BATCH_2 = "66666666-6666-4666-8666-666666666662";
const STUDENT_1 = "77777777-7777-4777-8777-777777777771";
const USER_STUDENT_1 = "88888888-8888-4888-8888-888888888881";
const ENROLL_1 = "99999999-9999-4999-8999-999999999991";
const ENROLL_2 = "99999999-9999-4999-8999-999999999992";

const { mockRequireApiPermission, mockRecordAuditLog, mockPrisma } = vi.hoisted(() => ({
  mockRequireApiPermission: vi.fn(),
  mockRecordAuditLog: vi.fn(),
  mockPrisma: {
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

function makeAdmissionCtx(overrides: Partial<AuthContext> = {}): AuthContext {
  return {
    userId: "user-admin",
    authUserId: "auth-admin",
    email: "admissions@inst-a.test",
    fullName: "Admission Officer",
    instituteId: INST_A,
    instituteName: "Institute A",
    instituteShortName: "InstA",
    defaultBranchId: BRANCH_A1,
    roles: ["BRANCH_MANAGER"],
    permissions: [
      PERMISSIONS.STUDENTS_VIEW,
      PERMISSIONS.STUDENTS_MANAGE,
      PERMISSIONS.BATCHES_VIEW,
    ],
    isGlobalScope: false,
    allowedBranchIds: [BRANCH_A1],
    studentId: null,
    staffId: null,
    facultyId: null,
    guardianId: null,
    wardStudentIds: [],
    ...overrides,
  };
}

describe("Stage 4B Validation Schemas", () => {
  it("validates strict calendar dates accurately", () => {
    expect(isValidCalendarDateString("2026-02-30")).toBe(false);
    expect(isValidCalendarDateString("2024-02-29")).toBe(true);
    expect(isValidCalendarDateString("2025-02-29")).toBe(false);
    expect(isValidCalendarDateString("29-02-2024")).toBe(false);
  });

  it("validates enroll, transfer, and withdraw payloads", () => {
    const validEnroll = enrollStudentSchema.safeParse({
      studentId: STUDENT_1,
      branchId: BRANCH_A1,
      academicYearId: YEAR_1,
      courseId: COURSE_1,
      batchId: BATCH_1,
      effectiveFrom: "2026-06-01",
      status: "ACTIVE",
      notes: "Morning UPSC foundation cohort",
    });
    expect(validEnroll.success).toBe(true);

    expect(
      transferBatchSchema.safeParse({
        studentId: STUDENT_1,
        destinationBatchId: BATCH_2,
        effectiveDate: "2026-06-15",
        reason: "No",
      }).success
    ).toBe(false);

    expect(
      withdrawEnrollmentSchema.safeParse({
        studentId: STUDENT_1,
        effectiveDate: "2026-06-20",
        reason: "Relocated to another city",
      }).success
    ).toBe(true);
  });
});

describe("Stage 4B Scope & Domain Rules", () => {
  it("locks directory queries strictly to authorized institute and branch scope and fails closed for portal/accountant roles", () => {
    const emptyCtx = makeAdmissionCtx({ roles: [], permissions: [] });
    expect(buildEnrollmentWhereClause(emptyCtx, {})).toEqual({ id: NIL_UUID });

    const portalCtx = makeAdmissionCtx({
      roles: ["STUDENT"],
      permissions: [PERMISSIONS.STUDENTS_VIEW, PERMISSIONS.BATCHES_VIEW],
    });
    expect(buildEnrollmentWhereClause(portalCtx, {})).toEqual({ id: NIL_UUID });

    const accountantCtx = makeAdmissionCtx({
      roles: ["ACCOUNTANT"],
      permissions: [PERMISSIONS.STUDENTS_VIEW, PERMISSIONS.FEES_COLLECT],
    });
    expect(buildEnrollmentWhereClause(accountantCtx, {})).toEqual({
      id: NIL_UUID,
    });

    const branchCtx = makeAdmissionCtx();
    const scoped = buildEnrollmentWhereClause(branchCtx, {
      branchId: BRANCH_A2,
      status: "ACTIVE",
      search: "ADM-001",
    });
    expect(scoped).toMatchObject({
      student: { instituteId: INST_A, deletedAt: null },
      branchId: { in: [BRANCH_A1] },
      status: "ACTIVE",
    });

    expect(parseEnrollmentStatusFilter("withdrawn")).toBe("WITHDRAWN");
    expect(parseEnrollmentStatusFilter("ALL")).toBeUndefined();
  });

  it("enforces enrollment eligibility, seat capacity, transfer rules, and withdrawal rules", () => {
    expect(
      evaluateStudentEnrollmentEligibility({
        studentDeletedAt: null,
        studentAcademicStatus: "SUSPENDED",
        currentBatchId: null,
        targetBatchId: BATCH_1,
        hasActiveCurrentRecordInTarget: false,
      }).eligible
    ).toBe(false);

    expect(
      evaluateStudentEnrollmentEligibility({
        studentDeletedAt: null,
        studentAcademicStatus: "ACTIVE",
        currentBatchId: BATCH_1,
        targetBatchId: BATCH_2,
        hasActiveCurrentRecordInTarget: false,
      }).eligible
    ).toBe(false);

    expect(
      evaluateBatchCapacityForEnrollment({
        activeEnrolledCount: 60,
        maxCapacity: 60,
      })
    ).toMatchObject({ available: false, availableSeats: 0 });

    expect(
      evaluateBatchTransferEligibility({
        studentDeletedAt: null,
        studentAcademicStatus: "ACTIVE",
        currentBatchId: BATCH_1,
        destinationBatchId: BATCH_1,
        currentEffectiveFromStr: "2026-06-01",
        transferDateStr: "2026-06-10",
      }).allowed
    ).toBe(false);

    expect(
      evaluateBatchTransferEligibility({
        studentDeletedAt: null,
        studentAcademicStatus: "ACTIVE",
        currentBatchId: BATCH_1,
        destinationBatchId: BATCH_2,
        currentEffectiveFromStr: "2026-06-15",
        transferDateStr: "2026-06-10",
      }).allowed
    ).toBe(false);

    expect(
      evaluateWithdrawalEligibility({
        studentDeletedAt: null,
        currentBatchId: null,
        hasActiveEnrollmentRow: false,
        currentEnrollmentStatus: "WITHDRAWN",
        currentEffectiveFromStr: "2026-06-01",
        withdrawalDateStr: "2026-06-20",
      }).allowed
    ).toBe(false);

    expect(formatEnrollmentRef("2026-06-01T00:00:00.000Z", ENROLL_1)).toBe(
      "ENR-2026-999999"
    );
  });
});

describe("Stage 4B Server Actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("denies portal or non-enrollment roles across enroll, transfer, and withdraw", async () => {
    const {
      enrollStudentInBatchAction,
      transferStudentBatchAction,
      withdrawStudentFromBatchAction,
    } = await import("@/app/erp/enrollments/actions");

    mockRequireApiPermission.mockResolvedValue(
      makeAdmissionCtx({
        roles: ["FACULTY"],
        permissions: [PERMISSIONS.STUDENTS_VIEW, PERMISSIONS.BATCHES_VIEW],
      })
    );

    const fd = new FormData();
    fd.set("studentId", STUDENT_1);
    fd.set("branchId", BRANCH_A1);
    fd.set("academicYearId", YEAR_1);
    fd.set("courseId", COURSE_1);
    fd.set("batchId", BATCH_1);
    fd.set("effectiveFrom", "2026-06-01");

    const enrollRes = await enrollStudentInBatchAction({ ok: false }, fd);
    expect(enrollRes.ok).toBe(false);
    expect(enrollRes.message).toMatch(/forbidden/i);

    const transferRes = await transferStudentBatchAction({ ok: false }, fd);
    expect(transferRes.ok).toBe(false);
    expect(transferRes.message).toMatch(/forbidden/i);

    const withdrawRes = await withdrawStudentFromBatchAction({ ok: false }, fd);
    expect(withdrawRes.ok).toBe(false);
    expect(withdrawRes.message).toMatch(/forbidden/i);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("denies cross-institute or cross-branch enrollment cleanly", async () => {
    const { enrollStudentInBatchAction } = await import(
      "@/app/erp/enrollments/actions"
    );
    mockRequireApiPermission.mockResolvedValue(makeAdmissionCtx());

    const tx = {
      student: {
        findUnique: vi.fn().mockResolvedValue({
          id: STUDENT_1,
          userId: USER_STUDENT_1,
          instituteId: INST_B,
          branchId: BRANCH_A1,
          batchId: null,
          academicStatus: "ACTIVE",
          admissionNumber: "ADM-B1",
          deletedAt: null,
        }),
      },
    };
    mockPrisma.$transaction.mockImplementation(
      async (cb: (client: typeof tx) => unknown) => cb(tx)
    );

    const fd = new FormData();
    fd.set("studentId", STUDENT_1);
    fd.set("branchId", BRANCH_A1);
    fd.set("academicYearId", YEAR_1);
    fd.set("courseId", COURSE_1);
    fd.set("batchId", BATCH_1);
    fd.set("effectiveFrom", "2026-06-01");

    const res = await enrollStudentInBatchAction({ ok: false }, fd);
    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/not found/i);
    expect(mockRecordAuditLog).not.toHaveBeenCalled();
  });

  it("enrolls an eligible student atomically and rejects full-capacity batches", async () => {
    const { enrollStudentInBatchAction } = await import(
      "@/app/erp/enrollments/actions"
    );
    mockRequireApiPermission.mockResolvedValue(makeAdmissionCtx());

    const makeTx = (activeCount: number) => ({
      $queryRaw: vi.fn().mockResolvedValue([
        {
          id: BATCH_1,
          institute_id: INST_A,
          branch_id: BRANCH_A1,
          course_id: COURSE_1,
          academic_year_id: YEAR_1,
          code: "UPSC-M1",
          name: "Morning Cohort",
          max_capacity: 50,
          is_active: true,
        },
      ]),
      student: {
        findUnique: vi.fn().mockResolvedValue({
          id: STUDENT_1,
          userId: USER_STUDENT_1,
          instituteId: INST_A,
          branchId: BRANCH_A1,
          batchId: null,
          academicStatus: "ACTIVE",
          admissionNumber: "ADM-2026-01",
          deletedAt: null,
        }),
        count: vi.fn().mockResolvedValue(activeCount),
        update: vi.fn().mockResolvedValue({ id: STUDENT_1 }),
      },
      branch: { findFirst: vi.fn().mockResolvedValue({ id: BRANCH_A1 }) },
      course: { findFirst: vi.fn().mockResolvedValue({ id: COURSE_1 }) },
      academicYear: {
        findFirst: vi.fn().mockResolvedValue({
          id: YEAR_1,
          startDate: new Date("2026-04-01T00:00:00.000Z"),
          endDate: new Date("2027-03-31T00:00:00.000Z"),
        }),
      },
      studentEnrollmentHistory: {
        findFirst: vi.fn().mockResolvedValue(null),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn().mockResolvedValue({ id: ENROLL_1 }),
      },
      user: { update: vi.fn() },
    });

    const fd = new FormData();
    fd.set("studentId", STUDENT_1);
    fd.set("branchId", BRANCH_A1);
    fd.set("academicYearId", YEAR_1);
    fd.set("courseId", COURSE_1);
    fd.set("batchId", BATCH_1);
    fd.set("effectiveFrom", "2026-06-01");
    fd.set("notes", "Initial cohort seat");

    const fullTx = makeTx(50);
    mockPrisma.$transaction.mockImplementation(
      async (cb: (client: typeof fullTx) => unknown) => cb(fullTx)
    );
    const fullRes = await enrollStudentInBatchAction({ ok: false }, fd);
    expect(fullRes.ok).toBe(false);
    expect(fullRes.message).toMatch(/full capacity/i);
    expect(fullTx.studentEnrollmentHistory.create).not.toHaveBeenCalled();

    const okTx = makeTx(49);
    mockPrisma.$transaction.mockImplementation(
      async (cb: (client: typeof okTx) => unknown) => cb(okTx)
    );
    const okRes = await enrollStudentInBatchAction({ ok: false }, fd);
    expect(okRes.ok).toBe(true);
    expect(okRes.createdId).toBe(ENROLL_1);
    expect(okTx.studentEnrollmentHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          studentId: STUDENT_1,
          batchId: BATCH_1,
          isCurrent: true,
          status: "ACTIVE",
        }),
      })
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "STUDENT_ENROLLED",
        entityId: STUDENT_1,
      })
    );
  });

  it("transfers a student cleanly while preserving original history as TRANSFERRED", async () => {
    const { transferStudentBatchAction } = await import(
      "@/app/erp/enrollments/actions"
    );
    mockRequireApiPermission.mockResolvedValue(makeAdmissionCtx());

    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([
          {
            id: BATCH_1,
            institute_id: INST_A,
            branch_id: BRANCH_A1,
            course_id: COURSE_1,
            academic_year_id: YEAR_1,
            code: "UPSC-M1",
            name: "Morning Cohort",
            max_capacity: 50,
            is_active: true,
          },
        ])
        .mockResolvedValueOnce([
          {
            id: BATCH_2,
            institute_id: INST_A,
            branch_id: BRANCH_A1,
            course_id: COURSE_1,
            academic_year_id: YEAR_1,
            code: "UPSC-E1",
            name: "Evening Cohort",
            max_capacity: 40,
            is_active: true,
          },
        ]),
      student: {
        findUnique: vi.fn().mockResolvedValue({
          id: STUDENT_1,
          userId: USER_STUDENT_1,
          instituteId: INST_A,
          branchId: BRANCH_A1,
          batchId: BATCH_1,
          academicStatus: "ACTIVE",
          admissionNumber: "ADM-2026-01",
          deletedAt: null,
        }),
        count: vi.fn().mockResolvedValue(15),
        update: vi.fn().mockResolvedValue({ id: STUDENT_1 }),
      },
      branch: { findFirst: vi.fn().mockResolvedValue({ id: BRANCH_A1 }) },
      course: { findFirst: vi.fn().mockResolvedValue({ id: COURSE_1 }) },
      academicYear: {
        findFirst: vi.fn().mockResolvedValue({
          id: YEAR_1,
          startDate: new Date("2026-04-01T00:00:00.000Z"),
          endDate: new Date("2027-03-31T00:00:00.000Z"),
        }),
      },
      studentEnrollmentHistory: {
        findFirst: vi.fn().mockResolvedValue({
          id: ENROLL_1,
          branchId: BRANCH_A1,
          courseId: COURSE_1,
          academicYearId: YEAR_1,
          batchId: BATCH_1,
          effectiveFrom: new Date("2026-06-01T00:00:00.000Z"),
          notes: "Initial enrollment",
        }),
        update: vi.fn().mockResolvedValue({ id: ENROLL_1 }),
        create: vi.fn().mockResolvedValue({ id: ENROLL_2 }),
      },
      user: { update: vi.fn() },
    };

    mockPrisma.$transaction.mockImplementation(
      async (cb: (client: typeof tx) => unknown) => cb(tx)
    );

    const fd = new FormData();
    fd.set("studentId", STUDENT_1);
    fd.set("destinationBatchId", BATCH_2);
    fd.set("effectiveDate", "2026-07-01");
    fd.set("reason", "Switched to evening classes");

    const res = await transferStudentBatchAction({ ok: false }, fd);
    expect(res.ok).toBe(true);
    expect(res.createdId).toBe(ENROLL_2);
    expect(tx.studentEnrollmentHistory.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: ENROLL_1 },
        data: expect.objectContaining({
          isCurrent: false,
          status: "TRANSFERRED",
        }),
      })
    );
    expect(tx.studentEnrollmentHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          studentId: STUDENT_1,
          batchId: BATCH_2,
          isCurrent: true,
          status: "ACTIVE",
        }),
      })
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "STUDENT_BATCH_TRANSFERRED",
        entityId: STUDENT_1,
      })
    );
  });

  it("withdraws student cleanly, releases batch capacity, and prevents duplicate withdrawal", async () => {
    const { withdrawStudentFromBatchAction } = await import(
      "@/app/erp/enrollments/actions"
    );
    mockRequireApiPermission.mockResolvedValue(makeAdmissionCtx());

    const activeTx = {
      $queryRaw: vi.fn().mockResolvedValue([
        {
          id: BATCH_1,
          institute_id: INST_A,
          branch_id: BRANCH_A1,
          course_id: COURSE_1,
          academic_year_id: YEAR_1,
          code: "UPSC-M1",
          name: "Morning Cohort",
          max_capacity: 50,
          is_active: true,
        },
      ]),
      student: {
        findUnique: vi.fn().mockResolvedValue({
          id: STUDENT_1,
          instituteId: INST_A,
          branchId: BRANCH_A1,
          courseId: COURSE_1,
          academicYearId: YEAR_1,
          batchId: BATCH_1,
          admissionDate: new Date("2026-06-01T00:00:00.000Z"),
          admissionNumber: "ADM-2026-01",
          deletedAt: null,
        }),
        update: vi.fn().mockResolvedValue({ id: STUDENT_1, batchId: null }),
      },
      studentEnrollmentHistory: {
        findFirst: vi.fn().mockResolvedValue({
          id: ENROLL_1,
          batchId: BATCH_1,
          status: "ACTIVE",
          effectiveFrom: new Date("2026-06-01T00:00:00.000Z"),
          notes: "Initial enrollment",
        }),
        update: vi.fn().mockResolvedValue({ id: ENROLL_1 }),
      },
    };

    mockPrisma.$transaction.mockImplementation(
      async (cb: (client: typeof activeTx) => unknown) => cb(activeTx)
    );

    const fd = new FormData();
    fd.set("studentId", STUDENT_1);
    fd.set("effectiveDate", "2026-07-15");
    fd.set("reason", "Candidate paused preparation");

    const okRes = await withdrawStudentFromBatchAction({ ok: false }, fd);
    expect(okRes.ok).toBe(true);
    expect(activeTx.studentEnrollmentHistory.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: ENROLL_1 },
        data: expect.objectContaining({
          isCurrent: false,
          status: "WITHDRAWN",
        }),
      })
    );
    expect(activeTx.student.update).toHaveBeenCalledWith({
      where: { id: STUDENT_1 },
      data: { batchId: null },
    });

    // Duplicate withdrawal attempt fails safely
    const withdrawnTx = {
      student: {
        findUnique: vi.fn().mockResolvedValue({
          id: STUDENT_1,
          instituteId: INST_A,
          branchId: BRANCH_A1,
          courseId: COURSE_1,
          academicYearId: YEAR_1,
          batchId: null,
          admissionDate: new Date("2026-06-01T00:00:00.000Z"),
          admissionNumber: "ADM-2026-01",
          deletedAt: null,
        }),
      },
      studentEnrollmentHistory: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };
    mockPrisma.$transaction.mockImplementation(
      async (cb: (client: typeof withdrawnTx) => unknown) => cb(withdrawnTx)
    );

    const dupRes = await withdrawStudentFromBatchAction({ ok: false }, fd);
    expect(dupRes.ok).toBe(false);
    expect(dupRes.message).toMatch(/does not have an active batch enrollment/i);
  });
});
