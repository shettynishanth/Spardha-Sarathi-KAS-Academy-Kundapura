import { describe, expect, it, vi, beforeEach } from "vitest";
import { PERMISSIONS } from "../permissions";
import {
  canAccessBranch,
  canAccessStudentDocuments,
  canAccessStudentRecord,
  hasNonPortalPermission,
  resolveInstituteRoleAssignments,
  type AuthContext,
} from "../scope";
import {
  buildStudentWhereClause,
  resolveStudentProfileAccessMode,
} from "../../services/student-scope";
import {
  evaluateGuardianUpsertSafety,
  isSafeInstituteStoragePath,
  isSameOriginPostRequest,
  resolveSafeRecoveryOrigin,
  sanitizeDisplayFileName,
  validateRoleAssignmentScope,
} from "../../services/security-policies";
import { generateNextSequenceCode } from "../../sequences";
import {
  DomainError,
  formatActionError,
} from "../../db/status";
import {
  isValidUuid,
  NIL_UUID,
  parseEmploymentStatusFilter,
  parseStaffTypeFilter,
  sanitizeUuidFilter,
  validateOptionalUuidParam,
} from "../../validations/ids";

const INST_A = "11111111-1111-4111-8111-111111111111";
const INST_B = "22222222-2222-4222-8222-222222222222";
const BRANCH_A1 = "33333333-3333-4333-8333-333333333331";
const BRANCH_A2 = "33333333-3333-4333-8333-333333333332";
const BRANCH_B1 = "44444444-4444-4444-8444-444444444441";
const STU_WARD = "55555555-5555-4555-8555-555555555551";
const STU_OTHER = "55555555-5555-4555-8555-555555555552";
const USER_1 = "66666666-6666-4666-8666-666666666661";
const USER_2 = "66666666-6666-4666-8666-666666666662";

const {
  mockRequireApiPermission,
  mockBanUser,
  mockCreateAuthUser,
  mockDeleteAuthUser,
  mockPrisma,
} = vi.hoisted(() => ({
  mockRequireApiPermission: vi.fn(),
  mockBanUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
  mockCreateAuthUser: vi.fn(),
  mockDeleteAuthUser: vi.fn(),
  mockPrisma: {
    role: { findUnique: vi.fn(), count: vi.fn() },
    permission: { count: vi.fn() },
    user: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn(), findFirst: vi.fn(), count: vi.fn() },
    userRoleAssignment: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      count: vi.fn(),
    },
    branch: { findFirst: vi.fn(), count: vi.fn() },
    academicYear: { findFirst: vi.fn(), count: vi.fn() },
    course: { findFirst: vi.fn(), count: vi.fn() },
    batch: { findUnique: vi.fn(), findFirst: vi.fn(), count: vi.fn() },
    student: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    studentStatusHistory: { create: vi.fn() },
    guardian: { findUnique: vi.fn() },
    staff: { findUnique: vi.fn(), update: vi.fn() },
    staffStatusHistory: { create: vi.fn() },
    faculty: { findUnique: vi.fn() },
    documentRecord: { findUnique: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/audit/logger", () => ({ recordAuditLog: vi.fn() }));

vi.mock("@/lib/auth/session", async () => {
  return {
    AuthorizationError: class AuthorizationError extends Error {
      statusCode = 403;
    },
    requireApiPermission: (...args: unknown[]) => mockRequireApiPermission(...args),
    requireAuth: vi.fn(),
  };
});

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    auth: {
      admin: {
        updateUserById: mockBanUser,
        createUser: mockCreateAuthUser,
        deleteUser: mockDeleteAuthUser,
      },
    },
  }),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: mockPrisma,
}));

