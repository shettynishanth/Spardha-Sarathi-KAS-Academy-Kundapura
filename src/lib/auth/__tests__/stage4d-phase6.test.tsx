import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/auth/permissions";
import type { AuthContext } from "@/lib/auth/scope";
import {
  evaluateApprovalSeparationOfDuties,
  evaluateApproveExaminationPolicy,
  evaluatePublishExaminationPolicy,
  evaluateRejectAtApprovalPolicy,
  evaluateReopenExaminationPolicy,
  resolveExamLifecycleCapabilities,
} from "@/lib/services/examination-lifecycle-scope";
import { ResultsApprovalActionBar } from "@/components/erp/exams/ResultsApprovalActionBar";
import { ExamStatusTransitionList } from "@/components/erp/exams/ExamStatusTransitionList";
import { PortalPublishedResultView } from "@/components/erp/exams/PortalPublishedResultView";
import { ExaminationDetailView } from "@/components/erp/exams/ExaminationDetailView";
import { StudentPublishedResultsPanel } from "@/components/erp/students/StudentPublishedResultsPanel";

const INST_A = "11111111-1111-4111-8111-111111111111";
const BRANCH_1 = "22222222-2222-4222-8222-222222222221";
const BRANCH_2 = "22222222-2222-4222-8222-222222222222";
const YEAR_1 = "33333333-3333-4333-8333-333333333331";
const COURSE_1 = "44444444-4444-4444-8444-444444444441";
const BATCH_1 = "55555555-5555-4555-8555-555555555551";
const EXAM_ID = "77777777-7777-4777-8777-777777777771";
const SUBJ_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const REG_1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const STU_1 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const STU_2 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
const USER_PRINCIPAL = "88888888-8888-4888-8888-888888888881";
const USER_FACULTY = "88888888-8888-4888-8888-888888888882";
const USER_ADMIN = "88888888-8888-4888-8888-888888888883";
const USER_CORRECTOR_HIST = "88888888-8888-4888-8888-888888888884";
const USER_PARENT = "88888888-8888-4888-8888-888888888885";

