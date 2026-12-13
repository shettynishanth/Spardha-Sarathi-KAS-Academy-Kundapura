import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "../permissions";
import type { AuthContext } from "../scope";
import { NIL_UUID } from "../../validations/ids";
import {
  examinationCreateSchema,
  examinationToggleActiveSchema,
  examinationUpdateSchema,
} from "../../validations/stage4d";
import {
  buildExaminationWhereClause,
  evaluateExaminationEditPolicy,
  resolveExaminationActorCapabilities,
} from "../../services/examination-scope";

const INST_A = "11111111-1111-4111-8111-111111111111";
const INST_B = "22222222-2222-4222-8222-222222222222";
const BRANCH_A1 = "33333333-3333-4333-8333-333333333331";
const BRANCH_A2 = "33333333-3333-4333-8333-333333333332";
const YEAR_A1 = "44444444-4444-4444-8444-444444444441";
const COURSE_A1 = "55555555-5555-4555-8555-555555555551";
const BATCH_A1 = "66666666-6666-4666-8666-666666666661";
const EXAM_A1 = "77777777-7777-4777-8777-777777777771";
const USER_ADMIN = "88888888-8888-4888-8888-888888888881";
const USER_OTHER = "88888888-8888-4888-8888-888888888889";
const STU_1 = "99999999-9999-4999-8999-999999999991";

