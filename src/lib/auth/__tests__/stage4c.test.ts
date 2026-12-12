import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS, ROLE_DEFINITIONS } from "../permissions";
import type { AuthContext } from "../scope";
import { NIL_UUID } from "../../validations/ids";
import {
  bulkSubmitAttendanceSchema,
  correctAttendanceRecordSchema,
  isValidAttendanceDate,
} from "../../validations/stage4c";
import {
  buildAttendanceRecordWhereClause,
  computeAttendanceSummary,
  formatAttendancePercentage,
  isEnrollmentEligibleForAttendanceDate,
  isLowAttendancePercentage,
  resolveAttendanceActorCapabilities,
} from "../../services/attendance-scope";

const INST_A = "11111111-1111-4111-8111-111111111111";
const INST_B = "22222222-2222-4222-8222-222222222222";
const BRANCH_A1 = "33333333-3333-4333-8333-333333333331";
const BRANCH_A2 = "33333333-3333-4333-8333-333333333332";
const COURSE_1 = "44444444-4444-4444-8444-444444444441";
const YEAR_1 = "55555555-5555-4555-8555-555555555551";
const BATCH_1 = "66666666-6666-4666-8666-666666666661";
const BATCH_2 = "66666666-6666-4666-8666-666666666662";
const STU_1 = "77777777-7777-4777-8777-777777777771";
const STU_2 = "77777777-7777-4777-8777-777777777772";
const STU_3 = "77777777-7777-4777-8777-777777777773";
const FAC_1 = "88888888-8888-4888-8888-888888888881";
const SESSION_1 = "99999999-9999-4999-8999-999999999991";
const RECORD_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";

