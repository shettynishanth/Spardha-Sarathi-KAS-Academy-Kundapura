import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/auth/permissions";
import type { AuthContext } from "@/lib/auth/scope";
import {
  computePercentageHalfUpScaled,
  computeStudentExamResult,
  evaluateCalculateExamResultsPolicy,
  evaluateExamResultsStaleness,
  parseDecimalToScaledInt,
  resolveExamResultsActorCapabilities,
  resolveResultBatchIdForStudent,
} from "@/lib/services/examination-results-scope";
import type { ExamResultsPreviewOk } from "@/components/erp/exams/exam-phase5-results-utils";
import { ResultsPreviewTab } from "@/components/erp/exams/ResultsPreviewTab";
import { ExaminationDetailView } from "@/components/erp/exams/ExaminationDetailView";

const INST_A = "11111111-1111-4111-8111-111111111111";
const INST_B = "11111111-1111-4111-8111-111111111112";
const BRANCH_1 = "22222222-2222-4222-8222-222222222221";
const BRANCH_2 = "22222222-2222-4222-8222-222222222222";
const YEAR_1 = "33333333-3333-4333-8333-333333333331";
const COURSE_1 = "44444444-4444-4444-8444-444444444441";
const COURSE_2 = "44444444-4444-4444-8444-444444444442";
const BATCH_1 = "55555555-5555-4555-8555-555555555551";
const BATCH_2 = "55555555-5555-4555-8555-555555555552";
const EXAM_ID = "77777777-7777-4777-8777-777777777771";
const EXAM_ID_2 = "77777777-7777-4777-8777-777777777772";
const SUBJ_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const SUBJ_2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const SUBJ_3 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
const REG_1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const REG_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const STU_1 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const STU_2 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
const USER_1 = "88888888-8888-4888-8888-888888888881";

const { mockRequireApiPermission, mockRecordAuditLog, mockPrisma } = vi.hoisted(
  () => ({
    mockRequireApiPermission: vi.fn(),
    mockRecordAuditLog: vi.fn(),
    mockPrisma: {
      examination: { findUnique: vi.fn() },
      examRegistration: { findMany: vi.fn() },
      examMark: { findMany: vi.fn() },
      examStudentResult: { findMany: vi.fn(), upsert: vi.fn() },
      batch: { findMany: vi.fn() },
      $transaction: vi.fn(),
    },
  })
);

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));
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
vi.mock("@/app/erp/exams/actions", () => ({
  toggleExaminationActiveAction: vi.fn(),
  calculateExaminationResultsAction: vi.fn(),
}));