const { mockRequireApiPermission, mockRecordAuditLog, mockPrisma } = vi.hoisted(() => ({
  mockRequireApiPermission: vi.fn(),
  mockRecordAuditLog: vi.fn(),
  mockPrisma: {
    branch: { findUnique: vi.fn(), findMany: vi.fn() },
    academicYear: { findUnique: vi.fn(), findMany: vi.fn() },
    course: { findUnique: vi.fn(), findMany: vi.fn() },
    batch: { findUnique: vi.fn(), findMany: vi.fn() },
    examination: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    examRegistration: { findFirst: vi.fn() },
    auditLog: { findMany: vi.fn() },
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

type MockTxCallback = (tx: Record<string, unknown>) => Promise<unknown>;

function makeCtx(overrides: Partial<AuthContext> = {}): AuthContext {
  return {
    userId: USER_ADMIN,
    authUserId: "auth-admin",
    email: "principal@inst-a.test",
    fullName: "Principal A",
    instituteId: INST_A,
    instituteName: "Institute A",
    instituteShortName: "InstA",
    defaultBranchId: BRANCH_A1,
    roles: ["INSTITUTE_ADMIN"],
    permissions: [
      PERMISSIONS.EXAMINATIONS_VIEW,
      PERMISSIONS.EXAMINATIONS_MANAGE,
      PERMISSIONS.AUDIT_VIEW,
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

function buildValidExamFormData(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const base: Record<string, string> = {
    code: "upsc-mock-2027-01",
    name: "UPSC CSE Prelims Mock Test 01",
    examType: "MOCK_TEST",
    description: "GS Paper I + CSAT foundational assessment.",
    branchId: BRANCH_A1,
    academicYearId: YEAR_A1,
    courseId: COURSE_A1,
    batchId: BATCH_A1,
    startDate: "2027-02-10",
    endDate: "2027-02-12",
    registrationDeadline: "2027-02-08",
    isActive: "true",
    ...overrides,
  };
  for (const [k, v] of Object.entries(base)) {
    fd.set(k, v);
  }
  return fd;
}

describe("Stage 4D Phase 3 — Validation Schemas", () => {
  it("normalizes exam code and optional fields on valid payload", () => {
    const parsed = examinationCreateSchema.safeParse({
      code: "  upsc-gs-01 ",
      name: "  UPSC GS Paper I ",
      examType: "MOCK_TEST",
      description: "   ",
      branchId: BRANCH_A1,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      batchId: "",
      startDate: "2027-02-10",
      endDate: "2027-02-12",
      registrationDeadline: "",
      isActive: true,
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.code).toBe("UPSC-GS-01");
      expect(parsed.data.name).toBe("UPSC GS Paper I");
      expect(parsed.data.batchId).toBeUndefined();
      expect(parsed.data.description).toBeUndefined();
      expect(parsed.data.registrationDeadline).toBeUndefined();
    }
  });

  it("rejects invalid dates, endDate before startDate, and deadline after endDate", () => {
    expect(
      examinationCreateSchema.safeParse({
        code: "TEST-01",
        name: "Invalid Calendar Test",
        examType: "WEEKLY_TEST",
        branchId: BRANCH_A1,
        academicYearId: YEAR_A1,
        courseId: COURSE_A1,
        startDate: "2027-02-30",
        endDate: "2027-03-01",
      }).success
    ).toBe(false);

    const badEnd = examinationCreateSchema.safeParse({
      code: "TEST-02",
      name: "Reversed Dates Test",
      examType: "WEEKLY_TEST",
      branchId: BRANCH_A1,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      startDate: "2027-03-10",
      endDate: "2027-03-05",
    });
    expect(badEnd.success).toBe(false);

    const lateDeadline = examinationCreateSchema.safeParse({
      code: "TEST-03",
      name: "Late Registration Deadline",
      examType: "WEEKLY_TEST",
      branchId: BRANCH_A1,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      startDate: "2027-03-10",
      endDate: "2027-03-12",
      registrationDeadline: "2027-03-13",
    });
    expect(lateDeadline.success).toBe(false);

    expect(
      examinationUpdateSchema.safeParse({
        examinationId: "not-a-uuid",
        code: "TEST-04",
        name: "Bad UUID",
        examType: "OTHER",
        branchId: BRANCH_A1,
        academicYearId: YEAR_A1,
        courseId: COURSE_A1,
        startDate: "2027-03-10",
        endDate: "2027-03-12",
      }).success
    ).toBe(false);

    expect(
      examinationToggleActiveSchema.safeParse({
        examinationId: "bad-id",
        isActive: false,
      }).success
    ).toBe(false);
  });
});

describe("Stage 4D Phase 3 — Scope, RBAC & Edit Policy", () => {
  it("enforces capabilities and isolates branch/portal/empty-role directory queries", () => {
    expect(
      resolveExaminationActorCapabilities(
        makeCtx({ roles: [], permissions: [] })
      )
    ).toEqual({
      canView: false,
      canManage: false,
      canRegisterStudents: false,
      isPortalOnlyView: false,
    });

    expect(
      resolveExaminationActorCapabilities(
        makeCtx({
          roles: ["FACULTY"],
          permissions: [
            PERMISSIONS.EXAMINATIONS_VIEW,
            PERMISSIONS.EXAMINATIONS_MARKS_ENTRY,
          ],
          isGlobalScope: false,
        })
      )
    ).toEqual({
      canView: true,
      canManage: false,
      canRegisterStudents: false,
      isPortalOnlyView: false,
    });

    expect(
      resolveExaminationActorCapabilities(
        makeCtx({
          roles: ["STUDENT"],
          permissions: [PERMISSIONS.EXAMINATIONS_VIEW],
          isGlobalScope: false,
          studentId: STU_1,
        })
      )
    ).toEqual({
      canView: true,
      canManage: false,
      canRegisterStudents: false,
      isPortalOnlyView: true,
    });

    // Empty roles fail closed
    expect(
      buildExaminationWhereClause(makeCtx({ roles: [], permissions: [] }), {})
    ).toEqual({ instituteId: INST_A, id: NIL_UUID });

    // Branch manager stays restricted to assigned branch even when requesting another branch
    const bmWhere = buildExaminationWhereClause(
      makeCtx({
        roles: ["BRANCH_MANAGER"],
        permissions: [PERMISSIONS.EXAMINATIONS_VIEW, PERMISSIONS.EXAMINATIONS_MANAGE],
        isGlobalScope: false,
        allowedBranchIds: [BRANCH_A1],
      }),
      { branchId: BRANCH_A2, search: "mock" }
    );
    expect(bmWhere.instituteId).toBe(INST_A);
    expect(bmWhere.branchId).toEqual({ in: [BRANCH_A1] });

    // Portal student sees only PUBLISHED active exams they are registered for
    const stuWhere = buildExaminationWhereClause(
      makeCtx({
        roles: ["STUDENT"],
        permissions: [PERMISSIONS.EXAMINATIONS_VIEW],
        isGlobalScope: false,
        studentId: STU_1,
      }),
      { status: "INACTIVE", resultStatus: "DRAFT" }
    );
    expect(stuWhere.isActive).toBe(true);
    expect(stuWhere.resultStatus).toBe("PUBLISHED");
    expect(stuWhere.registrations).toEqual({
      some: {
        instituteId: INST_A,
        studentId: { in: [STU_1] },
        status: "REGISTERED",
      },
    });
  });

  it("blocks edits on approved/published exams and locks hierarchy once subjects or registrations exist", () => {
    const publishedRes = evaluateExaminationEditPolicy({
      resultStatus: "PUBLISHED",
      subjectCount: 1,
      registrationCount: 10,
      current: {
        code: "EX-01",
        examType: "MOCK_TEST",
        branchId: BRANCH_A1,
        academicYearId: YEAR_A1,
        courseId: COURSE_A1,
        batchId: BATCH_A1,
        startDateIso: "2027-02-10",
        endDateIso: "2027-02-12",
      },
      next: {
        code: "EX-01",
        examType: "MOCK_TEST",
        branchId: BRANCH_A1,
        academicYearId: YEAR_A1,
        courseId: COURSE_A1,
        batchId: BATCH_A1,
        startDateIso: "2027-02-10",
        endDateIso: "2027-02-12",
      },
    });
    expect(publishedRes.allowed).toBe(false);

    const hierarchyChangeWithSubjects = evaluateExaminationEditPolicy({
      resultStatus: "DRAFT",
      subjectCount: 2,
      registrationCount: 0,
      current: {
        code: "EX-01",
        examType: "MOCK_TEST",
        branchId: BRANCH_A1,
        academicYearId: YEAR_A1,
        courseId: COURSE_A1,
        batchId: BATCH_A1,
        startDateIso: "2027-02-10",
        endDateIso: "2027-02-12",
      },
      next: {
        code: "EX-01",
        examType: "MOCK_TEST",
        branchId: BRANCH_A2,
        academicYearId: YEAR_A1,
        courseId: COURSE_A1,
        batchId: BATCH_A1,
        startDateIso: "2027-02-10",
        endDateIso: "2027-02-12",
      },
    });
    expect(hierarchyChangeWithSubjects.allowed).toBe(false);
  });
});

describe("Stage 4D Phase 3 — Server Actions & Multi-Tenant Isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("denies FACULTY, STUDENT, and unauthorized branch access cleanly", async () => {
    // Non-manager FACULTY blocked cleanly even if mocked permission check passed
    mockRequireApiPermission.mockResolvedValueOnce(
      makeCtx({
        roles: ["FACULTY"],
        permissions: [PERMISSIONS.EXAMINATIONS_VIEW],
        isGlobalScope: false,
      })
    );
    const {
      createExaminationAction,
      updateExaminationAction,
      toggleExaminationActiveAction,
    } = await import("@/app/erp/exams/actions");

    const facCreate = await createExaminationAction(
      { ok: false },
      buildValidExamFormData()
    );
    expect(facCreate.ok).toBe(false);
    expect(facCreate.message).toMatch(/forbidden/i);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();

    // Branch manager cannot create in unassigned branch BRANCH_A2
    mockRequireApiPermission.mockResolvedValueOnce(
      makeCtx({
        roles: ["BRANCH_MANAGER"],
        permissions: [
          PERMISSIONS.EXAMINATIONS_VIEW,
          PERMISSIONS.EXAMINATIONS_MANAGE,
        ],
        isGlobalScope: false,
        allowedBranchIds: [BRANCH_A1],
      })
    );
    mockPrisma.$transaction.mockImplementationOnce(async (cb: MockTxCallback) =>
      cb({
        branch: { findUnique: vi.fn() },
        academicYear: { findUnique: vi.fn() },
        course: { findUnique: vi.fn() },
        batch: { findUnique: vi.fn() },
        examination: { findFirst: vi.fn(), create: vi.fn() },
      })
    );

    const bmCrossBranch = await createExaminationAction(
      { ok: false },
      buildValidExamFormData({ branchId: BRANCH_A2 })
    );
    expect(bmCrossBranch.ok).toBe(false);
    expect(bmCrossBranch.message).toMatch(/access to the selected branch/i);

    // Branch manager cannot toggle exam belonging to BRANCH_A2
    mockRequireApiPermission.mockResolvedValueOnce(
      makeCtx({
        roles: ["BRANCH_MANAGER"],
        permissions: [
          PERMISSIONS.EXAMINATIONS_VIEW,
          PERMISSIONS.EXAMINATIONS_MANAGE,
        ],
        isGlobalScope: false,
        allowedBranchIds: [BRANCH_A1],
      })
    );
    mockPrisma.$transaction.mockImplementationOnce(async (cb: MockTxCallback) =>
      cb({
        examination: {
          findUnique: vi.fn().mockResolvedValue({
            id: EXAM_A1,
            instituteId: INST_A,
            branchId: BRANCH_A2,
            code: "EX-2",
            name: "Other Branch Exam",
            isActive: true,
            resultStatus: "DRAFT",
          }),
          update: vi.fn(),
        },
      })
    );
    const bmToggle = await toggleExaminationActiveAction(EXAM_A1, false);
    expect(bmToggle.ok).toBe(false);
    expect(bmToggle.message).toMatch(/access to this examination/i);

    // Cross-institute update rejected
    mockRequireApiPermission.mockResolvedValueOnce(makeCtx());
    mockPrisma.$transaction.mockImplementationOnce(async (cb: MockTxCallback) =>
      cb({
        examination: {
          findUnique: vi.fn().mockResolvedValue({
            id: EXAM_A1,
            instituteId: INST_B,
            branchId: BRANCH_A1,
            academicYearId: YEAR_A1,
            courseId: COURSE_A1,
            batchId: BATCH_A1,
            code: "EX-B",
            examType: "MOCK_TEST",
            startDate: new Date("2027-02-10T00:00:00.000Z"),
            endDate: new Date("2027-02-12T00:00:00.000Z"),
            isActive: true,
            resultStatus: "DRAFT",
            _count: { subjects: 0, registrations: 0 },
          }),
        },
      })
    );
    const crossInstUpdate = await updateExaminationAction(
      { ok: false },
      buildValidExamFormData({ examinationId: EXAM_A1 })
    );
    expect(crossInstUpdate.ok).toBe(false);
    expect(crossInstUpdate.message).toMatch(/not found/i);
  });

  it("ignores client instituteId/createdById, enforces duplicate codes, hierarchy match, and protects workflow fields", async () => {
    mockRequireApiPermission.mockResolvedValue(makeCtx());
    const {
      createExaminationAction,
      updateExaminationAction,
      toggleExaminationActiveAction,
    } = await import("@/app/erp/exams/actions");

    // 1. Rejects batch belonging to a different course
    mockPrisma.$transaction.mockImplementationOnce(async (cb: MockTxCallback) =>
      cb({
        branch: {
          findUnique: vi.fn().mockResolvedValue({
            id: BRANCH_A1,
            instituteId: INST_A,
            isActive: true,
          }),
        },
        academicYear: {
          findUnique: vi.fn().mockResolvedValue({
            id: YEAR_A1,
            instituteId: INST_A,
            isActive: true,
          }),
        },
        course: {
          findUnique: vi.fn().mockResolvedValue({
            id: COURSE_A1,
            instituteId: INST_A,
            isActive: true,
          }),
        },
        batch: {
          findUnique: vi.fn().mockResolvedValue({
            id: BATCH_A1,
            instituteId: INST_A,
            branchId: BRANCH_A1,
            academicYearId: YEAR_A1,
            courseId: "55555555-5555-4555-8555-555555555599",
            isActive: true,
          }),
        },
        examination: { findFirst: vi.fn(), create: vi.fn() },
      })
    );
    const badBatch = await createExaminationAction(
      { ok: false },
      buildValidExamFormData()
    );
    expect(badBatch.ok).toBe(false);
    expect(badBatch.message).toMatch(/does not belong/i);

    // 2. Rejects duplicate examination code within same institute
    mockPrisma.$transaction.mockImplementationOnce(async (cb: MockTxCallback) =>
      cb({
        branch: {
          findUnique: vi.fn().mockResolvedValue({
            id: BRANCH_A1,
            instituteId: INST_A,
            isActive: true,
          }),
        },
        academicYear: {
          findUnique: vi.fn().mockResolvedValue({
            id: YEAR_A1,
            instituteId: INST_A,
            isActive: true,
          }),
        },
        course: {
          findUnique: vi.fn().mockResolvedValue({
            id: COURSE_A1,
            instituteId: INST_A,
            isActive: true,
          }),
        },
        batch: {
          findUnique: vi.fn().mockResolvedValue({
            id: BATCH_A1,
            instituteId: INST_A,
            branchId: BRANCH_A1,
            academicYearId: YEAR_A1,
            courseId: COURSE_A1,
            isActive: true,
          }),
        },
        examination: {
          findFirst: vi.fn().mockResolvedValue({ id: EXAM_A1 }),
          create: vi.fn(),
        },
      })
    );
    const dupRes = await createExaminationAction(
      { ok: false },
      buildValidExamFormData()
    );
    expect(dupRes.ok).toBe(false);
    expect(dupRes.message).toMatch(/already exists/i);

    // 3. Create uses ctx.instituteId and ctx.userId even if formData tries to spoof them
    const createMock = vi.fn().mockResolvedValue({
      id: EXAM_A1,
      code: "UPSC-MOCK-2027-01",
      name: "UPSC CSE Prelims Mock Test 01",
      examType: "MOCK_TEST",
      branchId: BRANCH_A1,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      batchId: BATCH_A1,
      isActive: true,
      resultStatus: "DRAFT",
    });
    mockPrisma.$transaction.mockImplementationOnce(async (cb: MockTxCallback) =>
      cb({
        branch: {
          findUnique: vi.fn().mockResolvedValue({
            id: BRANCH_A1,
            instituteId: INST_A,
            isActive: true,
          }),
        },
        academicYear: {
          findUnique: vi.fn().mockResolvedValue({
            id: YEAR_A1,
            instituteId: INST_A,
            isActive: true,
          }),
        },
        course: {
          findUnique: vi.fn().mockResolvedValue({
            id: COURSE_A1,
            instituteId: INST_A,
            isActive: true,
          }),
        },
        batch: {
          findUnique: vi.fn().mockResolvedValue({
            id: BATCH_A1,
            instituteId: INST_A,
            branchId: BRANCH_A1,
            academicYearId: YEAR_A1,
            courseId: COURSE_A1,
            isActive: true,
          }),
        },
        examination: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: createMock,
        },
      })
    );
    const spoofedForm = buildValidExamFormData({
      instituteId: INST_B,
      createdById: USER_OTHER,
      resultStatus: "PUBLISHED",
    });
    const okCreate = await createExaminationAction({ ok: false }, spoofedForm);
    expect(okCreate.ok).toBe(true);
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          instituteId: INST_A,
          createdById: USER_ADMIN,
          resultStatus: "DRAFT",
        }),
      })
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "EXAMINATION_CREATED", entityId: EXAM_A1 })
    );

    // 4. Update preserves workflow/approval/publication columns untouched
    const updateMock = vi.fn().mockResolvedValue({
      id: EXAM_A1,
      code: "UPSC-MOCK-2027-01",
      name: "Updated Name",
      examType: "MOCK_TEST",
      branchId: BRANCH_A1,
      isActive: true,
      resultStatus: "DRAFT",
    });
    mockPrisma.$transaction.mockImplementationOnce(async (cb: MockTxCallback) =>
      cb({
        branch: {
          findUnique: vi.fn().mockResolvedValue({
            id: BRANCH_A1,
            instituteId: INST_A,
            isActive: true,
          }),
        },
        academicYear: {
          findUnique: vi.fn().mockResolvedValue({
            id: YEAR_A1,
            instituteId: INST_A,
            isActive: true,
          }),
        },
        course: {
          findUnique: vi.fn().mockResolvedValue({
            id: COURSE_A1,
            instituteId: INST_A,
            isActive: true,
          }),
        },
        batch: {
          findUnique: vi.fn().mockResolvedValue({
            id: BATCH_A1,
            instituteId: INST_A,
            branchId: BRANCH_A1,
            academicYearId: YEAR_A1,
            courseId: COURSE_A1,
            isActive: true,
          }),
        },
        examination: {
          findUnique: vi.fn().mockResolvedValue({
            id: EXAM_A1,
            instituteId: INST_A,
            branchId: BRANCH_A1,
            academicYearId: YEAR_A1,
            courseId: COURSE_A1,
            batchId: BATCH_A1,
            code: "UPSC-MOCK-2027-01",
            examType: "MOCK_TEST",
            startDate: new Date("2027-02-10T00:00:00.000Z"),
            endDate: new Date("2027-02-12T00:00:00.000Z"),
            isActive: true,
            resultStatus: "DRAFT",
            _count: { subjects: 0, registrations: 0 },
          }),
          findFirst: vi.fn().mockResolvedValue(null),
          update: updateMock,
        },
      })
    );
    const okUpdate = await updateExaminationAction(
      { ok: false },
      buildValidExamFormData({
        examinationId: EXAM_A1,
        name: "Updated Name",
        resultStatus: "PUBLISHED",
        approvedById: USER_OTHER,
      })
    );
    expect(okUpdate.ok).toBe(true);
    const passedUpdateData = updateMock.mock.calls[0]?.[0]?.data;
    expect(passedUpdateData).not.toHaveProperty("resultStatus");
    expect(passedUpdateData).not.toHaveProperty("approvedById");
    expect(passedUpdateData).not.toHaveProperty("publishedById");
    expect(passedUpdateData).not.toHaveProperty("createdById");

    // 5. Deactivation succeeds with audit log and never deletes
    const toggleUpdateMock = vi.fn().mockResolvedValue({
      id: EXAM_A1,
      code: "UPSC-MOCK-2027-01",
      name: "Updated Name",
      branchId: BRANCH_A1,
      isActive: false,
    });
    mockPrisma.$transaction.mockImplementationOnce(async (cb: MockTxCallback) =>
      cb({
        examination: {
          findUnique: vi.fn().mockResolvedValue({
            id: EXAM_A1,
            instituteId: INST_A,
            branchId: BRANCH_A1,
            code: "UPSC-MOCK-2027-01",
            name: "Updated Name",
            isActive: true,
            resultStatus: "DRAFT",
          }),
          update: toggleUpdateMock,
        },
      })
    );
    const toggled = await toggleExaminationActiveAction(EXAM_A1, false);
    expect(toggled.ok).toBe(true);
    expect(toggled.message).toMatch(/deactivated/i);
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EXAMINATION_DEACTIVATED",
        entityId: EXAM_A1,
      })
    );
  });
});