function makeAdminCtx(overrides: Partial<AuthContext> = {}): AuthContext {
  return {
    userId: USER_1,
    authUserId: USER_2,
    email: "admin@inst-a.test",
    fullName: "Admin A",
    instituteId: INST_A,
    instituteName: "Institute A",
    instituteShortName: "InstA",
    defaultBranchId: BRANCH_A1,
    roles: ["INSTITUTE_ADMIN"],
    permissions: [
      PERMISSIONS.USERS_MANAGE,
      PERMISSIONS.STUDENTS_VIEW,
      PERMISSIONS.STUDENTS_MANAGE,
      PERMISSIONS.GUARDIANS_MANAGE,
      PERMISSIONS.STAFF_MANAGE,
      PERMISSIONS.FACULTY_MANAGE,
      PERMISSIONS.DOCUMENTS_ARCHIVE,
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

describe("Phase 1: Cross-Institute Privilege Escalation Prevention", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("ignores foreign-institute role assignments during session role resolution", () => {
    const resolved = resolveInstituteRoleAssignments(
      [
        {
          instituteId: INST_A,
          branchId: BRANCH_A1,
          isActive: true,
          role: {
            code: "ADMISSION_STAFF",
            permissions: [
              { permission: { code: PERMISSIONS.STUDENTS_VIEW } },
              { permission: { code: PERMISSIONS.STUDENTS_MANAGE } },
            ],
          },
        },
        {
          instituteId: INST_B,
          branchId: null,
          isActive: true,
          role: {
            code: "INSTITUTE_ADMIN",
            permissions: [
              { permission: { code: PERMISSIONS.USERS_MANAGE } },
              { permission: { code: PERMISSIONS.AUDIT_VIEW } },
            ],
          },
        },
      ],
      INST_A
    );

    expect(resolved.roles).toEqual(["ADMISSION_STAFF"]);
    expect(resolved.permissions).not.toContain(PERMISSIONS.USERS_MANAGE);
    expect(resolved.permissions).not.toContain(PERMISSIONS.AUDIT_VIEW);
    expect(resolved.isGlobalScope).toBe(false);
    expect(resolved.branchIds).toEqual([BRANCH_A1]);

    // Revoked / inactive assignments leave zero active roles
    const revokedOnly = resolveInstituteRoleAssignments(
      [
        {
          instituteId: INST_A,
          branchId: BRANCH_A1,
          isActive: false,
          role: {
            code: "STUDENT",
            permissions: [{ permission: { code: PERMISSIONS.STUDENTS_VIEW } }],
          },
        },
      ],
      INST_A
    );
    expect(revokedOnly.hasActiveAssignments).toBe(false);
    expect(revokedOnly.roles).toEqual([]);
  });

  it("denies role provisioning when email belongs to a user in a different institute", async () => {
    mockRequireApiPermission.mockResolvedValue(makeAdminCtx());
    mockPrisma.branch.findFirst.mockResolvedValue({ id: BRANCH_A1, code: "BLR" });
    mockPrisma.role.findUnique.mockResolvedValue({ id: "role-1", code: "ACCOUNTANT", name: "Accountant" });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: USER_2,
      instituteId: INST_B,
      email: "user@inst-b.test",
      status: "ACTIVE",
    });

    const { provisionUserRoleAction } = await import("@/app/erp/actions");
    const fd = new FormData();
    fd.set("email", "user@inst-b.test");
    fd.set("fullName", "Foreign User");
    fd.set("roleCode", "ACCOUNTANT");
    fd.set("branchId", BRANCH_A1);

    const res = await provisionUserRoleAction({ ok: false }, fd);
    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/different institute/i);
    expect(mockPrisma.userRoleAssignment.create).not.toHaveBeenCalled();
  });

  it("denies cross-institute student record and document access", () => {
    const staffCtx = makeAdminCtx({ instituteId: INST_A });
    expect(
      canAccessStudentRecord(
        staffCtx,
        { instituteId: INST_B, branchId: BRANCH_B1, studentId: STU_OTHER },
        INST_A
      )
    ).toBe(false);
    expect(
      canAccessStudentDocuments(
        { ...staffCtx, permissions: [PERMISSIONS.DOCUMENTS_VIEW] },
        { instituteId: INST_B, branchId: BRANCH_B1, studentId: STU_OTHER },
        INST_A
      )
    ).toBe(false);
  });
});