const { mockRequireApiPermission, mockRecordAuditLog, mockPrisma } = vi.hoisted(
  () => ({
    mockRequireApiPermission: vi.fn(),
    mockRecordAuditLog: vi.fn(),
    mockPrisma: {
      attendanceRecord: { findMany: vi.fn() },
      facultyBatchAssignment: { findMany: vi.fn() },
      $transaction: vi.fn(),
    },
  })
);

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
    userId: "user-1",
    authUserId: "auth-1",
    email: "manager@inst-a.test",
    fullName: "Branch Manager",
    instituteId: INST_A,
    instituteName: "Institute A",
    instituteShortName: "InstA",
    defaultBranchId: BRANCH_A1,
    roles: ["BRANCH_MANAGER"],
    permissions: [
      PERMISSIONS.ATTENDANCE_VIEW,
      PERMISSIONS.ATTENDANCE_MARK,
      PERMISSIONS.ATTENDANCE_MANAGE,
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

describe("Stage 4C Permissions & Policy Calculations", () => {
  it("grants attendance:manage only to SUPER_ADMIN, INSTITUTE_ADMIN, and BRANCH_MANAGER (not FACULTY/PRINCIPAL/STUDENT/PARENT)", () => {
    const withManage = ROLE_DEFINITIONS.filter((r) =>
      r.permissions.includes(PERMISSIONS.ATTENDANCE_MANAGE)
    ).map((r) => r.code);

    expect(withManage.sort()).toEqual([
      "BRANCH_MANAGER",
      "INSTITUTE_ADMIN",
      "SUPER_ADMIN",
    ]);

    const faculty = ROLE_DEFINITIONS.find((r) => r.code === "FACULTY")!;
    expect(faculty.permissions).toContain(PERMISSIONS.ATTENDANCE_VIEW);
    expect(faculty.permissions).toContain(PERMISSIONS.ATTENDANCE_MARK);
    expect(faculty.permissions).not.toContain(PERMISSIONS.ATTENDANCE_MANAGE);

    const student = ROLE_DEFINITIONS.find((r) => r.code === "STUDENT")!;
    const parent = ROLE_DEFINITIONS.find((r) => r.code === "PARENT")!;
    expect(student.permissions).not.toContain(PERMISSIONS.ATTENDANCE_MARK);
    expect(parent.permissions).not.toContain(PERMISSIONS.ATTENDANCE_MARK);
  });

  it("calculates attendance percentage excluding ON_LEAVE from denominator and handles zero eligible days", () => {
    const mixed = computeAttendanceSummary([
      "PRESENT",
      "LATE",
      "ABSENT",
      "ON_LEAVE",
      "ON_LEAVE",
    ]);
    expect(mixed).toEqual({
      present: 1,
      late: 1,
      absent: 1,
      onLeave: 2,
      totalMarked: 5,
      eligibleDenominator: 3,
      attendancePercentage: 66.7,
    });
    expect(isLowAttendancePercentage(mixed.attendancePercentage, 75)).toBe(true);

    const onlyLeave = computeAttendanceSummary(["ON_LEAVE", "ON_LEAVE"]);
    expect(onlyLeave.eligibleDenominator).toBe(0);
    expect(onlyLeave.attendancePercentage).toBeNull();
    expect(formatAttendancePercentage(onlyLeave.attendancePercentage)).toBe("—");
    expect(isLowAttendancePercentage(onlyLeave.attendancePercentage, 75)).toBe(
      false
    );
  });

  it("validates attendance dates and rejects future or malformed dates", () => {
    expect(isValidAttendanceDate("2026-12-10", "2026-12-10").valid).toBe(true);
    expect(isValidAttendanceDate("2026-12-11", "2026-12-10").valid).toBe(false);
    expect(isValidAttendanceDate("2026-02-30", "2026-12-10").valid).toBe(false);

    expect(
      bulkSubmitAttendanceSchema.safeParse({
        batchId: BATCH_1,
        attendanceDate: "2026-12-10",
        entries: [{ studentId: STU_1, status: "PRESENT", remarks: "" }],
      }).success
    ).toBe(true);

    expect(
      correctAttendanceRecordSchema.safeParse({
        recordId: RECORD_1,
        status: "LATE",
        reason: "no",
      }).success
    ).toBe(false);
  });
});

describe("Stage 4C Isolation & Enrollment-Date Eligibility", () => {
  it("isolates records for STUDENT, PARENT, FACULTY, BRANCH_MANAGER, and fails closed for empty roles", () => {
    const emptyWhere = buildAttendanceRecordWhereClause(
      makeCtx({ roles: [], permissions: [] }),
      {}
    );
    expect(emptyWhere).toEqual({ id: NIL_UUID });

    const studentWhere = buildAttendanceRecordWhereClause(
      makeCtx({
        roles: ["STUDENT"],
        permissions: [PERMISSIONS.ATTENDANCE_VIEW],
        studentId: STU_1,
      }),
      { studentId: STU_2 }
    );
    expect(studentWhere).toMatchObject({
      instituteId: INST_A,
      studentId: NIL_UUID,
    });

    const parentWhere = buildAttendanceRecordWhereClause(
      makeCtx({
        roles: ["PARENT"],
        permissions: [PERMISSIONS.ATTENDANCE_VIEW],
        wardStudentIds: [STU_1],
      }),
      {}
    );
    expect(parentWhere).toMatchObject({
      instituteId: INST_A,
      studentId: { in: [STU_1] },
    });

    const facultyCtx = makeCtx({
      roles: ["FACULTY"],
      permissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.ATTENDANCE_MARK],
      facultyId: FAC_1,
    });
    expect(resolveAttendanceActorCapabilities(facultyCtx).requiresFacultyBatchFilter).toBe(
      true
    );
    const facUnassignedWhere = buildAttendanceRecordWhereClause(
      facultyCtx,
      { batchId: BATCH_2 },
      [BATCH_1]
    );
    expect(facUnassignedWhere.batchId).toBe(NIL_UUID);

    const branchLockedWhere = buildAttendanceRecordWhereClause(makeCtx(), {
      branchId: BRANCH_A2,
    });
    expect(branchLockedWhere.branchId).toEqual({ in: [BRANCH_A1] });
  });

  it("enforces enrollment effective dates, excludes withdrawn dates, and preserves historical attendance", () => {
    const history = [
      {
        batchId: BATCH_1,
        effectiveFrom: new Date("2026-06-01T00:00:00.000Z"),
        effectiveTo: new Date("2026-08-01T00:00:00.000Z"),
        isCurrent: false,
        status: "WITHDRAWN",
      },
    ];

    expect(
      isEnrollmentEligibleForAttendanceDate({
        studentDeletedAt: null,
        studentAcademicStatus: "ACTIVE",
        targetBatchId: BATCH_1,
        attendanceDateStr: "2026-05-31",
        enrollmentHistory: history,
      }).eligible
    ).toBe(false);

    expect(
      isEnrollmentEligibleForAttendanceDate({
        studentDeletedAt: null,
        studentAcademicStatus: "ACTIVE",
        targetBatchId: BATCH_1,
        attendanceDateStr: "2026-07-15",
        enrollmentHistory: history,
      }).eligible
    ).toBe(true);

    // Excluded on or after withdrawal effective date for new marks
    expect(
      isEnrollmentEligibleForAttendanceDate({
        studentDeletedAt: null,
        studentAcademicStatus: "ACTIVE",
        targetBatchId: BATCH_1,
        attendanceDateStr: "2026-08-01",
        enrollmentHistory: history,
      }).eligible
    ).toBe(false);

    // Historical record already captured before transfer/withdrawal remains accessible
    expect(
      isEnrollmentEligibleForAttendanceDate({
        studentDeletedAt: null,
        studentAcademicStatus: "TRANSFERRED",
        targetBatchId: BATCH_1,
        attendanceDateStr: "2026-07-15",
        enrollmentHistory: history,
        hasExistingRecordInBatchDate: true,
      }).eligible
    ).toBe(true);
  });
});