const { mockRequireApiPermission, mockPrisma } = vi.hoisted(() => ({
  mockRequireApiPermission: vi.fn(),
  mockPrisma: {
    examination: { findUnique: vi.fn() },
    examRegistration: { findFirst: vi.fn() },
    examStudentResult: { findMany: vi.fn(), count: vi.fn() },
    examMark: { findMany: vi.fn() },
    student: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: vi.fn().mockRejectedValue(new Error("No request context in unit test")),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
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
vi.mock("@/app/erp/exams/actions", () => ({
  toggleExaminationActiveAction: vi.fn(),
  calculateExaminationResultsAction: vi.fn(),
  approveExaminationResultsAction: vi.fn(),
  rejectExaminationResultsApprovalAction: vi.fn(),
  publishExaminationResultsAction: vi.fn(),
  reopenPublishedExaminationResultsAction: vi.fn(),
}));

function makeCtx(overrides: Partial<AuthContext> = {}): AuthContext {
  return {
    userId: USER_PRINCIPAL,
    authUserId: "auth-principal",
    email: "principal@takshashila.test",
    fullName: "Principal Rao",
    instituteId: INST_A,
    instituteName: "Takshashila",
    instituteShortName: "TIA",
    defaultBranchId: BRANCH_1,
    roles: ["PRINCIPAL"],
    permissions: [
      PERMISSIONS.EXAMINATIONS_VIEW,
      PERMISSIONS.EXAMINATIONS_RESULTS_REVIEW,
      PERMISSIONS.EXAMINATIONS_RESULTS_APPROVE,
      PERMISSIONS.EXAMINATIONS_RESULTS_PUBLISH,
      PERMISSIONS.EXAMINATIONS_REPORTS_VIEW,
    ],
    isGlobalScope: true,
    allowedBranchIds: [],
    studentId: null,
    staffId: null,
    facultyId: null,
    guardianId: null,
    wardStudentIds: [],
    ...overrides,
  };
}

const VALID_UNDER_REVIEW_META = {
  submittedById: USER_FACULTY,
  submittedAt: new Date("2027-03-14T10:00:00.000Z"),
  reviewedById: USER_PRINCIPAL,
  reviewedAt: new Date("2027-03-15T09:00:00.000Z"),
  approvedById: null,
  approvedAt: null,
  publishedById: null,
  publishedAt: null,
};

const VALID_APPROVED_META = {
  ...VALID_UNDER_REVIEW_META,
  approvedById: USER_PRINCIPAL,
  approvedAt: new Date("2027-03-16T10:00:00.000Z"),
};

const VALID_PUBLISHED_META = {
  ...VALID_APPROVED_META,
  publishedById: USER_PRINCIPAL,
  publishedAt: new Date("2027-03-17T10:00:00.000Z"),
};

describe("Stage 4D Phase 6: Separation of Duties & Lifecycle Policies", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks mark participants including SUPER_ADMIN/INSTITUTE_ADMIN & historical correctors while allowing reviewing Principal", () => {
    const evidence = {
      examinationSubmittedById: USER_FACULTY,
      markParticipations: [
        {
          enteredById: USER_FACULTY,
          submittedById: USER_FACULTY,
          lastCorrectedById: USER_ADMIN,
        },
      ],
      historicalCorrectionActorIds: [USER_CORRECTOR_HIST],
    };

    // 1. Principal who ran Start Review / Calculate Results (reviewedById) but zero mark edits -> ALLOWED
    const principalSod = evaluateApprovalSeparationOfDuties({
      actorUserId: USER_PRINCIPAL,
      evidence,
    });
    expect(principalSod.allowed).toBe(true);

    // 2. Faculty submitter/enterer -> BLOCKED
    const facultySod = evaluateApprovalSeparationOfDuties({
      actorUserId: USER_FACULTY,
      evidence,
    });
    expect(facultySod.allowed).toBe(false);
    expect(facultySod.reason).toMatch(/Separation of duties/i);

    // 3. SUPER_ADMIN / INSTITUTE_ADMIN who corrected a mark -> BLOCKED (no admin exemption)
    const adminSod = evaluateApprovalSeparationOfDuties({
      actorUserId: USER_ADMIN,
      evidence,
    });
    expect(adminSod.allowed).toBe(false);

    // 4. First corrector overwritten by second corrector (preserved via ExamMarkCorrectionHistory) -> BLOCKED
    const histSod = evaluateApprovalSeparationOfDuties({
      actorUserId: USER_CORRECTOR_HIST,
      evidence,
    });
    expect(histSod.allowed).toBe(false);

    const adminApprovePolicy = evaluateApproveExaminationPolicy({
      actorUserId: USER_ADMIN,
      resultStatus: "UNDER_REVIEW",
      isActive: true,
      capabilities: { canApproveResults: true },
      metadata: VALID_UNDER_REVIEW_META,
      calculationState: "CALCULATED_CURRENT",
      subjectCount: 1,
      activeRegistrationCount: 1,
      unexpectedOrphanResultCount: 0,
      hasIncompleteOrDraftMarks: false,
      sodEvidence: evidence,
    });
    expect(adminApprovePolicy.allowed).toBe(false);
    expect(adminApprovePolicy.sodBlocked).toBe(true);
  });

  it("enforces freshness, metadata consistency, mandatory reasons, and BRANCH_MANAGER denial", () => {
    const branchMgrCaps = resolveExamLifecycleCapabilities(
      makeCtx({
        roles: ["BRANCH_MANAGER"],
        permissions: [
          PERMISSIONS.EXAMINATIONS_VIEW,
          PERMISSIONS.EXAMINATIONS_RESULTS_REVIEW,
        ],
        isGlobalScope: false,
        allowedBranchIds: [BRANCH_1],
      })
    );
    expect(branchMgrCaps.canApproveResults).toBe(false);
    expect(branchMgrCaps.canPublishResults).toBe(false);

    // Stale results cannot be approved
    const staleApprove = evaluateApproveExaminationPolicy({
      actorUserId: USER_PRINCIPAL,
      resultStatus: "UNDER_REVIEW",
      isActive: true,
      capabilities: { canApproveResults: true },
      metadata: VALID_UNDER_REVIEW_META,
      calculationState: "STALE",
      subjectCount: 1,
      activeRegistrationCount: 1,
      unexpectedOrphanResultCount: 0,
      hasIncompleteOrDraftMarks: false,
      sodEvidence: {
        examinationSubmittedById: USER_FACULTY,
        markParticipations: [],
      },
    });
    expect(staleApprove.allowed).toBe(false);
    expect(staleApprove.reason).toMatch(/stale/i);

    // Publish requires prior approvedById/approvedAt metadata
    const invalidMetaPublish = evaluatePublishExaminationPolicy({
      resultStatus: "APPROVED",
      isActive: true,
      capabilities: { canPublishResults: true },
      metadata: VALID_UNDER_REVIEW_META, // missing approvedById/At!
      calculationState: "CALCULATED_CURRENT",
      subjectCount: 1,
      activeRegistrationCount: 1,
      unexpectedOrphanResultCount: 0,
      hasIncompleteOrDraftMarks: false,
    });
    expect(invalidMetaPublish.allowed).toBe(false);
    expect(invalidMetaPublish.reason).toMatch(/inconsistency/i);

    // Reject & Reopen require mandatory 3..300 char reason
    expect(
      evaluateRejectAtApprovalPolicy({
        resultStatus: "UNDER_REVIEW",
        isActive: true,
        capabilities: { canApproveResults: true },
        metadata: VALID_UNDER_REVIEW_META,
        reason: "no",
      }).allowed
    ).toBe(false);

    expect(
      evaluateReopenExaminationPolicy({
        resultStatus: "PUBLISHED",
        capabilities: { canPublishResults: true },
        metadata: VALID_PUBLISHED_META,
        reason: "  ",
      }).allowed
    ).toBe(false);
    expect(
      evaluateReopenExaminationPolicy({
        resultStatus: "PUBLISHED",
        capabilities: { canPublishResults: true },
        metadata: VALID_PUBLISHED_META,
        reason: "Re-checking Question 7 evaluation key mismatch.",
      }).allowed
    ).toBe(true);
  });
});

describe("Stage 4D Phase 6: Atomic Lifecycle Transactions & Portal Isolation", () => {
  const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_APP_URL = "https://erp.test";
  });

  afterEach(() => {
    if (originalAppUrl === undefined) {
      delete process.env.NEXT_PUBLIC_APP_URL;
    } else {
      process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
    }
  });

  function makeLifecycleTx(overrides: {
    resultStatus?: string;
    submittedById?: string | null;
    approvedById?: string | null;
    approvedAt?: Date | null;
    publishedById?: string | null;
    publishedAt?: Date | null;
    markEnteredById?: string;
  } = {}) {
    const queryRawCalls: unknown[] = [];
    const tx = {
      $queryRaw: vi.fn().mockImplementation((...args: unknown[]) => {
        queryRawCalls.push(args);
        const callIndex = queryRawCalls.length;
        if (callIndex === 1) {
          // lockExaminationLifecycleInTx
          return Promise.resolve([
            {
              id: EXAM_ID,
              institute_id: INST_A,
              branch_id: BRANCH_1,
              academic_year_id: YEAR_1,
              course_id: COURSE_1,
              batch_id: BATCH_1,
              code: "PRELIMS-2027",
              name: "UPSC Prelims Mock 2027",
              start_date: new Date("2027-03-10T00:00:00.000Z"),
              end_date: new Date("2027-03-12T00:00:00.000Z"),
              registration_deadline: null,
              is_active: true,
              result_status: overrides.resultStatus ?? "UNDER_REVIEW",
              submitted_by_id:
                overrides.submittedById !== undefined
                  ? overrides.submittedById
                  : USER_FACULTY,
              submitted_at: new Date("2027-03-14T10:00:00.000Z"),
              reviewed_by_id: USER_PRINCIPAL,
              reviewed_at: new Date("2027-03-15T09:00:00.000Z"),
              approved_by_id: overrides.approvedById ?? null,
              approved_at: overrides.approvedAt ?? null,
              published_by_id: overrides.publishedById ?? null,
              published_at: overrides.publishedAt ?? null,
              last_decision_reason: null,
            },
          ]);
        }
        if (callIndex === 2) {
          // locked exam_subjects
          return Promise.resolve([
            {
              id: SUBJ_1,
              subject_code: "GS1",
              subject_name: "GS Paper I",
              max_marks: "100.00",
              passing_marks: "35.00",
              display_order: 1,
            },
          ]);
        }
        if (callIndex === 3) {
          // locked exam_registrations
          return Promise.resolve([{ id: REG_1 }]);
        }
        if (callIndex === 4) {
          // locked exam_marks
          return Promise.resolve([
            {
              id: "mark-1",
              exam_subject_id: SUBJ_1,
              registration_id: REG_1,
              student_id: STU_1,
              status: "EVALUATED",
              marks_obtained: "75.00",
              is_draft: false,
              entered_by_id: overrides.markEnteredById ?? USER_FACULTY,
              submitted_by_id: USER_FACULTY,
              last_corrected_by_id: null,
              last_corrected_at: null,
              updated_at: new Date("2027-03-15T08:00:00.000Z"),
            },
          ]);
        }
        // locked exam_student_results
        return Promise.resolve([
          {
            id: "res-1",
            registration_id: REG_1,
            student_id: STU_1,
            batch_id: BATCH_1,
            total_obtained: "75.00",
            total_max_marks: "100.00",
            percentage: "75.00",
            outcome: "PASS",
            evaluated_subject_count: 1,
            absent_subject_count: 0,
            exempt_subject_count: 0,
            passed_subject_count: 1,
            failed_subject_count: 0,
            calculated_at: new Date("2027-03-15T10:00:00.000Z"),
          },
        ]);
      }),
      examRegistration: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: REG_1,
            studentId: STU_1,
            student: {
              id: STU_1,
              branchId: BRANCH_1,
              academicYearId: YEAR_1,
              courseId: COURSE_1,
              batchId: BATCH_1,
              enrollmentHistory: [],
            },
          },
        ]),
      },
      examMarkCorrectionHistory: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      examination: {
        update: vi.fn().mockResolvedValue({
          id: EXAM_ID,
          code: "PRELIMS-2027",
          branchId: BRANCH_1,
          resultStatus: "APPROVED",
          approvedAt: new Date(),
          publishedAt: new Date(),
        }),
      },
      examStatusTransitionHistory: {
        create: vi.fn().mockResolvedValue({ id: "trans-1" }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: "audit-1" }),
      },
    };
    return tx;
  }

  it("locks deterministic hierarchy & writes Examination, ExamStatusTransitionHistory, and AuditLog atomically on approve/publish/reopen", async () => {
    const {
      approveExaminationResults,
      publishExaminationResults,
      reopenPublishedExaminationResults,
    } = await import("@/lib/services/examination-lifecycle");

    // 1. Approve UNDER_REVIEW -> APPROVED
    const approveTx = makeLifecycleTx({ resultStatus: "UNDER_REVIEW" });
    mockPrisma.$transaction.mockImplementationOnce(
      async (cb: (client: typeof approveTx) => unknown) => cb(approveTx)
    );
    const approved = await approveExaminationResults(
      makeCtx(),
      EXAM_ID,
      "Verified all scores"
    );
    expect(approved.previousStatus).toBe("UNDER_REVIEW");
    expect(approveTx.$queryRaw).toHaveBeenCalledTimes(5);
    expect(approveTx.examination.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          resultStatus: "APPROVED",
          approvedById: USER_PRINCIPAL,
        }),
      })
    );
    expect(approveTx.examStatusTransitionHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          previousStatus: "UNDER_REVIEW",
          newStatus: "APPROVED",
        }),
      })
    );
    expect(approveTx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "EXAM_RESULTS_APPROVED",
          entityId: EXAM_ID,
        }),
      })
    );

    // 2. Publish APPROVED -> PUBLISHED
    const publishTx = makeLifecycleTx({
      resultStatus: "APPROVED",
      approvedById: USER_PRINCIPAL,
      approvedAt: new Date("2027-03-16T10:00:00.000Z"),
    });
    mockPrisma.$transaction.mockImplementationOnce(
      async (cb: (client: typeof publishTx) => unknown) => cb(publishTx)
    );
    await publishExaminationResults(makeCtx(), EXAM_ID, "Publish to portals");
    expect(publishTx.examination.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          resultStatus: "PUBLISHED",
          publishedById: USER_PRINCIPAL,
        }),
      })
    );
    expect(publishTx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "EXAM_RESULTS_PUBLISHED" }),
      })
    );

    // 3. Reopen PUBLISHED -> RETURNED_FOR_CORRECTION clears approvedBy/At & publishedBy/At atomically
    const reopenTx = makeLifecycleTx({
      resultStatus: "PUBLISHED",
      approvedById: USER_PRINCIPAL,
      approvedAt: new Date("2027-03-16T10:00:00.000Z"),
      publishedById: USER_PRINCIPAL,
      publishedAt: new Date("2027-03-17T10:00:00.000Z"),
    });
    mockPrisma.$transaction.mockImplementationOnce(
      async (cb: (client: typeof reopenTx) => unknown) => cb(reopenTx)
    );
    await reopenPublishedExaminationResults(
      makeCtx(),
      EXAM_ID,
      "Reopen to fix key discrepancy"
    );
    expect(reopenTx.examination.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          resultStatus: "RETURNED_FOR_CORRECTION",
          approvedById: null,
          approvedAt: null,
          publishedById: null,
          publishedAt: null,
        }),
      })
    );
    expect(reopenTx.examStatusTransitionHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          previousStatus: "PUBLISHED",
          newStatus: "RETURNED_FOR_CORRECTION",
        }),
      })
    );
    expect(reopenTx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "EXAM_RESULTS_REOPENED" }),
      })
    );
  });

  it("enforces strict portal isolation: blocks unpublished exams, strips internal remarks, and prevents dual-role cross-student leaks", async () => {
    const { getPortalExaminationResultDetail, getStudentPublishedExamResults } =
      await import("@/lib/services/examination-portal-results");

    // 1. APPROVED (not yet PUBLISHED) returns NOT_FOUND in portal detail
    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_ID,
      instituteId: INST_A,
      code: "EX1",
      name: "Mock Exam",
      examType: "MOCK_TEST",
      startDate: new Date("2027-03-10T00:00:00.000Z"),
      endDate: new Date("2027-03-12T00:00:00.000Z"),
      isActive: true,
      resultStatus: "APPROVED",
      publishedAt: null,
      branch: { code: "DEL", name: "Delhi" },
      academicYear: { code: "AY27", name: "2026-27" },
      course: { code: "UPSC", title: "UPSC" },
      subjects: [],
    });
    const unpub = await getPortalExaminationResultDetail(
      makeCtx({
        roles: ["STUDENT"],
        permissions: [PERMISSIONS.EXAMINATIONS_VIEW],
        isGlobalScope: false,
        studentId: STU_1,
      }),
      EXAM_ID
    );
    expect(unpub.status).toBe("NOT_FOUND");

    // 1b. Inactive PUBLISHED exam returns NOT_FOUND in portal detail
    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_ID,
      instituteId: INST_A,
      code: "EX1",
      name: "Mock Exam",
      examType: "MOCK_TEST",
      startDate: new Date("2027-03-10T00:00:00.000Z"),
      endDate: new Date("2027-03-12T00:00:00.000Z"),
      isActive: false,
      resultStatus: "PUBLISHED",
      publishedAt: new Date("2027-03-17T10:00:00.000Z"),
      branch: { code: "DEL", name: "Delhi" },
      academicYear: { code: "AY27", name: "2026-27" },
      course: { code: "UPSC", title: "UPSC" },
      subjects: [],
    });
    const inactivePub = await getPortalExaminationResultDetail(
      makeCtx({
        roles: ["STUDENT"],
        permissions: [PERMISSIONS.EXAMINATIONS_VIEW],
        isGlobalScope: false,
        studentId: STU_1,
      }),
      EXAM_ID
    );
    expect(inactivePub.status).toBe("NOT_FOUND");

    // 2. Dual-role ACCOUNTANT + PARENT cannot read non-ward student's profile results in their branch
    mockPrisma.student.findUnique.mockResolvedValueOnce({
      id: STU_2,
      instituteId: INST_A,
      branchId: BRANCH_1,
      deletedAt: null,
    });
    const dualRoleProfile = await getStudentPublishedExamResults(
      makeCtx({
        userId: USER_PARENT,
        roles: ["ACCOUNTANT", "PARENT"],
        permissions: [
          PERMISSIONS.STUDENTS_VIEW,
          PERMISSIONS.EXAMINATIONS_VIEW, // granted ONLY via PARENT!
          PERMISSIONS.FEES_VIEW,
        ],
        isGlobalScope: false,
        allowedBranchIds: [BRANCH_1],
        wardStudentIds: [STU_1], // STU_2 is NOT their ward!
      }),
      STU_2
    );
    expect(dualRoleProfile.status).toBe("FORBIDDEN");

    // 3. Unregistered STUDENT is denied access to a published exam's portal scorecard
    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_ID,
      instituteId: INST_A,
      code: "EX1",
      name: "Mock Exam",
      examType: "MOCK_TEST",
      startDate: new Date("2027-03-10T00:00:00.000Z"),
      endDate: new Date("2027-03-12T00:00:00.000Z"),
      isActive: true,
      resultStatus: "PUBLISHED",
      publishedAt: new Date("2027-03-17T10:00:00.000Z"),
      branch: { code: "DEL", name: "Delhi" },
      academicYear: { code: "AY27", name: "2026-27" },
      course: { code: "UPSC", title: "UPSC" },
      subjects: [],
    });
    mockPrisma.examStudentResult.findMany.mockResolvedValueOnce([]);
    mockPrisma.examRegistration.findFirst.mockResolvedValueOnce(null);
    const unregisteredRes = await getPortalExaminationResultDetail(
      makeCtx({
        roles: ["STUDENT"],
        permissions: [PERMISSIONS.EXAMINATIONS_VIEW],
        isGlobalScope: false,
        studentId: STU_2,
      }),
      EXAM_ID
    );
    expect(unregisteredRes.status).toBe("FORBIDDEN");
  });

  it("blocks BRANCH_MANAGER, FACULTY, STUDENT, and cross-origin requests on /approve and /publish routes", async () => {
    const { POST: approvePost } = await import(
      "@/app/api/erp/exams/[id]/approve/route"
    );
    const { POST: publishPost } = await import(
      "@/app/api/erp/exams/[id]/publish/route"
    );

    const crossOrigin = await approvePost(
      new Request(`https://erp.test/api/erp/exams/${EXAM_ID}/approve`, {
        method: "POST",
        headers: { origin: "https://evil.test" },
      }),
      { params: Promise.resolve({ id: EXAM_ID }) }
    );
    expect(crossOrigin.status).toBe(403);
    expect(mockRequireApiPermission).not.toHaveBeenCalled();

    // BRANCH_MANAGER reaches non-portal role enforcement on /publish and is denied 403
    mockRequireApiPermission.mockResolvedValueOnce(
      makeCtx({
        roles: ["BRANCH_MANAGER"],
        permissions: [
          PERMISSIONS.EXAMINATIONS_VIEW,
          PERMISSIONS.EXAMINATIONS_RESULTS_REVIEW,
        ],
        isGlobalScope: false,
        allowedBranchIds: [BRANCH_1],
      })
    );
    const branchPublish = await publishPost(
      new Request(`https://erp.test/api/erp/exams/${EXAM_ID}/publish`, {
        method: "POST",
        headers: { origin: "https://erp.test" },
      }),
      { params: Promise.resolve({ id: EXAM_ID }) }
    );
    expect(branchPublish.status).toBe(403);
    expect(mockRequireApiPermission).toHaveBeenCalledTimes(1);

    // FACULTY denied on /approve
    mockRequireApiPermission.mockResolvedValueOnce(
      makeCtx({
        userId: USER_FACULTY,
        roles: ["FACULTY"],
        permissions: [
          PERMISSIONS.EXAMINATIONS_VIEW,
          PERMISSIONS.EXAMINATIONS_MARKS_ENTRY,
        ],
        isGlobalScope: false,
        allowedBranchIds: [BRANCH_1],
      })
    );
    const facultyApprove = await approvePost(
      new Request(`https://erp.test/api/erp/exams/${EXAM_ID}/approve`, {
        method: "POST",
        headers: { origin: "https://erp.test" },
      }),
      { params: Promise.resolve({ id: EXAM_ID }) }
    );
    expect(facultyApprove.status).toBe(403);
    expect(mockRequireApiPermission).toHaveBeenCalledTimes(2);

    // STUDENT denied on /publish
    mockRequireApiPermission.mockResolvedValueOnce(
      makeCtx({
        roles: ["STUDENT"],
        permissions: [PERMISSIONS.EXAMINATIONS_VIEW],
        isGlobalScope: false,
        studentId: STU_1,
      })
    );
    const studentPublish = await publishPost(
      new Request(`https://erp.test/api/erp/exams/${EXAM_ID}/publish`, {
        method: "POST",
        headers: { origin: "https://erp.test" },
      }),
      { params: Promise.resolve({ id: EXAM_ID }) }
    );
    expect(studentPublish.status).toBe(403);
    expect(mockRequireApiPermission).toHaveBeenCalledTimes(3);
  });

  it("allows authorized STUDENT self-access and PARENT linked-ward access to published results with Cache-Control: no-store and denies unrelated students", async () => {
    const { GET: myResultGet } = await import(
      "@/app/api/erp/exams/[id]/my-result/route"
    );
    const { GET: studentResultsGet } = await import(
      "@/app/api/erp/students/[id]/results/route"
    );

    const publishedExamRecord = {
      id: EXAM_ID,
      instituteId: INST_A,
      code: "EX1",
      name: "Mock Exam",
      examType: "MOCK_TEST",
      startDate: new Date("2027-03-10T00:00:00.000Z"),
      endDate: new Date("2027-03-12T00:00:00.000Z"),
      isActive: true,
      resultStatus: "PUBLISHED",
      publishedAt: new Date("2027-03-17T10:00:00.000Z"),
      branch: { code: "DEL", name: "Delhi" },
      academicYear: { code: "AY27", name: "2026-27" },
      course: { code: "UPSC", title: "UPSC" },
      subjects: [
        {
          id: SUBJ_1,
          subjectCode: "GS1",
          subjectName: "GS Paper I",
          maxMarks: "100.00",
          passingMarks: "35.00",
        },
      ],
    };

    const ownResultRow = {
      id: "res-1",
      registrationId: REG_1,
      studentId: STU_1,
      totalObtained: "82.00",
      totalMaxMarks: "100.00",
      percentage: "82.00",
      outcome: "PASS",
      evaluatedSubjectCount: 1,
      absentSubjectCount: 0,
      exemptSubjectCount: 0,
      passedSubjectCount: 1,
      failedSubjectCount: 0,
      batch: { id: BATCH_1, code: "B1", name: "Batch 1" },
      student: {
        admissionNumber: "ADM-001",
        rollNumber: "101",
        user: { fullName: "Aarav Sharma" },
      },
    };

    const ownMarkRow = {
      registrationId: REG_1,
      examSubjectId: SUBJ_1,
      status: "EVALUATED",
      marksObtained: "82.00",
    };

    // 1. Authorized STUDENT accessing own published result -> 200 with no-store
    mockRequireApiPermission.mockResolvedValueOnce(
      makeCtx({
        roles: ["STUDENT"],
        permissions: [PERMISSIONS.EXAMINATIONS_VIEW],
        isGlobalScope: false,
        studentId: STU_1,
      })
    );
    mockPrisma.examination.findUnique.mockResolvedValueOnce(publishedExamRecord);
    mockPrisma.examStudentResult.findMany.mockResolvedValueOnce([ownResultRow]);
    mockPrisma.examMark.findMany.mockResolvedValueOnce([ownMarkRow]);

    const studentRes = await myResultGet(
      new Request(`https://erp.test/api/erp/exams/${EXAM_ID}/my-result`),
      { params: Promise.resolve({ id: EXAM_ID }) }
    );
    expect(studentRes.status).toBe(200);
    expect(studentRes.headers.get("cache-control")).toContain("no-store");
    const studentBody = await studentRes.json();
    expect(studentBody.ok).toBe(true);
    expect(studentBody.data.scorecards).toHaveLength(1);
    expect(studentBody.data.scorecards[0].studentId).toBe(STU_1);
    expect(studentBody.data.scorecards[0].subjects[0].remarks).toBeUndefined();
    expect(
      studentBody.data.scorecards[0].subjects[0].lastCorrectionReason
    ).toBeUndefined();

    // 2. Authorized PARENT accessing linked ward's published result -> 200 with no-store
    mockRequireApiPermission.mockResolvedValueOnce(
      makeCtx({
        userId: USER_PARENT,
        roles: ["PARENT"],
        permissions: [PERMISSIONS.EXAMINATIONS_VIEW],
        isGlobalScope: false,
        wardStudentIds: [STU_1],
      })
    );
    mockPrisma.examination.findUnique.mockResolvedValueOnce(publishedExamRecord);
    mockPrisma.examStudentResult.findMany.mockResolvedValueOnce([ownResultRow]);
    mockPrisma.examMark.findMany.mockResolvedValueOnce([ownMarkRow]);

    const parentRes = await myResultGet(
      new Request(`https://erp.test/api/erp/exams/${EXAM_ID}/my-result`),
      { params: Promise.resolve({ id: EXAM_ID }) }
    );
    expect(parentRes.status).toBe(200);
    expect(parentRes.headers.get("cache-control")).toContain("no-store");
    const parentBody = await parentRes.json();
    expect(parentBody.data.scorecards[0].studentId).toBe(STU_1);

    // 3. STUDENT denied accessing an unrelated student's profile results -> 403
    mockRequireApiPermission.mockResolvedValueOnce(
      makeCtx({
        roles: ["STUDENT"],
        permissions: [PERMISSIONS.EXAMINATIONS_VIEW],
        isGlobalScope: false,
        studentId: STU_1,
      })
    );
    mockPrisma.student.findUnique.mockResolvedValueOnce({
      id: STU_2,
      instituteId: INST_A,
      branchId: BRANCH_1,
      deletedAt: null,
    });
    const unrelatedStudentRes = await studentResultsGet(
      new Request(`https://erp.test/api/erp/students/${STU_2}/results`),
      { params: Promise.resolve({ id: STU_2 }) }
    );
    expect(unrelatedStudentRes.status).toBe(403);
    expect(unrelatedStudentRes.headers.get("cache-control")).toContain(
      "no-store"
    );
  });
});