function makeCtx(overrides: Partial<AuthContext> = {}): AuthContext {
  return {
    userId: USER_1,
    authUserId: "auth-1",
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

const THREE_SUBJECTS = [
  {
    id: SUBJ_1,
    subjectCode: "GS1",
    subjectName: "GS Paper I",
    maxMarks: 100,
    passingMarks: 35,
    displayOrder: 1,
  },
  {
    id: SUBJ_2,
    subjectCode: "GS2",
    subjectName: "GS Paper II",
    maxMarks: 100,
    passingMarks: 35,
    displayOrder: 2,
  },
  {
    id: SUBJ_3,
    subjectCode: "OPT",
    subjectName: "Optional",
    maxMarks: 100,
    passingMarks: 40,
    displayOrder: 3,
  },
];

describe("Stage 4D Phase 5 Step 6: Decimal Calculation, Edge Cases & Staleness", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("performs exact BigInt decimal parsing and HALF_UP rounding without float drift", () => {
    expect(parseDecimalToScaledInt("33.33")).toBe(3333n);
    expect(parseDecimalToScaledInt("0")).toBe(0n);
    expect(parseDecimalToScaledInt("72.5")).toBe(7250n);

    // 133.33 / 200.00 = 66.665% -> HALF_UP rounds to 66.67%
    expect(computePercentageHalfUpScaled(13333n, 20000n)).toBe(6667n);
    // 666.64 / 1000.00 = 66.664% -> 66.66%
    expect(computePercentageHalfUpScaled(66664n, 100000n)).toBe(6666n);
    // Zero max marks -> null
    expect(computePercentageHalfUpScaled(0n, 0n)).toBeNull();

    // Avoid float drift: 0.10 + 0.20 = 0.30 exact
    const twoSmallSubjects = [
      {
        id: SUBJ_1,
        subjectCode: "S1",
        subjectName: "Sub 1",
        maxMarks: 1,
        passingMarks: 0.1,
        displayOrder: 1,
      },
      {
        id: SUBJ_2,
        subjectCode: "S2",
        subjectName: "Sub 2",
        maxMarks: 2,
        passingMarks: 0.2,
        displayOrder: 2,
      },
    ];
    const sumRes = computeStudentExamResult({
      subjects: twoSmallSubjects,
      marksBySubjectId: new Map([
        [
          SUBJ_1,
          {
            examSubjectId: SUBJ_1,
            status: "EVALUATED",
            marksObtained: "0.10",
            isDraft: false,
          },
        ],
        [
          SUBJ_2,
          {
            examSubjectId: SUBJ_2,
            status: "EVALUATED",
            marksObtained: "0.20",
            isDraft: false,
          },
        ],
      ]),
    });
    expect(sumRes.totalObtainedString).toBe("0.30");
    expect(sumRes.totalMaxMarksString).toBe("3.00");
    expect(sumRes.percentageString).toBe("10.00");
    expect(sumRes.outcome).toBe("PASS");
  });

  it("enforces all approved outcomes: PASS inclusive threshold, FAIL, ABSENT, EXEMPT, and mixed combinations", () => {
    // 1. Inclusive threshold: marksObtained === passingMarks => PASS
    const passExact = computeStudentExamResult({
      subjects: THREE_SUBJECTS,
      marksBySubjectId: new Map([
        [
          SUBJ_1,
          {
            examSubjectId: SUBJ_1,
            status: "EVALUATED",
            marksObtained: 35,
            isDraft: false,
          },
        ],
        [
          SUBJ_2,
          {
            examSubjectId: SUBJ_2,
            status: "EVALUATED",
            marksObtained: 35,
            isDraft: false,
          },
        ],
        [
          SUBJ_3,
          {
            examSubjectId: SUBJ_3,
            status: "EVALUATED",
            marksObtained: 40,
            isDraft: false,
          },
        ],
      ]),
    });
    expect(passExact.outcome).toBe("PASS");
    expect(passExact.passedSubjectCount).toBe(3);
    expect(passExact.failedSubjectCount).toBe(0);
    expect(passExact.percentageString).toBe("36.67");

    // 2. All EXEMPT => EXEMPT, totals 0.00, percentage null
    const allExempt = computeStudentExamResult({
      subjects: THREE_SUBJECTS,
      marksBySubjectId: new Map([
        [
          SUBJ_1,
          {
            examSubjectId: SUBJ_1,
            status: "EXEMPT",
            marksObtained: null,
            isDraft: false,
          },
        ],
        [
          SUBJ_2,
          {
            examSubjectId: SUBJ_2,
            status: "EXEMPT",
            marksObtained: null,
            isDraft: false,
          },
        ],
        [
          SUBJ_3,
          {
            examSubjectId: SUBJ_3,
            status: "EXEMPT",
            marksObtained: null,
            isDraft: false,
          },
        ],
      ]),
    });
    expect(allExempt.outcome).toBe("EXEMPT");
    expect(allExempt.totalObtainedString).toBe("0.00");
    expect(allExempt.totalMaxMarksString).toBe("0.00");
    expect(allExempt.percentage).toBeNull();
    expect(allExempt.exemptSubjectCount).toBe(3);

    // 3. All required ABSENT (even with EXEMPT third) => ABSENT, totalMax includes non-exempt, percentage 0.00
    const allReqAbsent = computeStudentExamResult({
      subjects: THREE_SUBJECTS,
      marksBySubjectId: new Map([
        [
          SUBJ_1,
          {
            examSubjectId: SUBJ_1,
            status: "ABSENT",
            marksObtained: null,
            isDraft: false,
          },
        ],
        [
          SUBJ_2,
          {
            examSubjectId: SUBJ_2,
            status: "ABSENT",
            marksObtained: null,
            isDraft: false,
          },
        ],
        [
          SUBJ_3,
          {
            examSubjectId: SUBJ_3,
            status: "EXEMPT",
            marksObtained: null,
            isDraft: false,
          },
        ],
      ]),
    });
    expect(allReqAbsent.outcome).toBe("ABSENT");
    expect(allReqAbsent.totalObtainedString).toBe("0.00");
    expect(allReqAbsent.totalMaxMarksString).toBe("200.00");
    expect(allReqAbsent.percentageString).toBe("0.00");
    expect(allReqAbsent.absentSubjectCount).toBe(2);
    expect(allReqAbsent.exemptSubjectCount).toBe(1);
    expect(allReqAbsent.passedSubjectCount + allReqAbsent.failedSubjectCount).toBe(
      allReqAbsent.evaluatedSubjectCount
    );

    // 4. Mixed EVALUATED (passing) + ABSENT + EXEMPT => FAIL, passed+failed === evaluated, absent only increments absentSubjectCount
    const mixedEvalAbsent = computeStudentExamResult({
      subjects: THREE_SUBJECTS,
      marksBySubjectId: new Map([
        [
          SUBJ_1,
          {
            examSubjectId: SUBJ_1,
            status: "EVALUATED",
            marksObtained: 80,
            isDraft: false,
          },
        ],
        [
          SUBJ_2,
          {
            examSubjectId: SUBJ_2,
            status: "ABSENT",
            marksObtained: null,
            isDraft: false,
          },
        ],
        [
          SUBJ_3,
          {
            examSubjectId: SUBJ_3,
            status: "EXEMPT",
            marksObtained: null,
            isDraft: false,
          },
        ],
      ]),
    });
    expect(mixedEvalAbsent.outcome).toBe("FAIL");
    expect(mixedEvalAbsent.totalObtainedString).toBe("80.00");
    expect(mixedEvalAbsent.totalMaxMarksString).toBe("200.00");
    expect(mixedEvalAbsent.percentageString).toBe("40.00");
    expect(mixedEvalAbsent.evaluatedSubjectCount).toBe(1);
    expect(mixedEvalAbsent.passedSubjectCount).toBe(1);
    expect(mixedEvalAbsent.failedSubjectCount).toBe(0);
    expect(mixedEvalAbsent.absentSubjectCount).toBe(1);
    expect(mixedEvalAbsent.exemptSubjectCount).toBe(1);
    expect(
      mixedEvalAbsent.passedSubjectCount + mixedEvalAbsent.failedSubjectCount
    ).toBe(mixedEvalAbsent.evaluatedSubjectCount);
  });

  it("detects staleness from live recomputed diffs/parity without false positives on unrelated updates", () => {
    const baseComputed = computeStudentExamResult({
      subjects: THREE_SUBJECTS,
      marksBySubjectId: new Map([
        [
          SUBJ_1,
          {
            examSubjectId: SUBJ_1,
            status: "EVALUATED",
            marksObtained: 70,
            isDraft: false,
          },
        ],
        [
          SUBJ_2,
          {
            examSubjectId: SUBJ_2,
            status: "EVALUATED",
            marksObtained: 60,
            isDraft: false,
          },
        ],
        [
          SUBJ_3,
          {
            examSubjectId: SUBJ_3,
            status: "EVALUATED",
            marksObtained: 50,
            isDraft: false,
          },
        ],
      ]),
    });

    const calcTime = new Date("2027-03-15T10:00:00.000Z");
    const persistedRow = {
      registrationId: REG_1,
      studentId: STU_1,
      batchId: BATCH_1,
      totalObtained: baseComputed.totalObtainedString,
      totalMaxMarks: baseComputed.totalMaxMarksString,
      percentage: baseComputed.percentageString,
      outcome: baseComputed.outcome,
      evaluatedSubjectCount: baseComputed.evaluatedSubjectCount,
      absentSubjectCount: baseComputed.absentSubjectCount,
      exemptSubjectCount: baseComputed.exemptSubjectCount,
      passedSubjectCount: baseComputed.passedSubjectCount,
      failedSubjectCount: baseComputed.failedSubjectCount,
      calculatedAt: calcTime,
    };

    // Unrelated student profile edits don't bump latestActiveMarkUpdatedAt or live values -> stays CALCULATED_CURRENT
    const currentRes = evaluateExamResultsStaleness({
      persistedResults: [persistedRow],
      activeRegistrations: [
        {
          id: REG_1,
          studentId: STU_1,
          resolvedBatchId: BATCH_1,
          computedResult: baseComputed,
        },
      ],
      subjectCount: 3,
      hasIncompleteOrDraftMarks: false,
      latestActiveMarkUpdatedAt: new Date("2027-03-15T09:50:00.000Z"),
      latestActiveMarkCorrectedAt: null,
    });
    expect(currentRes.calculationState).toBe("CALCULATED_CURRENT");
    expect(currentRes.isStale).toBe(false);

    // Passing mark changed causing outcome PASS -> FAIL triggers STALE immediately even without timestamp change
    const modifiedPassingComputed = computeStudentExamResult({
      subjects: [
        { ...THREE_SUBJECTS[0], passingMarks: 75 },
        THREE_SUBJECTS[1],
        THREE_SUBJECTS[2],
      ],
      marksBySubjectId: new Map([
        [
          SUBJ_1,
          {
            examSubjectId: SUBJ_1,
            status: "EVALUATED",
            marksObtained: 70,
            isDraft: false,
          },
        ],
        [
          SUBJ_2,
          {
            examSubjectId: SUBJ_2,
            status: "EVALUATED",
            marksObtained: 60,
            isDraft: false,
          },
        ],
        [
          SUBJ_3,
          {
            examSubjectId: SUBJ_3,
            status: "EVALUATED",
            marksObtained: 50,
            isDraft: false,
          },
        ],
      ]),
    });

    const staleDiff = evaluateExamResultsStaleness({
      persistedResults: [persistedRow],
      activeRegistrations: [
        {
          id: REG_1,
          studentId: STU_1,
          resolvedBatchId: BATCH_1,
          computedResult: modifiedPassingComputed,
        },
      ],
      subjectCount: 3,
      hasIncompleteOrDraftMarks: false,
      latestActiveMarkUpdatedAt: new Date("2027-03-15T09:50:00.000Z"),
      latestActiveMarkCorrectedAt: null,
    });
    expect(staleDiff.calculationState).toBe("STALE");
    expect(staleDiff.mismatchedResultRegistrationIds).toEqual([REG_1]);

    // Unexpected/orphan result detected non-destructively
    const orphanStale = evaluateExamResultsStaleness({
      persistedResults: [
        persistedRow,
        {
          ...persistedRow,
          registrationId: REG_2,
          studentId: STU_2,
        },
      ],
      activeRegistrations: [
        {
          id: REG_1,
          studentId: STU_1,
          resolvedBatchId: BATCH_1,
          computedResult: baseComputed,
        },
      ],
      subjectCount: 3,
      hasIncompleteOrDraftMarks: false,
      latestActiveMarkUpdatedAt: null,
      latestActiveMarkCorrectedAt: null,
    });
    expect(orphanStale.calculationState).toBe("STALE");
    expect(orphanStale.unexpectedOrphanRegistrationIds).toEqual([REG_2]);
  });

  it("resolves hierarchy-valid batchId safely even when student later transfers to a different course/branch", () => {
    const resolved = resolveResultBatchIdForStudent(
      {
        branchId: BRANCH_2,
        academicYearId: YEAR_1,
        courseId: COURSE_2,
        batchId: BATCH_2, // transferred later to BRANCH_2/COURSE_2!
        enrollmentHistory: [
          {
            branchId: BRANCH_1,
            academicYearId: YEAR_1,
            courseId: COURSE_1,
            batchId: BATCH_1,
            effectiveFrom: new Date("2027-01-01T00:00:00.000Z"),
            effectiveTo: new Date("2027-04-01T00:00:00.000Z"),
            isCurrent: false,
            status: "TRANSFERRED",
          },
        ],
      },
      {
        branchId: BRANCH_1,
        academicYearId: YEAR_1,
        courseId: COURSE_1,
        batchId: null,
        startDateIso: "2027-03-10",
        endDateIso: "2027-03-12",
      }
    );
    expect(resolved).toBe(BATCH_1);
  });
});

describe("Stage 4D Phase 5 Step 6: Workflow Policy, Transactions, Non-Destructive Blockers & RBAC", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("enforces strict UNDER_REVIEW-only calculation policy and denies FACULTY and portal users", () => {
    const reviewerCaps = resolveExamResultsActorCapabilities(makeCtx());
    expect(reviewerCaps.canCalculateResults).toBe(true);
    expect(reviewerCaps.canPreviewResults).toBe(true);

    const branchMgrCaps = resolveExamResultsActorCapabilities(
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
    expect(branchMgrCaps.canCalculateResults).toBe(true);

    const facultyCaps = resolveExamResultsActorCapabilities(
      makeCtx({
        roles: ["FACULTY"],
        permissions: [
          PERMISSIONS.EXAMINATIONS_VIEW,
          PERMISSIONS.EXAMINATIONS_MARKS_ENTRY,
        ],
        isGlobalScope: false,
      })
    );
    expect(facultyCaps.canCalculateResults).toBe(false);
    expect(facultyCaps.canPreviewResults).toBe(false);

    const portalCaps = resolveExamResultsActorCapabilities(
      makeCtx({
        roles: ["STUDENT"],
        permissions: [PERMISSIONS.EXAMINATIONS_VIEW],
        isGlobalScope: false,
      })
    );
    expect(portalCaps.canCalculateResults).toBe(false);
    expect(portalCaps.canPreviewResults).toBe(false);
    expect(portalCaps.isPortalOnlyView).toBe(true);

    const completeReadiness = [
      {
        subjectCode: "GS1",
        readiness: {
          isComplete: true,
          missingCount: 0,
          draftCount: 0,
        },
      },
    ];

    for (const status of [
      "DRAFT",
      "MARKS_SUBMITTED",
      "RETURNED_FOR_CORRECTION",
      "APPROVED",
      "PUBLISHED",
    ] as const) {
      const check = evaluateCalculateExamResultsPolicy({
        resultStatus: status,
        isActive: true,
        capabilities: reviewerCaps,
        subjectCount: 1,
        activeRegistrationCount: 1,
        readinessList: completeReadiness,
      });
      expect(check.allowed).toBe(false);
      expect(check.reason).toContain("UNDER_REVIEW");
    }

    expect(
      evaluateCalculateExamResultsPolicy({
        resultStatus: "UNDER_REVIEW",
        isActive: true,
        capabilities: reviewerCaps,
        subjectCount: 1,
        activeRegistrationCount: 1,
        readinessList: completeReadiness,
      }).allowed
    ).toBe(true);
  });

  it("locks Examination first, blocks non-destructively on orphan results, and upserts latest results in UNDER_REVIEW", async () => {
    const { calculateExaminationResults } = await import(
      "@/lib/services/examination-results"
    );

    const makeTx = (opts: {
      resultStatus?: string;
      orphanRows?: unknown[];
      existingValidRows?: unknown[];
    } = {}) => ({
      $queryRaw: vi.fn().mockResolvedValue([
        {
          id: EXAM_ID,
          institute_id: INST_A,
          branch_id: BRANCH_1,
          academic_year_id: YEAR_1,
          course_id: COURSE_1,
          batch_id: BATCH_1,
          code: "PRELIMS-2027",
          name: "Prelims Mock",
          start_date: new Date("2027-03-10T00:00:00.000Z"),
          end_date: new Date("2027-03-12T00:00:00.000Z"),
          registration_deadline: null,
          is_active: true,
          result_status: opts.resultStatus ?? "UNDER_REVIEW",
        },
      ]),
      examSubject: {
        findMany: vi.fn().mockResolvedValue(THREE_SUBJECTS.slice(0, 1)),
      },
      examRegistration: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: REG_1,
            studentId: STU_1,
            student: {
              id: STU_1,
              admissionNumber: "ADM-001",
              branchId: BRANCH_1,
              academicYearId: YEAR_1,
              courseId: COURSE_1,
              batchId: BATCH_1,
              enrollmentHistory: [],
            },
          },
        ]),
      },
      examMark: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "mark-1",
            examSubjectId: SUBJ_1,
            registrationId: REG_1,
            studentId: STU_1,
            status: "EVALUATED",
            marksObtained: "62.50",
            isDraft: false,
          },
        ]),
      },
      examStudentResult: {
        findMany: vi
          .fn()
          .mockResolvedValue(
            opts.orphanRows ?? opts.existingValidRows ?? []
          ),
        upsert: vi.fn().mockResolvedValue({ id: "res-1" }),
        deleteMany: vi.fn(),
      },
      examination: {
        update: vi.fn(),
      },
    });

    // 1. Orphan result causes DomainError without deleting any records
    const orphanTx = makeTx({
      orphanRows: [
        {
          id: "orphan-res-1",
          registrationId: REG_2,
          studentId: STU_2,
          registration: {
            status: "CANCELLED",
            student: { admissionNumber: "ADM-CANCELLED", deletedAt: null },
          },
        },
      ],
    });
    mockPrisma.$transaction.mockImplementationOnce(
      async (cb: (client: typeof orphanTx) => unknown) => cb(orphanTx)
    );
    await expect(
      calculateExaminationResults(makeCtx(), EXAM_ID)
    ).rejects.toThrow(/consistency blocker/i);
    expect(orphanTx.examStudentResult.deleteMany).not.toHaveBeenCalled();
    expect(orphanTx.examStudentResult.upsert).not.toHaveBeenCalled();

    // 2. Marks in MARKS_SUBMITTED rejected (strict UNDER_REVIEW only)
    const submittedTx = makeTx({ resultStatus: "MARKS_SUBMITTED" });
    mockPrisma.$transaction.mockImplementationOnce(
      async (cb: (client: typeof submittedTx) => unknown) => cb(submittedTx)
    );
    await expect(
      calculateExaminationResults(makeCtx(), EXAM_ID)
    ).rejects.toThrow(/UNDER_REVIEW/);
    expect(submittedTx.examStudentResult.upsert).not.toHaveBeenCalled();

    // 3. Valid UNDER_REVIEW recalculation upserts existing row, never touches Examination status, writes audit log
    const validTx = makeTx({
      existingValidRows: [
        {
          id: "existing-res-1",
          registrationId: REG_1,
          studentId: STU_1,
          registration: {
            status: "REGISTERED",
            student: { admissionNumber: "ADM-001", deletedAt: null },
          },
        },
      ],
    });
    mockPrisma.$transaction.mockImplementationOnce(
      async (cb: (client: typeof validTx) => unknown) => cb(validTx)
    );

    const calcRes = await calculateExaminationResults(
      makeCtx(),
      EXAM_ID,
      "Recalculated after review"
    );
    expect(calcRes.resultStatus).toBe("UNDER_REVIEW");
    expect(calcRes.isRecalculation).toBe(true);
    expect(calcRes.updatedCount).toBe(1);
    expect(calcRes.passCount).toBe(1);
    expect(validTx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(validTx.examination.update).not.toHaveBeenCalled();
    expect(validTx.examStudentResult.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          totalObtained: "62.50",
          totalMaxMarks: "100.00",
          percentage: "62.50",
          outcome: "PASS",
        }),
      })
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EXAM_RESULTS_CALCULATED",
        entityId: EXAM_ID,
      })
    );
  });

  it("performs zero DB writes on GET preview, computes uncalculated preview, and returns Updated Preview on STALE", async () => {
    const { getExaminationResultsPreview } = await import(
      "@/lib/services/examination-results"
    );

    mockPrisma.examination.findUnique.mockResolvedValue({
      id: EXAM_ID,
      instituteId: INST_A,
      branchId: BRANCH_1,
      academicYearId: YEAR_1,
      courseId: COURSE_1,
      batchId: BATCH_1,
      code: "PRELIMS-2027",
      name: "Prelims Mock",
      examType: "MOCK_TEST",
      startDate: new Date("2027-03-10T00:00:00.000Z"),
      endDate: new Date("2027-03-12T00:00:00.000Z"),
      isActive: true,
      resultStatus: "UNDER_REVIEW",
      branch: { id: BRANCH_1, code: "DEL", name: "Delhi" },
      academicYear: { id: YEAR_1, code: "AY27", name: "2026-27" },
      course: { id: COURSE_1, code: "UPSC", title: "UPSC CSE" },
      batch: { id: BATCH_1, code: "B1", name: "Batch 1" },
      subjects: THREE_SUBJECTS.slice(0, 1),
    });
    mockPrisma.examRegistration.findMany.mockResolvedValue([
      {
        id: REG_1,
        studentId: STU_1,
        status: "REGISTERED",
        student: {
          id: STU_1,
          admissionNumber: "ADM-001",
          rollNumber: "101",
          branchId: BRANCH_1,
          academicYearId: YEAR_1,
          courseId: COURSE_1,
          batchId: BATCH_1,
          user: { fullName: "Aarav Sharma" },
          batch: { id: BATCH_1, code: "B1", name: "Batch 1" },
          enrollmentHistory: [],
        },
      },
    ]);
    mockPrisma.examMark.findMany.mockResolvedValue([
      {
        id: "mark-1",
        examSubjectId: SUBJ_1,
        registrationId: REG_1,
        studentId: STU_1,
        status: "EVALUATED",
        marksObtained: "75.00",
        isDraft: false,
        lastCorrectedAt: null,
        updatedAt: new Date("2027-03-15T10:00:00.000Z"),
      },
    ]);

    // Case 1: NOT_CALCULATED -> live temporary preview with zero writes
    mockPrisma.examStudentResult.findMany.mockResolvedValueOnce([]);
    const uncalc = await getExaminationResultsPreview(makeCtx(), EXAM_ID);
    expect(uncalc.status).toBe("OK");
    if (uncalc.status === "OK") {
      expect(uncalc.calculationState).toBe("NOT_CALCULATED");
      expect(uncalc.items[0].rowState).toBe("UNSAVED_PREVIEW");
      expect(uncalc.items[0].totalObtained).toBe(75);
      expect(uncalc.items[0].outcome).toBe("PASS");
    }
    expect(mockPrisma.examStudentResult.upsert).not.toHaveBeenCalled();

    // Case 2: STALE (persisted had old 30 FAIL, mark updated to 75 PASS) -> preview returns live 75 PASS, NEVER mixes old 30 with 75
    mockPrisma.examStudentResult.findMany.mockResolvedValueOnce([
      {
        id: "res-1",
        registrationId: REG_1,
        studentId: STU_1,
        batchId: BATCH_1,
        totalObtained: "30.00",
        totalMaxMarks: "100.00",
        percentage: "30.00",
        outcome: "FAIL",
        evaluatedSubjectCount: 1,
        absentSubjectCount: 0,
        exemptSubjectCount: 0,
        passedSubjectCount: 0,
        failedSubjectCount: 1,
        calculatedAt: new Date("2027-03-15T09:00:00.000Z"),
        batch: { id: BATCH_1, code: "B1", name: "Batch 1" },
        registration: {
          status: "REGISTERED",
          student: {
            admissionNumber: "ADM-001",
            deletedAt: null,
            user: { fullName: "Aarav Sharma" },
          },
        },
      },
    ]);
    const stale = await getExaminationResultsPreview(makeCtx(), EXAM_ID);
    expect(stale.status).toBe("OK");
    if (stale.status === "OK") {
      expect(stale.calculationState).toBe("STALE");
      expect(stale.items[0].rowState).toBe("UPDATED_PREVIEW_UNSAVED");
      expect(stale.items[0].totalObtained).toBe(75);
      expect(stale.items[0].outcome).toBe("PASS");
      expect(stale.items[0].subjectBreakdown[0].marksObtained).toBe(75);
    }
  });

  it("blocks FACULTY, cross-branch BRANCH_MANAGER, STUDENT portal, and cross-origin POST on results route", async () => {
    const { GET, POST } = await import(
      "@/app/api/erp/exams/[id]/results/route"
    );

    // 1. FACULTY denied on GET
    mockRequireApiPermission.mockResolvedValueOnce(
      makeCtx({
        roles: ["FACULTY"],
        permissions: [
          PERMISSIONS.EXAMINATIONS_VIEW,
          PERMISSIONS.EXAMINATIONS_MARKS_ENTRY,
        ],
        isGlobalScope: false,
      })
    );
    const facGet = await GET(
      new Request(`https://erp.test/api/erp/exams/${EXAM_ID}/results`),
      { params: Promise.resolve({ id: EXAM_ID }) }
    );
    expect(facGet.status).toBe(403);

    // 2. Cross-branch BRANCH_MANAGER denied on GET (exam is BRANCH_1, manager assigned only BRANCH_2)
    mockRequireApiPermission.mockResolvedValueOnce(
      makeCtx({
        roles: ["BRANCH_MANAGER"],
        permissions: [
          PERMISSIONS.EXAMINATIONS_VIEW,
          PERMISSIONS.EXAMINATIONS_RESULTS_REVIEW,
        ],
        isGlobalScope: false,
        allowedBranchIds: [BRANCH_2],
      })
    );
    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_ID,
      instituteId: INST_A,
      branchId: BRANCH_1,
      academicYearId: YEAR_1,
      courseId: COURSE_1,
      batchId: BATCH_1,
      code: "EX1",
      name: "Exam 1",
      examType: "MOCK_TEST",
      startDate: new Date("2027-03-10T00:00:00.000Z"),
      endDate: new Date("2027-03-12T00:00:00.000Z"),
      isActive: true,
      resultStatus: "UNDER_REVIEW",
      branch: { id: BRANCH_1, code: "DEL", name: "Delhi" },
      academicYear: { id: YEAR_1, code: "AY27", name: "2026-27" },
      course: { id: COURSE_1, code: "UPSC", title: "UPSC" },
      batch: null,
      subjects: [],
    });
    mockPrisma.examRegistration.findMany.mockResolvedValueOnce([]);
    mockPrisma.examMark.findMany.mockResolvedValueOnce([]);
    mockPrisma.examStudentResult.findMany.mockResolvedValueOnce([]);
    const crossBranchGet = await GET(
      new Request(`https://erp.test/api/erp/exams/${EXAM_ID}/results`),
      { params: Promise.resolve({ id: EXAM_ID }) }
    );
    expect(crossBranchGet.status).toBe(403);

    // 3. Cross-origin POST rejected before service execution
    const crossOriginPost = await POST(
      new Request(`https://erp.test/api/erp/exams/${EXAM_ID}/results`, {
        method: "POST",
        headers: { origin: "https://evil.example" },
      }),
      { params: Promise.resolve({ id: EXAM_ID }) }
    );
    expect(crossOriginPost.status).toBe(403);
  });

  it("deterministically locks student-registered examinations in ascending UUID order", async () => {
    const { lockStudentRegisteredExaminationsInTx } = await import(
      "@/lib/services/examination-phase4"
    );
    const tx = {
      examRegistration: {
        findMany: vi
          .fn()
          .mockResolvedValue([
            { examinationId: EXAM_ID_2 },
            { examinationId: EXAM_ID },
            { examinationId: EXAM_ID_2 },
          ]),
      },
      $queryRaw: vi.fn().mockResolvedValue([{ id: EXAM_ID }]),
    };

    const lockedIds = await lockStudentRegisteredExaminationsInTx(
      tx as unknown as Parameters<typeof lockStudentRegisteredExaminationsInTx>[0],
      INST_A,
      STU_1
    );
    expect(lockedIds).toEqual([EXAM_ID, EXAM_ID_2]);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
  });
});

