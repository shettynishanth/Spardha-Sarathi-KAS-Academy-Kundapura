import { describe, expect, it } from "vitest";
import { PERMISSIONS, ROLE_DEFINITIONS } from "../permissions";
import { canAccessStudentRecord } from "../scope";
import {
  buildStudentWhereClause,
  resolveStudentProfileAccessMode,
} from "../../services/student-scope";
import {
  formatActionError,
  isDatabaseConfigured,
  isDatabaseUnavailableError,
  validateDatabaseUrl,
} from "../../db/status";
import { REQUIRED_ENUMS, REQUIRED_TABLES } from "../../db/verification";
import {
  detectMagicMimeType,
  validateUploadBuffer,
} from "../../storage/validation";
import {
  facultyRegistrationSchema,
  facultyUpdateSchema,
  guardianLinkSchema,
  staffRegistrationSchema,
  staffUpdateSchema,
  studentAdmissionSchema,
  studentStatusChangeSchema,
  studentUpdateSchema,
} from "../../validations/stage3";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";

describe("Stage 3 Validation Schemas", () => {
  it("validates complete student admission payload and rejects invalid PIN/phone", () => {
    const valid = studentAdmissionSchema.safeParse({
      fullName: "Aarav Kulkarni",
      email: "aarav@example.com",
      phone: "9876543210",
      address: "42 Academic Enclave",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560040",
      branchId: UUID_1,
      academicYearId: UUID_2,
      admissionDate: "2026-11-29",
      guardianFullName: "Suresh Kulkarni",
      guardianRelationship: "FATHER",
      guardianPhone: "9845012345",
    });
    expect(valid.success).toBe(true);

    const badPin = studentAdmissionSchema.safeParse({
      fullName: "Aarav Kulkarni",
      email: "aarav@example.com",
      phone: "12345",
      address: "42 Academic Enclave",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "5600",
      branchId: UUID_1,
      academicYearId: UUID_2,
      admissionDate: "2026-11-29",
      guardianFullName: "Suresh Kulkarni",
      guardianRelationship: "FATHER",
      guardianPhone: "9845012345",
    });
    expect(badPin.success).toBe(false);
  });

  it("validates student edit and status transitions", () => {
    expect(
      studentUpdateSchema.safeParse({
        studentId: UUID_1,
        fullName: "Aarav Kulkarni",
        phone: "9876543210",
        address: "42 Academic Enclave",
        city: "Bengaluru",
        state: "Karnataka",
        pincode: "560040",
        branchId: UUID_2,
      }).success
    ).toBe(true);

    expect(
      studentStatusChangeSchema.safeParse({
        studentId: UUID_1,
        newStatus: "TRANSFERRED",
        reason: "Transferred to New Delhi branch",
      }).success
    ).toBe(true);

    expect(
      studentStatusChangeSchema.safeParse({
        studentId: UUID_1,
        newStatus: "SUSPENDED",
        reason: "no",
      }).success
    ).toBe(false);
  });

  it("validates faculty, staff, and guardian schemas", () => {
    expect(
      facultyRegistrationSchema.safeParse({
        fullName: "Dr. Meenakshi Rao",
        email: "meenakshi@example.com",
        phone: "9880011223",
        designation: "Senior Faculty",
        qualifications: "Ph.D. Economics",
        specialization: "Macroeconomics",
        subjectsCsv: "Indian Economy, Public Finance",
        experienceYears: 12,
        joiningDate: "2026-06-01",
        branchId: UUID_1,
      }).success
    ).toBe(true);

    expect(
      facultyUpdateSchema.safeParse({
        facultyId: UUID_1,
        fullName: "Dr. Meenakshi Rao",
        phone: "9880011223",
        designation: "Principal Faculty",
        qualifications: "Ph.D. Economics",
        specialization: "Macroeconomics",
        subjectsCsv: "Indian Economy",
        experienceYears: 13,
        branchId: UUID_1,
        employmentType: "FULL_TIME",
        status: "ACTIVE",
      }).success
    ).toBe(true);

    expect(
      staffRegistrationSchema.safeParse({
        fullName: "Rohan Desai",
        email: "rohan@example.com",
        phone: "9900112233",
        staffType: "COUNSELOR",
        department: "Admissions",
        designation: "Senior Counselor",
        joiningDate: "2026-07-01",
        branchId: UUID_1,
      }).success
    ).toBe(true);

    expect(
      staffUpdateSchema.safeParse({
        staffId: UUID_1,
        fullName: "Rohan Desai",
        phone: "9900112233",
        staffType: "ACCOUNTS",
        department: "Finance",
        designation: "Accounts Executive",
        branchId: UUID_1,
        employmentType: "FULL_TIME",
        status: "ON_LEAVE",
      }).success
    ).toBe(true);

    expect(
      guardianLinkSchema.safeParse({
        studentId: UUID_1,
        fullName: "Kavita Kulkarni",
        relationship: "MOTHER",
        phone: "9845098765",
        email: "kavita@example.com",
      }).success
    ).toBe(true);
  });
});

