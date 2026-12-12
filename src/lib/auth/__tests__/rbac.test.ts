import { describe, expect, it } from "vitest";
import {
  PERMISSIONS,
  ROLE_CODES,
  ROLE_DEFINITIONS,
  sanitizeRedirectPath,
} from "../permissions";
import {
  buildBranchScopeFilter,
  canAccessStudentRecord,
  hasPermissionInContext,
} from "../scope";
import {
  assignUserRoleSchema,
  createAcademicYearSchema,
  createBranchSchema,
  resetPasswordSchema,
} from "../../validations/erp";

describe("RBAC Role Definitions & Least Privilege", () => {
  it("defines all 9 canonical roles", () => {
    expect(ROLE_DEFINITIONS.map((r) => r.code).sort()).toEqual(
      [...ROLE_CODES].sort()
    );
  });

  it("restricts Student and Parent from administrative/mutation permissions", () => {
    const student = ROLE_DEFINITIONS.find((r) => r.code === "STUDENT")!;
    const parent = ROLE_DEFINITIONS.find((r) => r.code === "PARENT")!;

    for (const role of [student, parent]) {
      expect(role.permissions).not.toContain(PERMISSIONS.STUDENTS_MANAGE);
      expect(role.permissions).not.toContain(PERMISSIONS.FEES_COLLECT);
      expect(role.permissions).not.toContain(PERMISSIONS.ATTENDANCE_MARK);
      expect(role.permissions).not.toContain(PERMISSIONS.USERS_MANAGE);
      expect(role.permissions).not.toContain(PERMISSIONS.BRANCHES_MANAGE);
      expect(role.permissions).not.toContain(PERMISSIONS.AUDIT_VIEW);
    }
  });

  it("scopes Accountant to finance/reports without attendance or user management", () => {
    const accountant = ROLE_DEFINITIONS.find((r) => r.code === "ACCOUNTANT")!;
    expect(accountant.permissions).toContain(PERMISSIONS.FEES_VIEW);
    expect(accountant.permissions).toContain(PERMISSIONS.FEES_COLLECT);
    expect(accountant.permissions).toContain(PERMISSIONS.REPORTS_VIEW);
    expect(accountant.permissions).not.toContain(PERMISSIONS.ATTENDANCE_MARK);
    expect(accountant.permissions).not.toContain(PERMISSIONS.USERS_MANAGE);
  });

  it("grants Super Admin override in permission context check", () => {
    expect(
      hasPermissionInContext(
        { roles: ["SUPER_ADMIN"], permissions: [] },
        PERMISSIONS.BRANCHES_MANAGE
      )
    ).toBe(true);
  });
});

describe("Branch & Record Scope Enforcement", () => {
  it("locks branch-scoped roles to their assigned branches regardless of requested branchId", () => {
    const filter = buildBranchScopeFilter(
      {
        instituteId: "inst-1",
        isGlobalScope: false,
        allowedBranchIds: ["branch-blr"],
        roles: ["BRANCH_MANAGER"],
      },
      "branch-del-unauthorized"
    );

    expect(filter).toEqual({
      instituteId: "inst-1",
      branchId: { in: ["branch-blr"] },
    });
  });

  it("allows global roles to view all branches or filter to a specific branch", () => {
    const allFilter = buildBranchScopeFilter(
      {
        instituteId: "inst-1",
        isGlobalScope: true,
        allowedBranchIds: [],
        roles: ["INSTITUTE_ADMIN"],
      },
      "ALL"
    );
    expect(allFilter).toEqual({ instituteId: "inst-1" });

    const specificFilter = buildBranchScopeFilter(
      {
        instituteId: "inst-1",
        isGlobalScope: true,
        allowedBranchIds: [],
        roles: ["PRINCIPAL"],
      },
      "branch-del"
    );
    expect(specificFilter).toEqual({
      instituteId: "inst-1",
      branchId: "branch-del",
    });

    const superAdminDefault = buildBranchScopeFilter({
      instituteId: "inst-1",
      isGlobalScope: true,
      allowedBranchIds: ["branch-blr"],
      roles: ["SUPER_ADMIN"],
    });
    expect(superAdminDefault).toEqual({ instituteId: "inst-1" });

    const superAdminFiltered = buildBranchScopeFilter(
      {
        instituteId: "inst-1",
        isGlobalScope: true,
        allowedBranchIds: ["branch-blr"],
        roles: ["SUPER_ADMIN"],
      },
      "branch-hyd"
    );
    expect(superAdminFiltered).toEqual({
      instituteId: "inst-1",
      branchId: "branch-hyd",
    });
  });

  it("enforces self-only access for Students and ward-only access for Parents", () => {
    expect(
      canAccessStudentRecord(
        {
          roles: ["STUDENT"],
          isGlobalScope: false,
          allowedBranchIds: ["b1"],
          studentId: "stu-1",
          wardStudentIds: [],
        },
        { instituteId: "inst-1", branchId: "b1", studentId: "stu-2" },
        "inst-1"
      )
    ).toBe(false);

    expect(
      canAccessStudentRecord(
        {
          roles: ["PARENT"],
          isGlobalScope: false,
          allowedBranchIds: ["b1"],
          studentId: null,
          wardStudentIds: ["stu-ward"],
        },
        { instituteId: "inst-1", branchId: "b1", studentId: "stu-ward" },
        "inst-1"
      )
    ).toBe(true);
  });
});

describe("Auth Redirect & Input Validation Guards", () => {
  it("prevents open redirects in sanitizeRedirectPath", () => {
    expect(sanitizeRedirectPath("//evil.example")).toBe("/erp/dashboard");
    expect(sanitizeRedirectPath("https://evil.example")).toBe("/erp/dashboard");
    expect(sanitizeRedirectPath("/erp/settings")).toBe("/erp/settings");
  });

  it("validates branch, academic year, role, and password reset schemas", () => {
    expect(
      createBranchSchema.safeParse({
        code: "BLR-MAIN",
        name: "Bengaluru HQ",
        city: "Bengaluru",
        state: "Karnataka",
      }).success
    ).toBe(true);

    expect(
      createAcademicYearSchema.safeParse({
        code: "2026-27",
        name: "Session 2026-27",
        startDate: "2026-04-01",
        endDate: "2026-03-31",
      }).success
    ).toBe(false);

    expect(
      assignUserRoleSchema.safeParse({
        email: "admin@example.com",
        fullName: "Admin User",
        roleCode: "INSTITUTE_ADMIN",
      }).success
    ).toBe(true);

    expect(
      resetPasswordSchema.safeParse({
        password: "StrongPassword123!",
        confirmPassword: "MismatchPassword",
      }).success
    ).toBe(false);
  });
});