describe("Stage 4D Phase 3 — API Route Security", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("enforces UUID checks, branch isolation, CSRF origin check, and no-store headers in /api/erp/exams", async () => {
    mockRequireApiPermission.mockResolvedValue(
      makeCtx({
        roles: ["BRANCH_MANAGER"],
        permissions: [
          PERMISSIONS.EXAMINATIONS_VIEW,
          PERMISSIONS.EXAMINATIONS_MANAGE,
        ],
        isGlobalScope: false,
        allowedBranchIds: [BRANCH_A1],
      })
    );

    const { GET: listExams, POST: createExam } = await import(
      "@/app/api/erp/exams/route"
    );
    const { GET: getExam, PATCH: patchExam } = await import(
      "@/app/api/erp/exams/[id]/route"
    );

    // Invalid UUID query returns 400
    const badFilterRes = await listExams(
      new Request("https://erp.academy.edu/api/erp/exams?branchId=not-a-uuid")
    );
    expect(badFilterRes.status).toBe(400);
    expect(badFilterRes.headers.get("cache-control")).toContain("no-store");

    // Unauthorized branch filter returns 403
    const otherBranchRes = await listExams(
      new Request(`https://erp.academy.edu/api/erp/exams?branchId=${BRANCH_A2}`)
    );
    expect(otherBranchRes.status).toBe(403);

    // Cross-origin POST rejected with 403
    const crossOriginPost = await createExam(
      new Request("https://erp.academy.edu/api/erp/exams", {
        method: "POST",
        headers: {
          origin: "https://evil.attacker.test",
          host: "erp.academy.edu",
        },
      })
    );
    expect(crossOriginPost.status).toBe(403);

    // Invalid UUID on [id] returns 400
    const badIdRes = await getExam(
      new Request("https://erp.academy.edu/api/erp/exams/bad-uuid"),
      { params: Promise.resolve({ id: "bad-uuid" }) }
    );
    expect(badIdRes.status).toBe(400);

    // Cross-origin PATCH rejected with 403
    const crossOriginPatch = await patchExam(
      new Request(`https://erp.academy.edu/api/erp/exams/${EXAM_A1}`, {
        method: "PATCH",
        headers: {
          origin: "https://evil.attacker.test",
          host: "erp.academy.edu",
        },
      }),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(crossOriginPatch.status).toBe(403);
  });
});