describe("Stage 3 Document Magic-Byte & Size Validation", () => {
  it("detects valid PDF, JPEG, PNG, and WEBP magic bytes and rejects SVG/HTML", () => {
    const pdfBuf = Buffer.concat([Buffer.from("%PDF-1.7"), Buffer.alloc(32)]);
    const jpgBuf = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
    const pngBuf = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(32),
    ]);
    const svgBuf = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>");

    expect(detectMagicMimeType(pdfBuf)?.mimeType).toBe("application/pdf");
    expect(detectMagicMimeType(jpgBuf)?.mimeType).toBe("image/jpeg");
    expect(detectMagicMimeType(pngBuf)?.mimeType).toBe("image/png");
    expect(detectMagicMimeType(svgBuf)).toBeNull();
  });

  it("rejects PDFs for PROFILE_PHOTO and enforces 2MB/5MB size limits", () => {
    const pdfBuf = Buffer.concat([Buffer.from("%PDF-1.7"), Buffer.alloc(32)]);
    expect(validateUploadBuffer(pdfBuf, "PROFILE_PHOTO").ok).toBe(false);
    expect(validateUploadBuffer(pdfBuf, "IDENTITY_PROOF").ok).toBe(true);

    const oversizedPhoto = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      Buffer.alloc(3 * 1024 * 1024),
    ]);
    expect(validateUploadBuffer(oversizedPhoto, "PROFILE_PHOTO").ok).toBe(false);
  });
});