describe("Phase 2: Multi-Role Isolation, Guardian Takeover, FK Checks, Revocation & Sanitization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("prevents FACULTY+PARENT from viewing unrelated branch student KYC/documents", () => {
    const dualCtx: AuthContext = {
      userId: USER_1,
      authUserId: USER_2,
      email: "faculty.parent@inst-a.test",
      fullName: "Dual User",
      instituteId: INST_A,
      instituteName: "Institute A",
      instituteShortName: "InstA",
      defaultBranchId: BRANCH_A1,
      roles: ["FACULTY", "PARENT"],
      permissions: [
        PERMISSIONS.STUDENTS_VIEW,
        PERMISSIONS.FACULTY_VIEW,
        PERMISSIONS.DOCUMENTS_VIEW,
        PERMISSIONS.GUARDIANS_VIEW,
      ],
      isGlobalScope: false,
      allowedBranchIds: [BRANCH_A1],
      studentId: null,
      staffId: null,
      facultyId: null,
      guardianId: "guard-1",
      wardStudentIds: [STU_WARD],
    };

    expect(hasNonPortalPermission(dualCtx, PERMISSIONS.DOCUMENTS_VIEW)).toBe(false);
    expect(hasNonPortalPermission(dualCtx, PERMISSIONS.GUARDIANS_VIEW)).toBe(false);

    // Denied on unrelated branch student documents
    expect(
      canAccessStudentDocuments(
        dualCtx,
        { instituteId: INST_A, branchId: BRANCH_A1, studentId: STU_OTHER },
        INST_A
      )
    ).toBe(false);

    // Allowed on own linked ward documents
    expect(
      canAccessStudentDocuments(
        dualCtx,
        { instituteId: INST_A, branchId: BRANCH_A1, studentId: STU_WARD },
        INST_A
      )
    ).toBe(true);

    // Directory/export and unrelated profiles stay ACADEMIC_LIMITED
    expect(resolveStudentProfileAccessMode(dualCtx)).toBe("ACADEMIC_LIMITED");
    expect(resolveStudentProfileAccessMode(dualCtx, STU_OTHER)).toBe(
      "ACADEMIC_LIMITED"
    );
    expect(resolveStudentProfileAccessMode(dualCtx, STU_WARD)).toBe("FULL");
  });

  it("prevents ACCOUNTANT+PARENT from exporting full student PII across branch", () => {
    const dualCtx = {
      roles: ["ACCOUNTANT" as const, "PARENT" as const],
      studentId: null,
      wardStudentIds: [STU_WARD],
    };
    expect(resolveStudentProfileAccessMode(dualCtx)).toBe("FINANCIAL_LIMITED");
    expect(resolveStudentProfileAccessMode(dualCtx, STU_OTHER)).toBe(
      "FINANCIAL_LIMITED"
    );
    expect(resolveStudentProfileAccessMode(dualCtx, STU_WARD)).toBe("FULL");
  });

  it("blocks guardian phone upsert portal takeover across branches or existing linked users", () => {
    const crossBranchPortalAttempt = evaluateGuardianUpsertSafety({
      existingGuardian: {
        id: "g-1",
        userId: null,
        wards: [{ branchId: BRANCH_A2, deletedAt: null }],
      },
      actor: { isGlobalScope: false, allowedBranchIds: [BRANCH_A1] },
      createParentPortalAccount: true,
      candidateParentUserId: null,
    });
    expect(crossBranchPortalAttempt.allowed).toBe(false);

    const overwriteLinkedUser = evaluateGuardianUpsertSafety({
      existingGuardian: {
        id: "g-1",
        userId: USER_1,
        wards: [{ branchId: BRANCH_A1, deletedAt: null }],
      },
      actor: { isGlobalScope: true, allowedBranchIds: [BRANCH_A1] },
      createParentPortalAccount: true,
      candidateParentUserId: USER_2,
    });
    expect(overwriteLinkedUser.allowed).toBe(false);

    const sameBranchSiblingLinkNoOverwrite = evaluateGuardianUpsertSafety({
      existingGuardian: {
        id: "g-1",
        userId: null,
        wards: [{ branchId: BRANCH_A2, deletedAt: null }],
      },
      actor: { isGlobalScope: false, allowedBranchIds: [BRANCH_A1] },
      createParentPortalAccount: false,
      candidateParentUserId: null,
    });
    expect(sameBranchSiblingLinkNoOverwrite.allowed).toBe(true);
    expect(sameBranchSiblingLinkNoOverwrite.preserveExistingDetails).toBe(true);
  });

  it("rejects foreign branch/academicYear/course/batch references in admitStudentAction", async () => {
    mockRequireApiPermission.mockResolvedValue(makeAdminCtx());
    mockPrisma.branch.findFirst.mockResolvedValue({ id: BRANCH_A1, code: "BLR" });
    mockPrisma.academicYear.findFirst.mockResolvedValue(null);

    const { admitStudentAction } = await import("@/app/erp/students/actions");
    const fd = new FormData();
    fd.set("fullName", "Test Student");
    fd.set("email", "student@inst-a.test");
    fd.set("phone", "9876543210");
    fd.set("address", "12 MG Road");
    fd.set("city", "Bengaluru");
    fd.set("state", "Karnataka");
    fd.set("pincode", "560001");
    fd.set("branchId", BRANCH_A1);
    fd.set("academicYearId", INST_B); // foreign academic year
    fd.set("admissionDate", "2026-11-29");
    fd.set("guardianFullName", "Guardian Name");
    fd.set("guardianRelationship", "FATHER");
    fd.set("guardianPhone", "9876543211");

    const res = await admitStudentAction({ ok: false }, fd);
    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/academic year/i);
    expect(mockCreateAuthUser).not.toHaveBeenCalled();
  });

  it("rejects invalid UUIDs at server action boundaries before hitting Prisma", async () => {
    mockRequireApiPermission.mockResolvedValue(makeAdminCtx());
    const {
      unlinkGuardianAction,
      archiveDocumentAction,
    } = await import("@/app/erp/students/actions");
    const { assignFacultyBatchAction } = await import("@/app/erp/faculty/actions");

    expect((await unlinkGuardianAction("bad-uuid", STU_WARD)).ok).toBe(false);
    expect((await archiveDocumentAction("not-a-uuid")).ok).toBe(false);

    const fd = new FormData();
    fd.set("facultyId", "bad");
    fd.set("batchId", STU_WARD);
    expect((await assignFacultyBatchAction({ ok: false }, fd)).ok).toBe(false);

    expect(mockPrisma.student.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.faculty.findUnique).not.toHaveBeenCalled();
  });

  it("suspends orphaned user on student SUSPENDED status while preserving active roles if dual-profile", async () => {
    mockRequireApiPermission.mockResolvedValue(makeAdminCtx());
    mockPrisma.student.findUnique.mockResolvedValue({
      id: STU_WARD,
      userId: USER_2,
      instituteId: INST_A,
      branchId: BRANCH_A1,
      academicStatus: "ACTIVE",
      deletedAt: null,
    });

    // Case 1: Orphaned student user -> suspend user + ban auth account
    mockPrisma.$transaction.mockImplementationOnce(async (cb: (tx: typeof mockPrisma) => Promise<unknown>) => {
      const tx = {
        ...mockPrisma,
        student: { update: vi.fn() },
        studentStatusHistory: { create: vi.fn() },
        userRoleAssignment: {
          findFirst: vi.fn().mockResolvedValue(null),
          updateMany: vi.fn(),
          count: vi.fn().mockResolvedValue(0),
        },
        user: {
          update: vi.fn().mockResolvedValue({ authUserId: "auth-student-1" }),
        },
      };
      return cb(tx as unknown as typeof mockPrisma);
    });

    const { changeStudentStatusAction } = await import("@/app/erp/students/actions");
    const fd1 = new FormData();
    fd1.set("studentId", STU_WARD);
    fd1.set("newStatus", "SUSPENDED");
    fd1.set("reason", "Disciplinary suspension");

    const res1 = await changeStudentStatusAction({ ok: false }, fd1);
    expect(res1.ok).toBe(true);
    expect(mockBanUser).toHaveBeenCalledWith("auth-student-1", {
      ban_duration: "876000h",
    });

    vi.clearAllMocks();
    mockRequireApiPermission.mockResolvedValue(makeAdminCtx());
    mockPrisma.staff.findUnique.mockResolvedValue({
      id: "staff-1",
      userId: USER_2,
      instituteId: INST_A,
      branchId: BRANCH_A1,
      status: "ACTIVE",
      deletedAt: null,
    });
    mockPrisma.branch.findFirst.mockResolvedValue({ id: BRANCH_A1, code: "BLR" });

    // Case 2: Terminated staff who also holds active PARENT role -> preserve User ACTIVE
    const userFindFirstMock = vi.fn().mockResolvedValue(null);
    const userUpdateMock = vi.fn();
    mockPrisma.$transaction.mockImplementationOnce(async (cb: (tx: typeof mockPrisma) => Promise<unknown>) => {
      const tx = {
        ...mockPrisma,
        user: {
          findFirst: userFindFirstMock,
          update: userUpdateMock,
        },
        staff: { update: vi.fn() },
        staffStatusHistory: { create: vi.fn() },
        userRoleAssignment: {
          findFirst: vi.fn().mockResolvedValue(null),
          updateMany: vi.fn(),
          count: vi.fn().mockResolvedValue(1), // still has active PARENT assignment
        },
      };
      return cb(tx as unknown as typeof mockPrisma);
    });

    const { updateStaffAction } = await import("@/app/erp/staff/actions");
    const fd2 = new FormData();
    fd2.set("staffId", STU_OTHER);
    fd2.set("fullName", "Resigned Parent Employee");
    fd2.set("phone", "9876543210");
    fd2.set("staffType", "ADMIN");
    fd2.set("department", "Ops");
    fd2.set("designation", "Coordinator");
    fd2.set("branchId", BRANCH_A1);
    fd2.set("employmentType", "FULL_TIME");
    fd2.set("status", "RESIGNED");

    const res2 = await updateStaffAction({ ok: false }, fd2);
    expect(res2.ok).toBe(true);
    expect(userFindFirstMock).toHaveBeenCalledTimes(1);
    expect(userUpdateMock).toHaveBeenCalledTimes(1);
    expect(userUpdateMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: "SUSPENDED" } })
    );
    expect(mockBanUser).not.toHaveBeenCalled();
  });

  it("sanitizes raw internal Prisma errors and surfaces only safe DomainErrors", () => {
    const rawPrismaErr = Object.assign(
      new Error("Unique constraint failed on the fields: (`auth_user_id`) in schema `public`"),
      { code: "P2002" }
    );
    const formatted = formatActionError(rawPrismaErr, "Operation failed.");
    expect(formatted).not.toContain("auth_user_id");
    expect(formatted).not.toContain("schema `public`");

    const unknownErr = new Error("postgres://user:secret@host/db connection failure detail");
    expect(formatActionError(unknownErr, "Safe fallback.")).toBe("Safe fallback.");

    expect(
      formatActionError(new DomainError("Explicit domain message."), "Safe fallback.")
    ).toBe("Explicit domain message.");
  });
});