describe("Stage 4D Phase 5 Step 6: Results Preview UI & RBAC Tab Gating", () => {
  const samplePreview: ExamResultsPreviewOk = {
    status: "OK",
    examination: {
      id: EXAM_ID,
      code: "PRELIMS-2027",
      name: "UPSC Prelims Mock 2027",
      examType: "MOCK_TEST",
      startDate: "2027-03-10",
      endDate: "2027-03-12",
      isActive: true,
      resultStatus: "UNDER_REVIEW",
      branch: { id: BRANCH_1, code: "DEL", name: "Delhi" },
      academicYear: { id: YEAR_1, code: "AY27", name: "2026-27" },
      course: { id: COURSE_1, code: "UPSC", title: "UPSC CSE" },
      batch: { id: BATCH_1, code: "B1", name: "Morning Batch" },
    },
    capabilities: {
      hasAnyRole: true,
      canPreviewResults: true,
      canCalculateResults: true,
      isPortalOnlyView: false,
    },
    calculationState: "NOT_CALCULATED",
    canComputePreview: true,
    canCalculateNow: true,
    calculationBlockReason: null,
    isStale: false,
    staleReasons: [],
    unexpectedOrphanResults: [],
    subjects: [
      {
        id: SUBJ_1,
        subjectCode: "GS1",
        subjectName: "GS Paper I",
        maxMarks: 100,
        passingMarks: 35,
        displayOrder: 1,
      },
    ],
    availableBatches: [{ id: BATCH_1, code: "B1", name: "Morning Batch" }],
    summary: {
      activeRegisteredCount: 1,
      subjectCount: 1,
      persistedResultCount: 0,
      previewableStudentCount: 1,
      blockedStudentCount: 0,
      passCount: 1,
      failCount: 0,
      absentCount: 0,
      exemptCount: 0,
      passRatePercentage: 100,
      averagePercentage: 75,
      highestPercentage: 75,
      latestCalculatedAt: null,
    },
    items: [
      {
        registrationId: REG_1,
        studentId: STU_1,
        admissionNumber: "ADM-001",
        rollNumber: "101",
        studentName: "Aarav Sharma",
        batch: { id: BATCH_1, code: "B1", name: "Morning Batch" },
        rowState: "UNSAVED_PREVIEW",
        isPersisted: false,
        calculatedAt: null,
        totalObtained: 75,
        totalMaxMarks: 100,
        percentage: 75,
        outcome: "PASS",
        evaluatedSubjectCount: 1,
        absentSubjectCount: 0,
        exemptSubjectCount: 0,
        passedSubjectCount: 1,
        failedSubjectCount: 0,
        blockerMessage: null,
        subjectBreakdown: [
          {
            examSubjectId: SUBJ_1,
            subjectCode: "GS1",
            subjectName: "GS Paper I",
            maxMarks: 100,
            maxMarksString: "100.00",
            passingMarks: 35,
            passingMarksString: "35.00",
            markStatus: "EVALUATED",
            marksObtained: 75,
            marksObtainedString: "75.00",
            subjectOutcome: "PASS",
            includedInTotals: true,
          },
        ],
      },
    ],
    totalCount: 1,
    page: 1,
    pageSize: 25,
    totalPages: 1,
  };

  it("renders NOT_CALCULATED temporary preview, STALE Updated Preview, and blocks FACULTY/portal users", () => {
    const uncalcHtml = renderToStaticMarkup(
      <ResultsPreviewTab
        examinationId={EXAM_ID}
        capabilities={samplePreview.capabilities}
        isPortalOnlyView={false}
        initialPreview={samplePreview}
      />
    );
    expect(uncalcHtml).toContain("Uncalculated Live Preview (Not Yet Saved)");
    expect(uncalcHtml).toContain("Calculate Results");
    expect(uncalcHtml).toContain("Aarav Sharma");
    expect(uncalcHtml).not.toContain("Publish Results");
    expect(uncalcHtml).not.toContain("Approve Results");

    const stalePreview: ExamResultsPreviewOk = {
      ...samplePreview,
      calculationState: "STALE",
      isStale: true,
      staleReasons: [
        "1 student result(s) differ from current marks, passing criteria, or enrollment batch allocation.",
      ],
      summary: {
        ...samplePreview.summary,
        persistedResultCount: 1,
      },
      items: [
        {
          ...samplePreview.items[0],
          rowState: "UPDATED_PREVIEW_UNSAVED",
        },
      ],
    };
    const staleHtml = renderToStaticMarkup(
      <ResultsPreviewTab
        examinationId={EXAM_ID}
        capabilities={samplePreview.capabilities}
        isPortalOnlyView={false}
        initialPreview={stalePreview}
      />
    );
    expect(staleHtml).toContain("Updated Preview – Not Yet Saved");
    expect(staleHtml).toContain("Recalculate Results");

    const facultyHtml = renderToStaticMarkup(
      <ResultsPreviewTab
        examinationId={EXAM_ID}
        capabilities={{
          hasAnyRole: true,
          canPreviewResults: false,
          canCalculateResults: false,
          isPortalOnlyView: false,
        }}
        isPortalOnlyView={false}
        initialPreview={samplePreview}
      />
    );
    expect(facultyHtml).toContain("Results Calculation &amp; Preview Restricted");
    expect(facultyHtml).not.toContain("Aarav Sharma");
  });

  it("hides Results Preview tab on ExaminationDetailView for FACULTY and portal users", () => {
    const baseDetailProps = {
      examination: {
        id: EXAM_ID,
        code: "PRELIMS-2027",
        name: "UPSC Prelims Mock 2027",
        examType: "MOCK_TEST" as const,
        description: null,
        startDate: "2027-03-10",
        endDate: "2027-03-12",
        registrationDeadline: null,
        isActive: true,
        resultStatus: "UNDER_REVIEW" as const,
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
        publishedAt: null,
        counts: {
          subjects: 1,
          registrations: 1,
          marks: 1,
          studentResults: 0,
        },
        auditLogs: [],
      },
      branches: [],
      academicYears: [],
      courses: [],
      batches: [],
      examBatches: [],
      initialSubjects: [],
      initialCrossExamConflicts: [],
      initialRegistrations: {
        items: [],
        totalCount: 0,
        page: 1,
        pageSize: 25,
        totalPages: 1,
        summary: { registeredCount: 0, cancelledCount: 0 },
      },
      canManage: false,
      canRegisterStudents: false,
      canAudit: false,
      hierarchyLocked: true,
    };

    const facultyDetail = renderToStaticMarkup(
      <ExaminationDetailView
        {...baseDetailProps}
        isPortalOnlyView={false}
        resultsCapabilities={{
          hasAnyRole: true,
          canPreviewResults: false,
          canCalculateResults: false,
          isPortalOnlyView: false,
        }}
        initialResultsPreview={samplePreview}
      />
    );
    expect(facultyDetail).not.toContain("Results Preview (0)");

    const reviewerDetail = renderToStaticMarkup(
      <ExaminationDetailView
        {...baseDetailProps}
        isPortalOnlyView={false}
        resultsCapabilities={samplePreview.capabilities}
        initialResultsPreview={samplePreview}
      />
    );
    expect(reviewerDetail).toContain("Results Preview (0)");
  });
});