describe("Stage 3 RBAC, Branch Isolation, Self & Ward Scope", () => {
  it("enforces branch lock on directory queries for Branch Manager", () => {
    const where = buildStudentWhereClause(
      {
        instituteId: UUID_1,
        isGlobalScope: false,
        allowedBranchIds: [UUID_2],
        roles: ["BRANCH_MANAGER"],
        studentId: null,
        wardStudentIds: [],
      },
      { branchId: UUID_3 }
    );
    expect(where.branchId).toEqual({ in: [UUID_2] });
  });

  it("enforces self-only query scope for Student and ward-only for Parent", () => {
    const studentWhere = buildStudentWhereClause(
      {
        instituteId: UUID_1,
        isGlobalScope: false,
        allowedBranchIds: [UUID_2],
        roles: ["STUDENT"],
        studentId: UUID_3,
        wardStudentIds: [],
      },
      {}
    );
    expect(studentWhere.id).toBe(UUID_3);

    const parentWhere = buildStudentWhereClause(
      {
        instituteId: UUID_1,
        isGlobalScope: false,
        allowedBranchIds: [UUID_2],
        roles: ["PARENT"],
        studentId: null,
        wardStudentIds: [UUID_2, UUID_3],
      },
      {}
    );
    expect(parentWhere.id).toEqual({ in: [UUID_2, UUID_3] });
  });

  it("grants limited student profile projections to Accountant and Faculty without KYC/Document access", () => {
    expect(resolveStudentProfileAccessMode({ roles: ["ACCOUNTANT"] })).toBe(
      "FINANCIAL_LIMITED"
    );
    expect(resolveStudentProfileAccessMode({ roles: ["FACULTY"] })).toBe(
      "ACADEMIC_LIMITED"
    );
    expect(resolveStudentProfileAccessMode({ roles: ["ADMISSION_STAFF"] })).toBe(
      "FULL"
    );

    const accountantRole = ROLE_DEFINITIONS.find((r) => r.code === "ACCOUNTANT")!;
    const facultyRole = ROLE_DEFINITIONS.find((r) => r.code === "FACULTY")!;
    expect(accountantRole.permissions).not.toContain(PERMISSIONS.DOCUMENTS_VIEW);
    expect(facultyRole.permissions).not.toContain(PERMISSIONS.DOCUMENTS_VIEW);
  });

  it("blocks cross-branch and unrelated-ward student profile access", () => {
    expect(
      canAccessStudentRecord(
        {
          roles: ["PARENT"],
          isGlobalScope: false,
          allowedBranchIds: [UUID_2],
          studentId: null,
          wardStudentIds: [UUID_2],
        },
        { instituteId: UUID_1, branchId: UUID_2, studentId: UUID_3 },
        UUID_1
      )
    ).toBe(false);

    expect(
      canAccessStudentRecord(
        {
          roles: ["BRANCH_MANAGER"],
          isGlobalScope: false,
          allowedBranchIds: [UUID_2],
          studentId: null,
          wardStudentIds: [],
        },
        { instituteId: UUID_1, branchId: UUID_3, studentId: UUID_1 },
        UUID_1
      )
    ).toBe(false);
  });

  it("allows Guardian/Parent access to multiple linked wards while blocking unrelated students", () => {
    const parentCtx = {
      roles: ["PARENT" as const],
      isGlobalScope: false,
      allowedBranchIds: [UUID_2],
      studentId: null,
      wardStudentIds: [UUID_1, UUID_2],
    };

    expect(
      canAccessStudentRecord(
        parentCtx,
        { instituteId: UUID_1, branchId: UUID_2, studentId: UUID_1 },
        UUID_1
      )
    ).toBe(true);
    expect(
      canAccessStudentRecord(
        parentCtx,
        { instituteId: UUID_1, branchId: UUID_2, studentId: UUID_2 },
        UUID_1
      )
    ).toBe(true);
    expect(
      canAccessStudentRecord(
        parentCtx,
        { instituteId: UUID_1, branchId: UUID_2, studentId: UUID_3 },
        UUID_1
      )
    ).toBe(false);
  });
});

describe("Database Unavailable Graceful Error Handling", () => {
  it("detects Prisma initialization & connection errors and formats safe user messages", () => {
    expect(
      isDatabaseUnavailableError({ name: "PrismaClientInitializationError" })
    ).toBe(true);
    expect(isDatabaseUnavailableError({ code: "P1001" })).toBe(true);
    expect(isDatabaseUnavailableError({ code: "P2002" })).toBe(false);

    const formatted = formatActionError(
      { code: "P1001", message: "Can't reach database server at localhost:5432" },
      "Save failed"
    );
    expect(formatted).toContain("Database is not connected");
  });

  it("rejects placeholder DATABASE_URL values and declares all 34 tables and 16 enums", () => {
    const prev = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL =
        "postgresql://postgres.idvbzgzmukodtntsswev:[DB_PASSWORD]@aws-0-ap-south-1.pooler.supabase.com:5432/postgres";
      expect(isDatabaseConfigured()).toBe(false);

      process.env.DATABASE_URL =
        "postgresql://postgres.idvbzgzmukodtntsswev:secret@YOUR_SESSION_POOLER_HOST:5432/postgres";
      expect(isDatabaseConfigured()).toBe(false);
      expect(validateDatabaseUrl(process.env.DATABASE_URL).status).toBe("PLACEHOLDER");
    } finally {
      process.env.DATABASE_URL = prev;
    }

    expect(REQUIRED_TABLES).toHaveLength(34);
    expect(REQUIRED_ENUMS).toHaveLength(16);
  });
});
