import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "../permissions";
import type { AuthContext } from "../scope";
import { NIL_UUID } from "../../validations/ids";
import {
  batchCreateSchema,
  batchUpdateSchema,
  courseCreateSchema,
  courseUpdateSchema,
} from "../../validations/stage4a";
import {
  buildBatchWhereClause,
  buildCourseWhereClause,
  evaluateBatchActivationSafety,
  evaluateBatchArchiveSafety,
  evaluateBatchCapacitySafety,
  evaluateCourseArchiveSafety,
  parseActiveBooleanFilter,
  parseBatchShiftFilter,
  parseCourseVerticalFilter,
  validateBatchDateRange,
} from "../../services/academic-scope";

const INST_A = "11111111-1111-4111-8111-111111111111";
const INST_B = "22222222-2222-4222-8222-222222222222";
const BRANCH_A1 = "33333333-3333-4333-8333-333333333331";
const BRANCH_A2 = "33333333-3333-4333-8333-333333333332";
const COURSE_1 = "44444444-4444-4444-8444-444444444441";
const YEAR_1 = "55555555-5555-4555-8555-555555555551";
const BATCH_1 = "66666666-6666-4666-8666-666666666661";

const { mockRequireApiPermission, mockPrisma } = vi.hoisted(() => ({
  mockRequireApiPermission: vi.fn(),
  mockPrisma: {
    course: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    batch: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    branch: { findFirst: vi.fn() },
    academicYear: { findFirst: vi.fn() },
    student: { count: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/audit/logger", () => ({ recordAuditLog: vi.fn() }));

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

function makeGlobalAdminCtx(overrides: Partial<AuthContext> = {}): AuthContext {
  return {
    userId: "user-1",
    authUserId: "auth-1",
    email: "principal@inst-a.test",
    fullName: "Principal A",
    instituteId: INST_A,
    instituteName: "Institute A",
    instituteShortName: "InstA",
    defaultBranchId: BRANCH_A1,
    roles: ["INSTITUTE_ADMIN"],
    permissions: [
      PERMISSIONS.COURSES_VIEW,
      PERMISSIONS.COURSES_MANAGE,
      PERMISSIONS.BATCHES_VIEW,
      PERMISSIONS.BATCHES_MANAGE,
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

describe("Stage 4A Validation Schemas", () => {
  it("validates course creation and update payloads cleanly", () => {
    const valid = courseCreateSchema.safeParse({
      code: " upsc-gs-2027 ",
      title: "UPSC CSE Integrated Batch",
      vertical: "UPSC CSE",
      durationMonths: 12,
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.code).toBe("UPSC-GS-2027");
    }

    expect(
      courseCreateSchema.safeParse({
        code: "bad code!",
        title: "Valid Course",
        vertical: "UPSC CSE",
        durationMonths: 12,
      }).success
    ).toBe(false);

    expect(
      courseCreateSchema.safeParse({
        code: "PSC-2027",
        title: "State PSC",
        vertical: "UNKNOWN_EXAM",
        durationMonths: 12,
      }).success
    ).toBe(false);

    expect(
      courseCreateSchema.safeParse({
        code: "PSC-2027",
        title: "State PSC",
        vertical: "State PSC",
        durationMonths: 0,
      }).success
    ).toBe(false);

    expect(
      courseUpdateSchema.safeParse({
        courseId: COURSE_1,
        code: "PSC-2027",
        title: "State PSC Updated",
        vertical: "State PSC",
        durationMonths: 10,
        isActive: true,
      }).success
    ).toBe(true);
  });

  it("validates batch creation and update payloads including capacity and shift", () => {
    const valid = batchCreateSchema.safeParse({
      code: "blr-upsc-m1",
      name: "Bengaluru UPSC Morning Batch 01",
      branchId: BRANCH_A1,
      courseId: COURSE_1,
      academicYearId: YEAR_1,
      shift: "MORNING",
      maxCapacity: 60,
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.code).toBe("BLR-UPSC-M1");
    }

    expect(
      batchCreateSchema.safeParse({
        code: "BLR-M1",
        name: "Bad Capacity",
        branchId: BRANCH_A1,
        courseId: COURSE_1,
        academicYearId: YEAR_1,
        shift: "MORNING",
        maxCapacity: 501,
      }).success
    ).toBe(false);

    expect(
      batchCreateSchema.safeParse({
        code: "BLR-M1",
        name: "Bad Shift",
        branchId: BRANCH_A1,
        courseId: COURSE_1,
        academicYearId: YEAR_1,
        shift: "MIDNIGHT",
        maxCapacity: 40,
      }).success
    ).toBe(false);

    expect(
      batchUpdateSchema.safeParse({
        batchId: BATCH_1,
        code: "BLR-M1",
        name: "Updated Batch",
        branchId: BRANCH_A1,
        courseId: COURSE_1,
        academicYearId: YEAR_1,
        shift: "WEEKEND",
        maxCapacity: 80,
        isActive: true,
      }).success
    ).toBe(true);
  });
});

describe("Stage 4A Scope, Isolation & Business Integrity Policies", () => {
  it("enforces branch lock, portal active-only filter, and empty-role fail-closed behavior", () => {
    const branchManager = makeGlobalAdminCtx({
      roles: ["BRANCH_MANAGER"],
      isGlobalScope: false,
      allowedBranchIds: [BRANCH_A1],
    });

    const batchWhere = buildBatchWhereClause(branchManager, {
      branchId: BRANCH_A2,
      courseId: "not-a-uuid",
    });
    expect(batchWhere.instituteId).toBe(INST_A);
    expect(batchWhere.branchId).toEqual({ in: [BRANCH_A1] });
    expect(batchWhere.courseId).toBe(NIL_UUID);

    const studentWhere = buildCourseWhereClause(
      {
        instituteId: INST_A,
        isGlobalScope: false,
        allowedBranchIds: [BRANCH_A1],
        roles: ["STUDENT"],
        permissions: [PERMISSIONS.COURSES_VIEW],
      },
      { status: "ARCHIVED" }
    );
    expect(studentWhere.isActive).toBe(true);

    const emptyRolesCourse = buildCourseWhereClause(
      {
        instituteId: INST_A,
        isGlobalScope: false,
        allowedBranchIds: [BRANCH_A1],
        roles: [],
        permissions: [],
      },
      {}
    );
    expect(emptyRolesCourse.id).toBe(NIL_UUID);

    const emptyRolesBatch = buildBatchWhereClause(
      {
        instituteId: INST_A,
        isGlobalScope: false,
        allowedBranchIds: [BRANCH_A1],
        roles: [],
        permissions: [],
      },
      {}
    );
    expect(emptyRolesBatch.id).toBe(NIL_UUID);

    expect(parseCourseVerticalFilter("UPSC CSE")).toBe("UPSC CSE");
    expect(parseCourseVerticalFilter("INVALID")).toBeUndefined();
    expect(parseBatchShiftFilter("evening")).toBe("EVENING");
    expect(parseBatchShiftFilter("INVALID")).toBeUndefined();
    expect(parseActiveBooleanFilter("ARCHIVED")).toBe(false);
    expect(parseActiveBooleanFilter("ACTIVE")).toBe(true);
  });

  it("enforces archive safeguards, capacity bounds, date range, and active parent rules", () => {
    expect(
      evaluateCourseArchiveSafety({
        targetActive: false,
        activeBatchCount: 1,
        activeStudentCount: 0,
      }).allowed
    ).toBe(false);

    expect(
      evaluateCourseArchiveSafety({
        targetActive: false,
        activeBatchCount: 0,
        activeStudentCount: 2,
      }).allowed
    ).toBe(false);

    expect(
      evaluateCourseArchiveSafety({
        targetActive: false,
        activeBatchCount: 0,
        activeStudentCount: 0,
      }).allowed
    ).toBe(true);

    expect(
      evaluateBatchArchiveSafety({
        targetActive: false,
        activeStudentCount: 3,
      }).allowed
    ).toBe(false);

    expect(
      evaluateBatchCapacitySafety({
        maxCapacity: 25,
        currentActiveStudentCount: 30,
      }).allowed
    ).toBe(false);

    expect(
      validateBatchDateRange(
        new Date("2026-04-01T00:00:00Z"),
        new Date("2026-03-31T00:00:00Z")
      ).valid
    ).toBe(false);

    expect(
      evaluateBatchActivationSafety({
        branchIsActive: true,
        courseIsActive: false,
        academicYearIsActive: true,
        academicYearStartDate: new Date("2026-04-01T00:00:00Z"),
        academicYearEndDate: new Date("2027-03-31T00:00:00Z"),
      }).allowed
    ).toBe(false);
  });
});

describe("Stage 4A Server Actions: Authorization, Duplicates & Safeguards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("prevents duplicate course code creation and cross-institute course updates", async () => {
    mockRequireApiPermission.mockResolvedValue(makeGlobalAdminCtx());
    mockPrisma.$transaction.mockImplementationOnce(
      async (cb: (tx: typeof mockPrisma) => Promise<unknown>) => {
        const tx = {
          ...mockPrisma,
          course: {
            findFirst: vi.fn().mockResolvedValue({ id: COURSE_1 }),
            create: vi.fn(),
          },
        };
        return cb(tx as unknown as typeof mockPrisma);
      }
    );

    const { createCourseAction, updateCourseAction } = await import(
      "@/app/erp/courses/actions"
    );
    const fd = new FormData();
    fd.set("code", "UPSC-GS-2027");
    fd.set("title", "Duplicate Course");
    fd.set("vertical", "UPSC CSE");
    fd.set("durationMonths", "12");

    const dupRes = await createCourseAction({ ok: false }, fd);
    expect(dupRes.ok).toBe(false);
    expect(dupRes.message).toMatch(/already exists/i);

    // Cross-institute update rejected
    mockPrisma.$transaction.mockImplementationOnce(
      async (cb: (tx: typeof mockPrisma) => Promise<unknown>) => {
        const tx = {
          ...mockPrisma,
          course: {
            findUnique: vi
              .fn()
              .mockResolvedValue({
                id: COURSE_1,
                instituteId: INST_B,
                code: "EXT-1",
                isActive: true,
              }),
            update: vi.fn(),
          },
        };
        return cb(tx as unknown as typeof mockPrisma);
      }
    );

    const editFd = new FormData();
    editFd.set("courseId", COURSE_1);
    editFd.set("code", "EXT-1");
    editFd.set("title", "Foreign Course");
    editFd.set("vertical", "UPSC CSE");
    editFd.set("durationMonths", "12");
    editFd.set("isActive", "true");

    const crossRes = await updateCourseAction({ ok: false }, editFd);
    expect(crossRes.ok).toBe(false);
    expect(crossRes.message).toMatch(/not found/i);
  });

  it("blocks archiving courses or batches with active dependencies", async () => {
    mockRequireApiPermission.mockResolvedValue(makeGlobalAdminCtx());
    mockPrisma.$transaction.mockImplementationOnce(
      async (cb: (tx: typeof mockPrisma) => Promise<unknown>) => {
        const tx = {
          ...mockPrisma,
          course: {
            findUnique: vi.fn().mockResolvedValue({
              id: COURSE_1,
              instituteId: INST_A,
              code: "UPSC-GS-2027",
              isActive: true,
            }),
            update: vi.fn(),
          },
          batch: { count: vi.fn().mockResolvedValue(2) },
          student: { count: vi.fn().mockResolvedValue(0) },
        };
        return cb(tx as unknown as typeof mockPrisma);
      }
    );

    const { toggleCourseArchiveAction } = await import(
      "@/app/erp/courses/actions"
    );
    const courseArchRes = await toggleCourseArchiveAction(COURSE_1, false);
    expect(courseArchRes.ok).toBe(false);
    expect(courseArchRes.message).toMatch(/2 active batch/i);

    mockPrisma.$transaction.mockImplementationOnce(
      async (cb: (tx: typeof mockPrisma) => Promise<unknown>) => {
        const tx = {
          ...mockPrisma,
          batch: {
            findUnique: vi.fn().mockResolvedValue({
              id: BATCH_1,
              instituteId: INST_A,
              branchId: BRANCH_A1,
              courseId: COURSE_1,
              code: "BLR-UPSC-M1",
              isActive: true,
              branch: { isActive: true },
              course: { isActive: true },
              academicYear: {
                isActive: true,
                startDate: new Date("2026-04-01T00:00:00Z"),
                endDate: new Date("2027-03-31T00:00:00Z"),
              },
            }),
            update: vi.fn(),
          },
          student: { count: vi.fn().mockResolvedValue(4) },
        };
        return cb(tx as unknown as typeof mockPrisma);
      }
    );

    const { toggleBatchArchiveAction } = await import(
      "@/app/erp/batches/actions"
    );
    const batchArchRes = await toggleBatchArchiveAction(BATCH_1, false);
    expect(batchArchRes.ok).toBe(false);
    expect(batchArchRes.message).toMatch(/4 active student/i);
  });

  it("blocks batch creation under archived courses, unauthorized branches, and duplicate codes", async () => {
    const branchMgr = makeGlobalAdminCtx({
      roles: ["BRANCH_MANAGER"],
      isGlobalScope: false,
      allowedBranchIds: [BRANCH_A1],
    });
    mockRequireApiPermission.mockResolvedValue(branchMgr);

    const { createBatchAction, updateBatchAction } = await import(
      "@/app/erp/batches/actions"
    );

    // Unauthorized branch
    const fdCrossBranch = new FormData();
    fdCrossBranch.set("code", "DEL-UPSC-M1");
    fdCrossBranch.set("name", "Delhi Batch");
    fdCrossBranch.set("branchId", BRANCH_A2);
    fdCrossBranch.set("courseId", COURSE_1);
    fdCrossBranch.set("academicYearId", YEAR_1);
    fdCrossBranch.set("shift", "MORNING");
    fdCrossBranch.set("maxCapacity", "40");

    const crossBranchRes = await createBatchAction({ ok: false }, fdCrossBranch);
    expect(crossBranchRes.ok).toBe(false);
    expect(crossBranchRes.message).toMatch(/forbidden/i);

    // Archived parent course
    mockPrisma.$transaction.mockImplementationOnce(
      async (cb: (tx: typeof mockPrisma) => Promise<unknown>) => {
        const tx = {
          ...mockPrisma,
          batch: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn() },
          branch: { findFirst: vi.fn().mockResolvedValue({ id: BRANCH_A1, isActive: true }) },
          course: { findFirst: vi.fn().mockResolvedValue({ id: COURSE_1, isActive: false }) },
          academicYear: {
            findFirst: vi.fn().mockResolvedValue({
              id: YEAR_1,
              isActive: true,
              startDate: new Date("2026-04-01T00:00:00Z"),
              endDate: new Date("2027-03-31T00:00:00Z"),
            }),
          },
        };
        return cb(tx as unknown as typeof mockPrisma);
      }
    );

    const fdArchivedCourse = new FormData();
    fdArchivedCourse.set("code", "BLR-UPSC-M9");
    fdArchivedCourse.set("name", "Archived Course Batch");
    fdArchivedCourse.set("branchId", BRANCH_A1);
    fdArchivedCourse.set("courseId", COURSE_1);
    fdArchivedCourse.set("academicYearId", YEAR_1);
    fdArchivedCourse.set("shift", "MORNING");
    fdArchivedCourse.set("maxCapacity", "40");

    const archivedRes = await createBatchAction({ ok: false }, fdArchivedCourse);
    expect(archivedRes.ok).toBe(false);
    expect(archivedRes.message).toMatch(/archived or inactive course/i);

    // Reducing batch capacity below active enrolled count
    mockPrisma.$transaction.mockImplementationOnce(
      async (cb: (tx: typeof mockPrisma) => Promise<unknown>) => {
        const tx = {
          ...mockPrisma,
          batch: {
            findUnique: vi.fn().mockResolvedValue({
              id: BATCH_1,
              instituteId: INST_A,
              branchId: BRANCH_A1,
              courseId: COURSE_1,
              code: "BLR-UPSC-M1",
              isActive: true,
            }),
            findFirst: vi.fn().mockResolvedValue(null),
            update: vi.fn(),
          },
          branch: { findFirst: vi.fn().mockResolvedValue({ id: BRANCH_A1, isActive: true }) },
          course: { findFirst: vi.fn().mockResolvedValue({ id: COURSE_1, isActive: true }) },
          academicYear: {
            findFirst: vi.fn().mockResolvedValue({
              id: YEAR_1,
              isActive: true,
              startDate: new Date("2026-04-01T00:00:00Z"),
              endDate: new Date("2027-03-31T00:00:00Z"),
            }),
          },
          student: { count: vi.fn().mockResolvedValue(35) },
        };
        return cb(tx as unknown as typeof mockPrisma);
      }
    );

    const fdCap = new FormData();
    fdCap.set("batchId", BATCH_1);
    fdCap.set("code", "BLR-UPSC-M1");
    fdCap.set("name", "Reduced Cap");
    fdCap.set("branchId", BRANCH_A1);
    fdCap.set("courseId", COURSE_1);
    fdCap.set("academicYearId", YEAR_1);
    fdCap.set("shift", "MORNING");
    fdCap.set("maxCapacity", "20");
    fdCap.set("isActive", "true");

    const capRes = await updateBatchAction({ ok: false }, fdCap);
    expect(capRes.ok).toBe(false);
    expect(capRes.message).toMatch(/35 active student/i);
  });

  it("denies non-authorized roles from invoking course or batch mutations", async () => {
    mockRequireApiPermission.mockResolvedValue({
      ...makeGlobalAdminCtx(),
      roles: ["STUDENT"],
      permissions: [PERMISSIONS.COURSES_MANAGE, PERMISSIONS.BATCHES_MANAGE],
    });

    const { createCourseAction } = await import("@/app/erp/courses/actions");
    const { createBatchAction } = await import("@/app/erp/batches/actions");

    const cFd = new FormData();
    cFd.set("code", "TEST-1");
    cFd.set("title", "Blocked");
    cFd.set("vertical", "UPSC CSE");
    cFd.set("durationMonths", "6");

    const cRes = await createCourseAction({ ok: false }, cFd);
    expect(cRes.ok).toBe(false);
    expect(cRes.message).toMatch(/forbidden/i);

    const bFd = new FormData();
    bFd.set("code", "BATCH-1");
    bFd.set("name", "Blocked");
    bFd.set("branchId", BRANCH_A1);
    bFd.set("courseId", COURSE_1);
    bFd.set("academicYearId", YEAR_1);
    bFd.set("shift", "MORNING");
    bFd.set("maxCapacity", "30");

    const bRes = await createBatchAction({ ok: false }, bFd);
    expect(bRes.ok).toBe(false);
    expect(bRes.message).toMatch(/forbidden/i);
  });
});