describe("Phase 3: Hardening & Boundary Validators", () => {
  it("fails closed when role array is empty", () => {
    const where = buildStudentWhereClause(
      {
        instituteId: INST_A,
        isGlobalScope: false,
        allowedBranchIds: [BRANCH_A1],
        roles: [],
        studentId: STU_WARD,
        wardStudentIds: [STU_WARD],
      },
      {}
    );
    expect(where.id).toBe(NIL_UUID);
    expect(
      canAccessBranch(
        { isGlobalScope: true, allowedBranchIds: [BRANCH_A1], roles: [] },
        BRANCH_A1
      )
    ).toBe(false);
  });

  it("validates UUIDs, enum filters, and production password recovery origins safely", () => {
    expect(isValidUuid(BRANCH_A1)).toBe(true);
    expect(isValidUuid("not-a-uuid")).toBe(false);
    expect(sanitizeUuidFilter("ALL")).toBeUndefined();
    expect(sanitizeUuidFilter("bad")).toBe(NIL_UUID);
    expect(validateOptionalUuidParam(undefined, "branchId")).toEqual({
      ok: true,
      value: undefined,
    });
    expect(validateOptionalUuidParam(null, "branchId")).toEqual({
      ok: true,
      value: undefined,
    });
    expect(validateOptionalUuidParam("   ", "branchId")).toEqual({
      ok: true,
      value: undefined,
    });
    expect(validateOptionalUuidParam("ALL", "branchId")).toEqual({
      ok: true,
      value: undefined,
    });
    expect(validateOptionalUuidParam(` ${BRANCH_A1} `, "branchId")).toEqual({
      ok: true,
      value: BRANCH_A1,
    });
    expect(validateOptionalUuidParam("bad", "branchId").ok).toBe(false);

    expect(parseEmploymentStatusFilter("ON_LEAVE")).toBe("ON_LEAVE");
    expect(parseEmploymentStatusFilter("DROP TABLE")).toBeUndefined();
    expect(parseStaffTypeFilter("ACCOUNTS")).toBe("ACCOUNTS");
    expect(parseStaffTypeFilter("INVALID")).toBeUndefined();

    expect(
      resolveSafeRecoveryOrigin({
        configuredAppUrl: undefined,
        requestHost: "evil.attacker.com",
        nodeEnv: "production",
      })
    ).toBeNull();

    expect(
      resolveSafeRecoveryOrigin({
        configuredAppUrl: "https://erp.academy.edu/path",
        requestHost: "evil.attacker.com",
        nodeEnv: "production",
      })
    ).toBe("https://erp.academy.edu");
  });

  it("enforces UUID validation, deleted-owner blocking, and multi-role KYC isolation in API routes", async () => {
    const dualCtx: AuthContext = makeAdminCtx({
      roles: ["FACULTY", "PARENT"],
      permissions: [
        PERMISSIONS.STUDENTS_VIEW,
        PERMISSIONS.DOCUMENTS_VIEW,
        PERMISSIONS.FACULTY_VIEW,
      ],
      isGlobalScope: false,
      allowedBranchIds: [BRANCH_A1],
      wardStudentIds: [STU_WARD],
    });
    mockRequireApiPermission.mockResolvedValue(dualCtx);

    const { GET: downloadDoc } = await import(
      "@/app/api/erp/documents/[id]/download/route"
    );

    const badUuidRes = await downloadDoc(
      new Request("http://localhost/api/erp/documents/not-a-uuid/download"),
      { params: Promise.resolve({ id: "not-a-uuid" }) }
    );
    expect(badUuidRes.status).toBe(400);
    expect(mockPrisma.documentRecord.findUnique).not.toHaveBeenCalled();

    // Deleted owner returns 404
    mockPrisma.documentRecord.findUnique.mockResolvedValueOnce({
      id: USER_1,
      instituteId: INST_A,
      branchId: BRANCH_A1,
      ownerType: "STUDENT",
      studentId: STU_WARD,
      facultyId: null,
      staffId: null,
      category: "IDENTITY_PROOF",
      fileName: "id.pdf",
      storageBucket: "private-institute-docs",
      storagePath: "p/id.pdf",
      status: "ACTIVE",
      student: { deletedAt: new Date() },
      faculty: null,
      staff: null,
    });
    const deletedRes = await downloadDoc(
      new Request(`http://localhost/api/erp/documents/${USER_1}/download`),
      { params: Promise.resolve({ id: USER_1 }) }
    );
    expect(deletedRes.status).toBe(404);

    // FACULTY+PARENT denied download of unrelated student's document in their branch
    mockPrisma.documentRecord.findUnique.mockResolvedValueOnce({
      id: USER_2,
      instituteId: INST_A,
      branchId: BRANCH_A1,
      ownerType: "STUDENT",
      studentId: STU_OTHER,
      facultyId: null,
      staffId: null,
      category: "IDENTITY_PROOF",
      fileName: "other-kyc.pdf",
      storageBucket: "private-institute-docs",
      storagePath: "p/other-kyc.pdf",
      status: "ACTIVE",
      student: { deletedAt: null },
      faculty: null,
      staff: null,
    });
    const forbiddenRes = await downloadDoc(
      new Request(`http://localhost/api/erp/documents/${USER_2}/download`),
      { params: Promise.resolve({ id: USER_2 }) }
    );
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.headers.get("cache-control")).toContain("no-store");

    // Export route rejects malformed UUID filter parameters with 400
    const { GET: exportStudents } = await import(
      "@/app/api/erp/students/export/route"
    );
    const badExportRes = await exportStudents(
      new Request("http://localhost/api/erp/students/export?courseId=invalid-id")
    );
    expect(badExportRes.status).toBe(400);
  });
});