describe("Stage 4D Phase 6: Governance & Portal SSR UI", () => {
  it("renders SOD warning, Approve/Publish/Reopen controls, transition history, and portal published scorecards", () => {
    const sodBlockedHtml = renderToStaticMarkup(
      <ResultsApprovalActionBar
        examinationId={EXAM_ID}
        examCode="PRELIMS-2027"
        resultStatus="UNDER_REVIEW"
        isActive={true}
        calculationState="CALCULATED_CURRENT"
        hasUnexpectedOrphans={false}
        activeRegisteredCount={1}
        persistedResultCount={1}
        approvedBy={null}
        approvedAt={null}
        publishedBy={null}
        publishedAt={null}
        lastDecisionReason={null}
        lifecycleCapabilities={{
          hasAnyRole: true,
          canApproveResults: true,
          canPublishResults: true,
          isPortalOnlyView: false,
        }}
        separationOfDuties={{
          allowed: false,
          participatedRoles: ["mark corrector"],
          reason:
            "Separation of duties: you cannot approve results for an examination where you participated as mark corrector.",
        }}
        onTransitionSuccess={vi.fn()}
      />
    );
    expect(sodBlockedHtml).toContain("Separation of duties:");
    expect(sodBlockedHtml).toContain("Approve Results");
    expect(sodBlockedHtml).toContain("disabled");

    const transitionHtml = renderToStaticMarkup(
      <ExamStatusTransitionList
        transitions={[
          {
            id: "tr-1",
            previousStatus: "UNDER_REVIEW",
            newStatus: "APPROVED",
            reason: "All marks verified",
            actedAt: "2027-03-16T10:00:00.000Z",
            actedBy: {
              id: USER_PRINCIPAL,
              fullName: "Principal Rao",
              email: "principal@takshashila.test",
            },
          },
        ]}
      />
    );
    expect(transitionHtml).toContain("Immutable Workflow Status Transitions");
    expect(transitionHtml).toContain("Principal Rao");
    expect(transitionHtml).toContain("All marks verified");

    const portalViewHtml = renderToStaticMarkup(
      <PortalPublishedResultView
        resultData={{
          status: "OK",
          examination: {
            id: EXAM_ID,
            code: "PRELIMS-2027",
            name: "UPSC Prelims Mock 2027",
            examType: "MOCK_TEST",
            startDate: "2027-03-10",
            endDate: "2027-03-12",
            publishedAt: "2027-03-17T10:00:00.000Z",
            branch: { code: "DEL", name: "Delhi" },
            academicYear: { code: "AY27", name: "2026-27" },
            course: { code: "UPSC", title: "UPSC CSE" },
          },
          scorecards: [
            {
              resultId: "res-1",
              registrationId: REG_1,
              studentId: STU_1,
              studentName: "Aarav Sharma",
              admissionNumber: "ADM-001",
              rollNumber: "101",
              batch: { id: BATCH_1, code: "B1", name: "Batch 1" },
              totalObtained: 82,
              totalMaxMarks: 100,
              percentage: 82,
              outcome: "PASS",
              evaluatedSubjectCount: 1,
              absentSubjectCount: 0,
              exemptSubjectCount: 0,
              passedSubjectCount: 1,
              failedSubjectCount: 0,
              subjects: [
                {
                  examSubjectId: SUBJ_1,
                  subjectCode: "GS1",
                  subjectName: "GS Paper I",
                  maxMarks: 100,
                  passingMarks: 35,
                  markStatus: "EVALUATED",
                  marksObtained: 82,
                  subjectOutcome: "PASS",
                },
              ],
            },
          ],
        }}
      />
    );
    expect(portalViewHtml).toContain("Official Published Scorecard");
    expect(portalViewHtml).toContain("Aarav Sharma");
    expect(portalViewHtml).toContain("82.00 / 100.00");

    const studentProfilePanelHtml = renderToStaticMarkup(
      <StudentPublishedResultsPanel
        studentId={STU_1}
        initialResults={{
          status: "OK",
          studentId: STU_1,
          items: [
            {
              resultId: "res-1",
              examinationId: EXAM_ID,
              examinationCode: "PRELIMS-2027",
              examinationName: "UPSC Prelims Mock 2027",
              examType: "MOCK_TEST",
              startDate: "2027-03-10",
              endDate: "2027-03-12",
              publishedAt: "2027-03-17T10:00:00.000Z",
              courseCode: "UPSC",
              courseTitle: "UPSC CSE",
              academicYearCode: "AY27",
              batch: { id: BATCH_1, code: "B1", name: "Batch 1" },
              totalObtained: 82,
              totalMaxMarks: 100,
              percentage: 82,
              outcome: "PASS",
              evaluatedSubjectCount: 1,
              absentSubjectCount: 0,
              exemptSubjectCount: 0,
              passedSubjectCount: 1,
              failedSubjectCount: 0,
              subjects: [
                {
                  examSubjectId: SUBJ_1,
                  subjectCode: "GS1",
                  subjectName: "GS Paper I",
                  maxMarks: 100,
                  passingMarks: 35,
                  markStatus: "EVALUATED",
                  marksObtained: 82,
                  subjectOutcome: "PASS",
                },
              ],
            },
          ],
          totalCount: 1,
          page: 1,
          pageSize: 10,
          totalPages: 1,
        }}
      />
    );
    expect(studentProfilePanelHtml).toContain("Published Examination Results");
    expect(studentProfilePanelHtml).toContain("UPSC Prelims Mock 2027");

    const portalDetailHtml = renderToStaticMarkup(
      <ExaminationDetailView
        examination={{
          id: EXAM_ID,
          code: "PRELIMS-2027",
          name: "UPSC Prelims Mock 2027",
          examType: "MOCK_TEST",
          description: null,
          startDate: "2027-03-10",
          endDate: "2027-03-12",
          registrationDeadline: null,
          isActive: true,
          resultStatus: "PUBLISHED",
          lastDecisionReason: null,
          branch: {
            id: BRANCH_1,
            code: "DEL",
            name: "Delhi",
            city: "New Delhi",
            isActive: true,
          },
          academicYear: {
            id: YEAR_1,
            code: "AY27",
            name: "2026-27",
            startDate: "2026-04-01",
            endDate: "2027-03-31",
            isCurrent: true,
            isActive: true,
          },
          course: {
            id: COURSE_1,
            code: "UPSC",
            title: "UPSC CSE",
            vertical: "UPSC",
            isActive: true,
          },
          batch: null,
          createdBy: { fullName: "Admin", email: "admin@test.local" },
          submittedBy: null,
          reviewedBy: null,
          approvedBy: null,
          publishedBy: null,
          createdAt: "2027-01-01T00:00:00.000Z",
          updatedAt: "2027-01-01T00:00:00.000Z",
          submittedAt: null,
          reviewedAt: null,
          approvedAt: null,
          publishedAt: "2027-03-17T10:00:00.000Z",
          counts: {
            subjects: 1,
            registrations: 1,
            marks: 1,
            studentResults: 1,
          },
          auditLogs: [],
        }}
        branches={[]}
        academicYears={[]}
        courses={[]}
        batches={[]}
        examBatches={[]}
        initialSubjects={[]}
        initialCrossExamConflicts={[]}
        initialRegistrations={{
          items: [],
          totalCount: 0,
          page: 1,
          pageSize: 25,
          totalPages: 1,
          summary: { registeredCount: 0, cancelledCount: 0 },
        }}
        canManage={false}
        canRegisterStudents={false}
        canAudit={false}
        hierarchyLocked={true}
        isPortalOnlyView={true}
        portalPublishedResults={{
          status: "OK",
          examination: {
            id: EXAM_ID,
            code: "PRELIMS-2027",
            name: "UPSC Prelims Mock 2027",
            examType: "MOCK_TEST",
            startDate: "2027-03-10",
            endDate: "2027-03-12",
            publishedAt: "2027-03-17T10:00:00.000Z",
            branch: { code: "DEL", name: "Delhi" },
            academicYear: { code: "AY27", name: "2026-27" },
            course: { code: "UPSC", title: "UPSC CSE" },
          },
          scorecards: [],
        }}
      />
    );
    expect(portalDetailHtml).toContain("Published Result");
    expect(portalDetailHtml).not.toContain("Results Preview (1)");
  });
});