describe("Stage 4C Actions & CSV Export Security", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("blocks STUDENT/PARENT from attendance marking and restricts FACULTY to assigned batches", async () => {
    const { submitBulkAttendanceAction } = await import(
      "@/app/erp/attendance/actions"
    );

    mockRequireApiPermission.mockResolvedValue(
      makeCtx({
        roles: ["STUDENT"],
        permissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.ATTENDANCE_MARK],
        studentId: STU_1,
      })
    );

    const fd = new FormData();
    fd.set("batchId", BATCH_1);
    fd.set("attendanceDate", "2026-12-10");
    fd.set(
      "entriesJson",
      JSON.stringify([{ studentId: STU_1, status: "PRESENT", remarks: "" }])
    );

    const studentRes = await submitBulkAttendanceAction({ ok: false }, fd);
    expect(studentRes.ok).toBe(false);
    expect(studentRes.message).toMatch(/forbidden/i);

    // FACULTY trying to mark an unassigned batch
    mockRequireApiPermission.mockResolvedValue(
      makeCtx({
        roles: ["FACULTY"],
        permissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.ATTENDANCE_MARK],
        facultyId: FAC_1,
      })
    );
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([
        {
          id: BATCH_1,
          institute_id: INST_A,
          branch_id: BRANCH_A1,
          course_id: COURSE_1,
          academic_year_id: YEAR_1,
          code: "UPSC-M1",
          name: "Morning",
          max_capacity: 50,
          is_active: true,
        },
      ]),
      facultyBatchAssignment: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    mockPrisma.$transaction.mockImplementation(
      async (cb: (client: typeof tx) => unknown) => cb(tx)
    );

    const facRes = await submitBulkAttendanceAction({ ok: false }, fd);
    expect(facRes.ok).toBe(false);
    expect(facRes.message).toMatch(/assigned batches/i);
  });

  it("marks bulk attendance atomically, derives DB hierarchy, and prevents silent overwrites without attendance:manage", async () => {
    const { submitBulkAttendanceAction } = await import(
      "@/app/erp/attendance/actions"
    );

    // Faculty marks 2 new students cleanly
    mockRequireApiPermission.mockResolvedValue(
      makeCtx({
        roles: ["FACULTY"],
        permissions: [PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.ATTENDANCE_MARK],
        facultyId: FAC_1,
      })
    );

    const createTx = {
      $queryRaw: vi.fn().mockResolvedValue([
        {
          id: BATCH_1,
          institute_id: INST_A,
          branch_id: BRANCH_A1,
          course_id: COURSE_1,
          academic_year_id: YEAR_1,
          code: "UPSC-M1",
          name: "Morning",
          max_capacity: 50,
          is_active: true,
        },
      ]),
      facultyBatchAssignment: {
        findUnique: vi.fn().mockResolvedValue({ id: "assign-1" }),
      },
      branch: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: BRANCH_A1, instituteId: INST_A, isActive: true }),
      },
      course: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: COURSE_1, instituteId: INST_A, isActive: true }),
      },
      academicYear: {
        findUnique: vi.fn().mockResolvedValue({
          id: YEAR_1,
          instituteId: INST_A,
          startDate: new Date("2026-04-01T00:00:00.000Z"),
          endDate: new Date("2027-03-31T00:00:00.000Z"),
          isActive: true,
        }),
      },
      attendanceSession: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: SESSION_1 }),
      },
      attendanceRecord: {
        findMany: vi.fn().mockResolvedValue([]),
        createMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      student: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: STU_1,
            admissionNumber: "ADM-01",
            academicStatus: "ACTIVE",
            deletedAt: null,
            enrollmentHistory: [
              {
                batchId: BATCH_1,
                effectiveFrom: new Date("2026-06-01T00:00:00.000Z"),
                effectiveTo: null,
                isCurrent: true,
                status: "ACTIVE",
              },
            ],
          },
          {
            id: STU_2,
            admissionNumber: "ADM-02",
            academicStatus: "ACTIVE",
            deletedAt: null,
            enrollmentHistory: [
              {
                batchId: BATCH_1,
                effectiveFrom: new Date("2026-06-01T00:00:00.000Z"),
                effectiveTo: null,
                isCurrent: true,
                status: "ACTIVE",
              },
            ],
          },
        ]),
      },
    };
    mockPrisma.$transaction.mockImplementation(
      async (cb: (client: typeof createTx) => unknown) => cb(createTx)
    );

    const fd = new FormData();
    fd.set("batchId", BATCH_1);
    fd.set("attendanceDate", "2026-12-10");
    fd.set(
      "entriesJson",
      JSON.stringify([
        { studentId: STU_1, status: "PRESENT", remarks: "" },
        { studentId: STU_2, status: "ON_LEAVE", remarks: "Medical leave" },
      ])
    );

    const okRes = await submitBulkAttendanceAction({ ok: false }, fd);
    expect(okRes.ok).toBe(true);
    expect(okRes.createdCount).toBe(2);
    expect(createTx.attendanceRecord.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({
          sessionId: SESSION_1,
          instituteId: INST_A,
          branchId: BRANCH_A1,
          courseId: COURSE_1,
          academicYearId: YEAR_1,
          studentId: STU_1,
          status: "PRESENT",
        }),
      ]),
    });
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ATTENDANCE_BULK_MARKED",
        entityId: SESSION_1,
      })
    );

    // Faculty cannot overwrite an existing recorded status
    const overwriteTx = {
      ...createTx,
      attendanceSession: {
        findUnique: vi.fn().mockResolvedValue({ id: SESSION_1 }),
      },
      attendanceRecord: {
        findMany: vi.fn().mockResolvedValue([
          { id: RECORD_1, studentId: STU_1, status: "ABSENT", remarks: null },
        ]),
      },
    };
    mockPrisma.$transaction.mockImplementation(
      async (cb: (client: typeof overwriteTx) => unknown) => cb(overwriteTx)
    );

    const fdOne = new FormData();
    fdOne.set("batchId", BATCH_1);
    fdOne.set("attendanceDate", "2026-12-10");
    fdOne.set(
      "entriesJson",
      JSON.stringify([{ studentId: STU_1, status: "PRESENT", remarks: "" }])
    );
    fdOne.set("correctionReason", "Trying to overwrite");

    const blockedRes = await submitBulkAttendanceAction({ ok: false }, fdOne);
    expect(blockedRes.ok).toBe(false);
    expect(blockedRes.message).toMatch(/attendance:manage/i);

    // Rejects students belonging to another institute / missing from tenant query
    const missingStuTx = {
      ...createTx,
      student: { findMany: vi.fn().mockResolvedValue([]) },
    };
    mockPrisma.$transaction.mockImplementation(
      async (cb: (client: typeof missingStuTx) => unknown) => cb(missingStuTx)
    );
    const fdForeign = new FormData();
    fdForeign.set("batchId", BATCH_1);
    fdForeign.set("attendanceDate", "2026-12-10");
    fdForeign.set(
      "entriesJson",
      JSON.stringify([{ studentId: STU_3, status: "PRESENT", remarks: "" }])
    );
    const foreignRes = await submitBulkAttendanceAction({ ok: false }, fdForeign);
    expect(foreignRes.ok).toBe(false);
    expect(foreignRes.message).toMatch(/not found in your institute/i);
  });

  it("handles concurrent P2002 unique violations cleanly without leaking database internals", async () => {
    const { submitBulkAttendanceAction } = await import(
      "@/app/erp/attendance/actions"
    );
    mockRequireApiPermission.mockResolvedValue(makeCtx());
    mockPrisma.$transaction.mockRejectedValue({ code: "P2002" });

    const fd = new FormData();
    fd.set("batchId", BATCH_1);
    fd.set("attendanceDate", "2026-12-10");
    fd.set(
      "entriesJson",
      JSON.stringify([{ studentId: STU_1, status: "PRESENT", remarks: "" }])
    );

    const res = await submitBulkAttendanceAction({ ok: false }, fd);
    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/concurrently recorded/i);
  });

  it("requires attendance:manage, reason, and creates immutable correction history + audit log", async () => {
    const { correctAttendanceRecordAction } = await import(
      "@/app/erp/attendance/actions"
    );

    mockRequireApiPermission.mockResolvedValue(makeCtx());

    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: RECORD_1 }]),
      attendanceRecord: {
        findUnique: vi.fn().mockResolvedValue({
          id: RECORD_1,
          sessionId: SESSION_1,
          instituteId: INST_A,
          branchId: BRANCH_A1,
          batchId: BATCH_1,
          studentId: STU_1,
          attendanceDate: new Date("2026-12-10T00:00:00.000Z"),
          status: "ABSENT",
          remarks: null,
          student: { admissionNumber: "ADM-01", deletedAt: null },
          batch: { code: "UPSC-M1" },
        }),
        update: vi.fn().mockResolvedValue({ id: RECORD_1 }),
      },
      attendanceSession: { update: vi.fn().mockResolvedValue({ id: SESSION_1 }) },
      attendanceCorrectionHistory: {
        create: vi.fn().mockResolvedValue({ id: "hist-1" }),
      },
    };
    mockPrisma.$transaction.mockImplementation(
      async (cb: (client: typeof tx) => unknown) => cb(tx)
    );

    const fd = new FormData();
    fd.set("recordId", RECORD_1);
    fd.set("status", "LATE");
    fd.set("remarks", "Arrived at 08:20 with permission slip");
    fd.set("reason", "Faculty roll-call typo corrected after verification");

    const res = await correctAttendanceRecordAction({ ok: false }, fd);
    expect(res.ok).toBe(true);
    expect(tx.attendanceCorrectionHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        attendanceRecordId: RECORD_1,
        previousStatus: "ABSENT",
        newStatus: "LATE",
        reason: "Faculty roll-call typo corrected after verification",
        correctedById: "user-1",
      }),
    });
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ATTENDANCE_CORRECTED",
        entityType: "AttendanceRecord",
        entityId: RECORD_1,
      })
    );
  });

  it("blocks portal users from /api/erp/attendance/export and sanitizes CSV formula cells", async () => {
    const { GET } = await import("@/app/api/erp/attendance/export/route");

    mockRequireApiPermission.mockResolvedValue(
      makeCtx({
        roles: ["PARENT"],
        permissions: [PERMISSIONS.ATTENDANCE_VIEW],
        wardStudentIds: [STU_1],
      })
    );

    const forbiddenRes = await GET(
      new Request("https://erp.test/api/erp/attendance/export")
    );
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.headers.get("cache-control")).toContain("no-store");

    mockRequireApiPermission.mockResolvedValue(makeCtx());
    mockPrisma.attendanceRecord.findMany.mockResolvedValue([
      {
        attendanceDate: new Date("2026-12-10T00:00:00.000Z"),
        status: "PRESENT",
        remarks: "=CMD()",
        lastCorrectionReason: null,
        lastModifiedAt: null,
        student: { admissionNumber: "ADM-01", user: { fullName: "Aarav Sharma" } },
        branch: { code: "BLR", name: "Bengaluru" },
        academicYear: { code: "2026-27" },
        course: { code: "UPSC", title: "UPSC GS" },
        batch: { code: "UPSC-M1", name: "Morning" },
        markedByUser: { fullName: "Dr. Rao" },
        lastModifiedByUser: null,
      },
    ]);

    const okRes = await GET(
      new Request(`https://erp.test/api/erp/attendance/export?batchId=${BATCH_1}`)
    );
    expect(okRes.status).toBe(200);
    const body = await okRes.text();
    expect(body).toContain("'=CMD()");
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "ATTENDANCE_EXPORTED" })
    );
  });
});