describe("Pass 2: Tenant Health, Storage Hardening, Role Scope & Concurrency Integrity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("enforces role-scope consistency and rejects nullable-branch assignments for branch roles", async () => {
    expect(validateRoleAssignmentScope("INSTITUTE_ADMIN", null)).toEqual({ ok: true });
    expect(validateRoleAssignmentScope("INSTITUTE_ADMIN", BRANCH_A1).ok).toBe(false);
    expect(validateRoleAssignmentScope("BRANCH_MANAGER", null).ok).toBe(false);
    expect(validateRoleAssignmentScope("BRANCH_MANAGER", BRANCH_A1)).toEqual({ ok: true });

    mockRequireApiPermission.mockResolvedValue(makeAdminCtx());
    const { provisionUserRoleAction } = await import("@/app/erp/actions");
    const fd = new FormData();
    fd.set("email", "manager@inst-a.test");
    fd.set("fullName", "Branch Manager");
    fd.set("roleCode", "BRANCH_MANAGER");
    fd.set("branchId", "GLOBAL");

    const res = await provisionUserRoleAction({ ok: false }, fd);
    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/specific branch/i);
    expect(mockCreateAuthUser).not.toHaveBeenCalled();
  });

  it("rejects cross-origin POST uploads, unsafe storage paths, and sanitizes filenames", async () => {
    expect(
      isSameOriginPostRequest({
        originHeader: "https://evil.attacker.test",
        hostHeader: "erp.academy.edu",
      })
    ).toBe(false);

    expect(
      isSameOriginPostRequest({
        originHeader: "https://erp.academy.edu",
        hostHeader: "erp.academy.edu",
      })
    ).toBe(true);

    expect(sanitizeDisplayFileName("../../etc/passwd\r\n.pdf")).toBe("passwd.pdf");
    expect(isSafeInstituteStoragePath(`institutes/${INST_B}/file.pdf`, INST_A)).toBe(false);
    expect(isSafeInstituteStoragePath(`institutes/${INST_A}/../${INST_B}/file.pdf`, INST_A)).toBe(
      false
    );
    expect(
      isSafeInstituteStoragePath(
        `institutes/${INST_A}/branches/${BRANCH_A1}/student/${STU_WARD}/doc.pdf`,
        INST_A
      )
    ).toBe(true);

    mockRequireApiPermission.mockResolvedValue(makeAdminCtx());
    const { POST: uploadDoc } = await import("@/app/api/erp/documents/upload/route");
    const crossOriginReq = new Request("https://erp.academy.edu/api/erp/documents/upload", {
      method: "POST",
      headers: {
        origin: "https://evil.attacker.test",
        host: "erp.academy.edu",
      },
    });
    const uploadRes = await uploadDoc(crossOriginReq);
    expect(uploadRes.status).toBe(403);
    expect(uploadRes.headers.get("cache-control")).toContain("no-store");

    // Download rejects corrupted/cross-institute storagePath with 403
    mockRequireApiPermission.mockResolvedValue(
      makeAdminCtx({ permissions: [PERMISSIONS.DOCUMENTS_VIEW, PERMISSIONS.STUDENTS_VIEW] })
    );
    mockPrisma.documentRecord.findUnique.mockResolvedValueOnce({
      id: USER_1,
      instituteId: INST_A,
      branchId: BRANCH_A1,
      ownerType: "STUDENT",
      studentId: STU_WARD,
      facultyId: null,
      staffId: null,
      category: "IDENTITY_PROOF",
      fileName: "doc.pdf",
      storageBucket: "private-institute-docs",
      storagePath: `institutes/${INST_B}/branches/${BRANCH_B1}/doc.pdf`,
      status: "ACTIVE",
      student: { deletedAt: null },
      faculty: null,
      staff: null,
    });
    const { GET: downloadDoc } = await import(
      "@/app/api/erp/documents/[id]/download/route"
    );
    const badPathRes = await downloadDoc(
      new Request(`http://localhost/api/erp/documents/${USER_1}/download`),
      { params: Promise.resolve({ id: USER_1 }) }
    );
    expect(badPathRes.status).toBe(403);
  });

  it("scopes /api/erp/health to SETTINGS_MANAGE and institute-only counts", async () => {
    mockRequireApiPermission.mockResolvedValue(makeAdminCtx());
    mockPrisma.$queryRaw
      .mockResolvedValueOnce([{ ok: 1 }])
      .mockResolvedValueOnce([
        { table_name: "institutes" },
        { table_name: "branches" },
        { table_name: "academic_years" },
        { table_name: "courses" },
        { table_name: "batches" },
        { table_name: "number_sequences" },
        { table_name: "users" },
        { table_name: "roles" },
        { table_name: "permissions" },
        { table_name: "role_permissions" },
        { table_name: "user_role_assignments" },
        { table_name: "staff" },
        { table_name: "staff_status_history" },
        { table_name: "faculty" },
        { table_name: "faculty_branch_assignments" },
        { table_name: "faculty_batch_assignments" },
        { table_name: "students" },
        { table_name: "student_enrollment_history" },
        { table_name: "student_status_history" },
        { table_name: "guardians" },
        { table_name: "student_guardians" },
        { table_name: "document_records" },
        { table_name: "audit_logs" },
        { table_name: "notifications" },
        { table_name: "attendance_sessions" },
        { table_name: "attendance_records" },
        { table_name: "attendance_correction_history" },
        { table_name: "examinations" },
        { table_name: "exam_subjects" },
        { table_name: "exam_registrations" },
        { table_name: "exam_marks" },
        { table_name: "exam_mark_correction_history" },
        { table_name: "exam_student_results" },
        { table_name: "exam_status_transition_history" },
      ])
      .mockResolvedValueOnce([
        { typname: "UserStatus" },
        { typname: "RoleCode" },
        { typname: "StaffType" },
        { typname: "EmploymentType" },
        { typname: "EmploymentStatus" },
        { typname: "StudentStatus" },
        { typname: "GuardianRelation" },
        { typname: "DocumentOwnerType" },
        { typname: "DocumentCategory" },
        { typname: "DocumentStatus" },
        { typname: "AttendanceStatus" },
        { typname: "ExamType" },
        { typname: "ExamResultStatus" },
        { typname: "ExamRegistrationStatus" },
        { typname: "ExamMarkStatus" },
        { typname: "ExamResultOutcome" },
      ]);
    mockPrisma.branch.count.mockResolvedValue(2);
    mockPrisma.academicYear.count.mockResolvedValue(1);
    mockPrisma.course.count.mockResolvedValue(5);
    mockPrisma.batch.count.mockResolvedValue(4);
    mockPrisma.user.count.mockResolvedValue(12);
    mockPrisma.role.count.mockResolvedValue(9);
    mockPrisma.permission.count.mockResolvedValue(39);

    const { GET: getErpHealth } = await import("@/app/api/erp/health/route");
    const res = await getErpHealth();
    const json = await res.json();

    expect(mockRequireApiPermission).toHaveBeenCalledWith(PERMISSIONS.SETTINGS_MANAGE);
    expect(mockPrisma.branch.count).toHaveBeenCalledWith({ where: { instituteId: INST_A } });
    expect(mockPrisma.user.count).toHaveBeenCalledWith({ where: { instituteId: INST_A } });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(json.data.counts).toBeUndefined();
    expect(json.data.instituteCounts.branches).toBe(2);
  });

  it("blocks already-archived document tampering and resigned faculty batch assignments", async () => {
    mockRequireApiPermission.mockResolvedValue(makeAdminCtx());
    mockPrisma.documentRecord.findUnique.mockResolvedValueOnce({
      id: USER_1,
      instituteId: INST_A,
      branchId: BRANCH_A1,
      ownerType: "STUDENT",
      studentId: STU_WARD,
      facultyId: null,
      staffId: null,
      category: "IDENTITY_PROOF",
      status: "ARCHIVED",
    });

    const { archiveDocumentAction } = await import("@/app/erp/students/actions");
    const archiveRes = await archiveDocumentAction(USER_1);
    expect(archiveRes.ok).toBe(false);
    expect(archiveRes.message).toMatch(/already archived/i);

    mockPrisma.faculty.findUnique.mockResolvedValueOnce({
      id: USER_1,
      instituteId: INST_A,
      branchId: BRANCH_A1,
      staff: { deletedAt: null, status: "RESIGNED" },
    });
    mockPrisma.batch.findUnique.mockResolvedValueOnce({
      id: USER_2,
      instituteId: INST_A,
      branchId: BRANCH_A1,
      name: "GS Morning",
      isActive: true,
    });

    const { assignFacultyBatchAction } = await import("@/app/erp/faculty/actions");
    const fd = new FormData();
    fd.set("facultyId", USER_1);
    fd.set("batchId", USER_2);
    const assignRes = await assignFacultyBatchAction({ ok: false }, fd);
    expect(assignRes.ok).toBe(false);
    expect(assignRes.message).toMatch(/separated or terminated/i);
  });

  it("generates atomic sequential codes via PostgreSQL conflict-safe SQL and rejects placeholder admin keys", async () => {
    const fakeTx = {
      $queryRaw: vi.fn().mockResolvedValueOnce([{ last_value: 7 }]),
    };
    const code = await generateNextSequenceCode(
      fakeTx as unknown as Parameters<typeof generateNextSequenceCode>[0],
      {
        instituteId: INST_A,
        scopeKey: "ADM:2027:DEL",
        prefix: "ADM-2027-DEL",
        padLength: 4,
      }
    );
    expect(code).toBe("ADM-2027-DEL-0007");
    expect(fakeTx.$queryRaw).toHaveBeenCalledTimes(1);

    const actualAdmin = await vi.importActual<
      typeof import("@/lib/supabase/admin")
    >("@/lib/supabase/admin");
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    try {
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "YOUR_SUPABASE_SERVICE_ROLE_KEY";
      expect(() => actualAdmin.createSupabaseAdminClient()).toThrowError(
        DomainError
      );
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
    }
  });
});
