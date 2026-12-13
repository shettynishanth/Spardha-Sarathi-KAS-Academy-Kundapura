import { describe, expect, it } from "vitest";
import { PERMISSIONS, ROLE_DEFINITIONS } from "@/lib/auth/permissions";
import type { AuthContext } from "@/lib/auth/scope";
import {
  examMarkCorrectionSchema,
  examMarkHistoryFilterSchema,
  examMarkSingleEntrySchema,
  examMarksBulkDraftSchema,
  examMarksSubmitSchema,
  examReturnForCorrectionSchema,
  examStartReviewSchema,
  examSubjectMarksSubmitSchema,
  MAX_BULK_MARK_ENTRIES,
  validateMarksAgainstSubjectMax,
} from "@/lib/validations/stage4d-phase5";
import {
  canFacultyAccessRegisteredStudentInExam,
  doesFacultySubjectMatch,
  evaluateExaminationMarksSubmissionReadiness,
  evaluateExamMarkEditPolicy,
  evaluateFacultyExamSubjectAccess,
  evaluateOptimisticMarkVersion,
  evaluateResubmitReturnedMarksPolicy,
  evaluateReturnForCorrectionPolicy,
  evaluateStartMarksReviewPolicy,
  evaluateSubjectMarksReadiness,
  resolveExamMarksActorCapabilities,
} from "@/lib/services/examination-marks-scope";

const INST_A = "11111111-1111-4111-8111-111111111111";
const INST_B = "22222222-2222-4222-8222-222222222222";
const BRANCH_A1 = "33333333-3333-4333-8333-333333333331";
const YEAR_A1 = "44444444-4444-4444-8444-444444444441";
const COURSE_A1 = "55555555-5555-4555-8555-555555555551";
const BATCH_A1 = "66666666-6666-4666-8666-666666666661";
const BATCH_A2 = "66666666-6666-4666-8666-666666666662";
const EXAM_A1 = "77777777-7777-4777-8777-777777777771";
const SUBJ_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const REG_1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const REG_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const REG_3 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3";
const MARK_1 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const STU_1 = "99999999-9999-4999-8999-999999999991";
const STU_2 = "99999999-9999-4999-8999-999999999992";
const STU_3 = "99999999-9999-4999-8999-999999999993";

function permsForRole(roleCode: (typeof ROLE_DEFINITIONS)[number]["code"]) {
  return (
    ROLE_DEFINITIONS.find((r) => r.code === roleCode)?.permissions ?? []
  );
}

function makeCtx(overrides: Partial<AuthContext> = {}): AuthContext {
  return {
    userId: "88888888-8888-4888-8888-888888888881",
    authUserId: "auth-1",
    email: "actor@inst-a.test",
    fullName: "Actor A",
    instituteId: INST_A,
    instituteName: "Institute A",
    instituteShortName: "InstA",
    defaultBranchId: BRANCH_A1,
    roles: ["FACULTY"],
    permissions: permsForRole("FACULTY"),
    isGlobalScope: false,
    allowedBranchIds: [BRANCH_A1],
    studentId: null,
    staffId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
    facultyId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1",
    guardianId: null,
    wardStudentIds: [],
    ...overrides,
  };
}

describe("Stage 4D Phase 5 Step 2 — Marks Validation Schemas", () => {
  it("preserves null/blank vs numeric 0 and validates precision, negatives, and ABSENT/EXEMPT", () => {
    // Draft EVALUATED with null or blank "" stays null (missing), while "0" becomes numeric 0
    const draftBlank = examMarkSingleEntrySchema.safeParse({
      examinationId: EXAM_A1,
      examSubjectId: SUBJ_1,
      registrationId: REG_1,
      studentId: STU_1,
      status: "EVALUATED",
      marksObtained: "",
      isDraft: true,
    });
    expect(draftBlank.success).toBe(true);
    if (draftBlank.success) {
      expect(draftBlank.data.marksObtained).toBeNull();
    }

    const draftZero = examMarkSingleEntrySchema.safeParse({
      examinationId: EXAM_A1,
      examSubjectId: SUBJ_1,
      registrationId: REG_1,
      studentId: STU_1,
      status: "EVALUATED",
      marksObtained: "0",
      isDraft: true,
    });
    expect(draftZero.success).toBe(true);
    if (draftZero.success) {
      expect(draftZero.data.marksObtained).toBe(0);
    }

    // Submitted EVALUATED rejects null, accepts explicit 0
    const submittedNull = examMarkSingleEntrySchema.safeParse({
      examinationId: EXAM_A1,
      examSubjectId: SUBJ_1,
      registrationId: REG_1,
      studentId: STU_1,
      status: "EVALUATED",
      marksObtained: null,
      isDraft: false,
    });
    expect(submittedNull.success).toBe(false);

    const submittedZero = examMarkSingleEntrySchema.safeParse({
      examinationId: EXAM_A1,
      examSubjectId: SUBJ_1,
      registrationId: REG_1,
      studentId: STU_1,
      status: "EVALUATED",
      marksObtained: 0,
      isDraft: false,
    });
    expect(submittedZero.success).toBe(true);

    // ABSENT & EXEMPT require null marks (0 or numeric marks rejected)
    expect(
      examMarkSingleEntrySchema.safeParse({
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        registrationId: REG_1,
        studentId: STU_1,
        status: "ABSENT",
        marksObtained: 0,
      }).success
    ).toBe(false);

    expect(
      examMarkSingleEntrySchema.safeParse({
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        registrationId: REG_1,
        studentId: STU_1,
        status: "EXEMPT",
        marksObtained: null,
        isDraft: false,
      }).success
    ).toBe(true);

    // Rejects negative marks, > 2 decimal places, and booleans
    for (const bad of [-0.01, 45.125, true, "not-a-number"]) {
      expect(
        examMarkSingleEntrySchema.safeParse({
          examinationId: EXAM_A1,
          examSubjectId: SUBJ_1,
          registrationId: REG_1,
          studentId: STU_1,
          status: "EVALUATED",
          marksObtained: bad,
        }).success
      ).toBe(false);
    }

    // Subject maximum enforcement
    expect(validateMarksAgainstSubjectMax(100, 100).valid).toBe(true);
    expect(validateMarksAgainstSubjectMax(100.5, 100).valid).toBe(false);
    expect(validateMarksAgainstSubjectMax(0, 100).valid).toBe(true);
    expect(validateMarksAgainstSubjectMax(null, 100).valid).toBe(true);
  });

  it("validates bulk draft, submission, review, return, correction, and history filter schemas", () => {
    expect(MAX_BULK_MARK_ENTRIES).toBe(500);

    // Duplicate registration/student in bulk rejected
    const dupBulk = examMarksBulkDraftSchema.safeParse({
      examinationId: EXAM_A1,
      examSubjectId: SUBJ_1,
      entries: [
        {
          registrationId: REG_1,
          studentId: STU_1,
          status: "EVALUATED",
          marksObtained: 82.5,
        },
        {
          registrationId: REG_1,
          studentId: STU_1,
          status: "ABSENT",
          marksObtained: null,
        },
      ],
    });
    expect(dupBulk.success).toBe(false);

    // Subject submit inline entries reject EVALUATED + null
    expect(
      examSubjectMarksSubmitSchema.safeParse({
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        entries: [
          {
            registrationId: REG_1,
            studentId: STU_1,
            status: "EVALUATED",
            marksObtained: null,
          },
        ],
      }).success
    ).toBe(false);

    expect(
      examMarksSubmitSchema.safeParse({ examinationId: EXAM_A1 }).success
    ).toBe(true);
    expect(
      examStartReviewSchema.safeParse({ examinationId: EXAM_A1 }).success
    ).toBe(true);

    // Return-for-correction & mark correction require trimmed reason >= 3 chars
    expect(
      examReturnForCorrectionSchema.safeParse({
        examinationId: EXAM_A1,
        reason: "  no ",
      }).success
    ).toBe(false);
    expect(
      examReturnForCorrectionSchema.safeParse({
        examinationId: EXAM_A1,
        reason: "Totals mismatch on GS1",
      }).success
    ).toBe(true);

    expect(
      examMarkCorrectionSchema.safeParse({
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        markId: MARK_1,
        status: "EVALUATED",
        marksObtained: 78.25,
        reason: "ab",
      }).success
    ).toBe(false);

    expect(
      examMarkCorrectionSchema.safeParse({
        examinationId: EXAM_A1,
        examSubjectId: SUBJ_1,
        markId: MARK_1,
        status: "EVALUATED",
        marksObtained: 78.25,
        reason: "Recounted answer sheet Q4 (+4 marks)",
        expectedUpdatedAt: "2027-03-10T10:15:30.000Z",
      }).success
    ).toBe(true);

    // History filters accept ALL -> undefined & reject invalid UUIDs
    const histValid = examMarkHistoryFilterSchema.safeParse({
      examinationId: EXAM_A1,
      examSubjectId: "ALL",
      studentId: STU_1,
      page: "2",
      pageSize: "20",
    });
    expect(histValid.success).toBe(true);
    if (histValid.success) {
      expect(histValid.data.examSubjectId).toBeUndefined();
      expect(histValid.data.studentId).toBe(STU_1);
    }
    expect(
      examMarkHistoryFilterSchema.safeParse({
        examinationId: EXAM_A1,
        studentId: "bad-uuid",
      }).success
    ).toBe(false);
  });
});

describe("Stage 4D Phase 5 Step 2 — Capabilities & Faculty Assignment Rules", () => {
  it("resolves exact actor capabilities across roles and denies portal actors", () => {
    // Empty roles fail closed
    expect(
      resolveExamMarksActorCapabilities(
        makeCtx({ roles: [], permissions: [] })
      )
    ).toMatchObject({
      hasAnyRole: false,
      canViewMarks: false,
      canEnterMarks: false,
      canCorrectMarks: false,
      canReviewMarks: false,
      canApproveResults: false,
      canPublishResults: false,
      isPortalOnlyView: false,
    });

    // FACULTY
    expect(
      resolveExamMarksActorCapabilities(
        makeCtx({ roles: ["FACULTY"], permissions: permsForRole("FACULTY") })
      )
    ).toEqual({
      hasAnyRole: true,
      canViewMarks: true,
      canEnterMarks: true,
      canCorrectMarks: false,
      canReviewMarks: false,
      canApproveResults: false,
      canPublishResults: false,
      isPortalOnlyView: false,
      requiresFacultyAssignmentFilter: true,
    });

    // PRINCIPAL: review/approve/publish, NOT marks entry/correct
    expect(
      resolveExamMarksActorCapabilities(
        makeCtx({
          roles: ["PRINCIPAL"],
          permissions: permsForRole("PRINCIPAL"),
          isGlobalScope: true,
        })
      )
    ).toEqual({
      hasAnyRole: true,
      canViewMarks: true,
      canEnterMarks: false,
      canCorrectMarks: false,
      canReviewMarks: true,
      canApproveResults: true,
      canPublishResults: true,
      isPortalOnlyView: false,
      requiresFacultyAssignmentFilter: false,
    });

    // BRANCH_MANAGER: view/enter/correct/review, NOT approve/publish
    expect(
      resolveExamMarksActorCapabilities(
        makeCtx({
          roles: ["BRANCH_MANAGER"],
          permissions: permsForRole("BRANCH_MANAGER"),
        })
      )
    ).toEqual({
      hasAnyRole: true,
      canViewMarks: true,
      canEnterMarks: true,
      canCorrectMarks: true,
      canReviewMarks: true,
      canApproveResults: false,
      canPublishResults: false,
      isPortalOnlyView: false,
      requiresFacultyAssignmentFilter: false,
    });

    // STUDENT / PARENT portal roles NEVER receive staff marks capabilities even with tampered permissions
    for (const portalRole of ["STUDENT", "PARENT"] as const) {
      expect(
        resolveExamMarksActorCapabilities(
          makeCtx({
            roles: [portalRole],
            permissions: Object.values(PERMISSIONS),
            isGlobalScope: false,
          })
        )
      ).toEqual({
        hasAnyRole: true,
        canViewMarks: false,
        canEnterMarks: false,
        canCorrectMarks: false,
        canReviewMarks: false,
        canApproveResults: false,
        canPublishResults: false,
        isPortalOnlyView: true,
        requiresFacultyAssignmentFilter: false,
      });
    }
  });

  it("enforces batch-scoped, course-wide, and subject-matched faculty assignments", () => {
    // Subject matching: code, name, null unrestricted, whitespace rejected
    expect(
      doesFacultySubjectMatch(" gs1 ", {
        subjectCode: "GS1",
        subjectName: "General Studies Paper I",
      })
    ).toBe(true);
    expect(
      doesFacultySubjectMatch("general studies paper i", {
        subjectCode: "GS1",
        subjectName: "General Studies Paper I",
      })
    ).toBe(true);
    expect(
      doesFacultySubjectMatch(null, {
        subjectCode: "CSAT",
        subjectName: "CSAT Paper II",
      })
    ).toBe(true);
    expect(
      doesFacultySubjectMatch("   ", {
        subjectCode: "GS1",
        subjectName: "General Studies Paper I",
      })
    ).toBe(false);
    expect(
      doesFacultySubjectMatch("CSAT", {
        subjectCode: "GS1",
        subjectName: "General Studies Paper I",
      })
    ).toBe(false);

    const facultyCaps = resolveExamMarksActorCapabilities(makeCtx());
    const baseExam = {
      instituteId: INST_A,
      branchId: BRANCH_A1,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      batchId: BATCH_A1 as string | null,
    };

    // Batch-scoped: assigned batch + matching subject allowed
    const okBatchScoped = evaluateFacultyExamSubjectAccess({
      actorInstituteId: INST_A,
      actorFacultyId: "fac-1",
      actorCanAccessExamBranch: true,
      capabilities: facultyCaps,
      examination: baseExam,
      examSubject: { subjectCode: "GS1", subjectName: "General Studies Paper I" },
      facultyAssignments: [
        {
          batchId: BATCH_A1,
          branchId: BRANCH_A1,
          academicYearId: YEAR_A1,
          courseId: COURSE_A1,
          subject: "GS1",
        },
      ],
    });
    expect(okBatchScoped).toEqual({
      allowed: true,
      restrictedBatchIds: [BATCH_A1],
    });

    // Batch-scoped: assigned ONLY to BATCH_A2 -> denied
    const wrongBatch = evaluateFacultyExamSubjectAccess({
      actorInstituteId: INST_A,
      actorFacultyId: "fac-1",
      actorCanAccessExamBranch: true,
      capabilities: facultyCaps,
      examination: baseExam,
      examSubject: { subjectCode: "GS1", subjectName: "General Studies Paper I" },
      facultyAssignments: [
        {
          batchId: BATCH_A2,
          branchId: BRANCH_A1,
          academicYearId: YEAR_A1,
          courseId: COURSE_A1,
          subject: null,
        },
      ],
    });
    expect(wrongBatch.allowed).toBe(false);

    // Course-wide exam: faculty restricted strictly to matching assigned batch
    const courseWideAccess = evaluateFacultyExamSubjectAccess({
      actorInstituteId: INST_A,
      actorFacultyId: "fac-1",
      actorCanAccessExamBranch: true,
      capabilities: facultyCaps,
      examination: { ...baseExam, batchId: null },
      examSubject: { subjectCode: "GS1", subjectName: "General Studies Paper I" },
      facultyAssignments: [
        {
          batchId: BATCH_A1,
          branchId: BRANCH_A1,
          academicYearId: YEAR_A1,
          courseId: COURSE_A1,
          subject: null,
        },
        {
          batchId: BATCH_A2,
          branchId: BRANCH_A1,
          academicYearId: YEAR_A1,
          courseId: COURSE_A1,
          subject: "CSAT", // does not match GS1!
        },
      ],
    });
    expect(courseWideAccess).toEqual({
      allowed: true,
      restrictedBatchIds: [BATCH_A1],
    });

    expect(
      canFacultyAccessRegisteredStudentInExam({
        restrictedBatchIds: courseWideAccess.restrictedBatchIds,
        examBatchId: null,
        studentEligibleBatchIds: [BATCH_A1],
      })
    ).toBe(true);
    expect(
      canFacultyAccessRegisteredStudentInExam({
        restrictedBatchIds: courseWideAccess.restrictedBatchIds,
        examBatchId: null,
        studentEligibleBatchIds: [BATCH_A2],
      })
    ).toBe(false);

    // Foreign institute rejected
    expect(
      evaluateFacultyExamSubjectAccess({
        actorInstituteId: INST_B,
        actorFacultyId: "fac-1",
        actorCanAccessExamBranch: true,
        capabilities: facultyCaps,
        examination: baseExam,
        examSubject: { subjectCode: "GS1", subjectName: "General Studies Paper I" },
        facultyAssignments: [],
      }).allowed
    ).toBe(false);
  });
});

describe("Stage 4D Phase 5 Step 2 — Readiness, Workflow, Corrections & Concurrency", () => {
  it("computes subject submission readiness across REGISTERED rows only and detects missing marks", () => {
    // Zero active registered students -> NOT_STARTED, cannot submit
    const emptyRes = evaluateSubjectMarksReadiness({
      registrations: [{ id: REG_1, studentId: STU_1, status: "CANCELLED" }],
      marks: [],
    });
    expect(emptyRes.progressStatus).toBe("NOT_STARTED");
    expect(emptyRes.canSubmitSubject).toBe(false);
    expect(emptyRes.registeredCount).toBe(0);

    // No marks recorded yet -> NOT_STARTED
    expect(
      evaluateSubjectMarksReadiness({
        registrations: [{ id: REG_1, studentId: STU_1, status: "REGISTERED" }],
        marks: [],
      }).progressStatus
    ).toBe("NOT_STARTED");

    // EVALUATED + null counts as missing -> DRAFT_IN_PROGRESS
    const partialRes = evaluateSubjectMarksReadiness({
      registrations: [
        { id: REG_1, studentId: STU_1, status: "REGISTERED" },
        { id: REG_2, studentId: STU_2, status: "REGISTERED" },
        { id: REG_3, studentId: STU_3, status: "CANCELLED" },
      ],
      marks: [
        {
          registrationId: REG_1,
          studentId: STU_1,
          status: "EVALUATED",
          marksObtained: null,
          isDraft: true,
        },
      ],
    });
    expect(partialRes.progressStatus).toBe("DRAFT_IN_PROGRESS");
    expect(partialRes.missingCount).toBe(2);
    expect(partialRes.missingRegistrationIds).toEqual([REG_1, REG_2]);
    expect(partialRes.canSubmitSubject).toBe(false);

    // EVALUATED 0 + ABSENT + EXEMPT drafts -> complete READY_TO_SUBMIT (ignores CANCELLED)
    const readyRes = evaluateSubjectMarksReadiness({
      registrations: [
        { id: REG_1, studentId: STU_1, status: "REGISTERED" },
        { id: REG_2, studentId: STU_2, status: "REGISTERED" },
        { id: REG_3, studentId: STU_3, status: "REGISTERED" },
      ],
      marks: [
        {
          registrationId: REG_1,
          studentId: STU_1,
          status: "EVALUATED",
          marksObtained: 0,
          isDraft: true,
        },
        {
          registrationId: REG_2,
          studentId: STU_2,
          status: "ABSENT",
          marksObtained: null,
          isDraft: true,
        },
        {
          registrationId: REG_3,
          studentId: STU_3,
          status: "EXEMPT",
          marksObtained: null,
          isDraft: true,
        },
      ],
    });
    expect(readyRes.progressStatus).toBe("READY_TO_SUBMIT");
    expect(readyRes.isComplete).toBe(true);
    expect(readyRes.canSubmitSubject).toBe(true);
    expect(readyRes.evaluatedCount).toBe(1);
    expect(readyRes.absentCount).toBe(1);
    expect(readyRes.exemptCount).toBe(1);

    // All submitted (isDraft: false) -> SUBMITTED
    const submittedRes = evaluateSubjectMarksReadiness({
      registrations: [{ id: REG_1, studentId: STU_1, status: "REGISTERED" }],
      marks: [
        {
          registrationId: REG_1,
          studentId: STU_1,
          status: "EVALUATED",
          marksObtained: 0,
          isDraft: false,
        },
      ],
    });
    expect(submittedRes.progressStatus).toBe("SUBMITTED");
    expect(submittedRes.canSubmitSubject).toBe(false);
  });

  it("enforces workflow mark-editing locks, correction permissions, and transition rules", () => {
    const facultyCaps = resolveExamMarksActorCapabilities(makeCtx());
    const bmCaps = resolveExamMarksActorCapabilities(
      makeCtx({
        roles: ["BRANCH_MANAGER"],
        permissions: permsForRole("BRANCH_MANAGER"),
      })
    );
    const principalCaps = resolveExamMarksActorCapabilities(
      makeCtx({
        roles: ["PRINCIPAL"],
        permissions: permsForRole("PRINCIPAL"),
        isGlobalScope: true,
      })
    );

    // DRAFT allows Faculty draft save unless row was already submitted
    expect(
      evaluateExamMarkEditPolicy({
        resultStatus: "DRAFT",
        operation: "DRAFT_SAVE",
        capabilities: facultyCaps,
        subjectMaxMarks: 100,
        candidateMark: {
          status: "EVALUATED",
          marksObtained: 85,
          existingIsDraft: true,
        },
      }).allowed
    ).toBe(true);

    expect(
      evaluateExamMarkEditPolicy({
        resultStatus: "DRAFT",
        operation: "DRAFT_SAVE",
        capabilities: facultyCaps,
        subjectMaxMarks: 100,
        candidateMark: {
          status: "EVALUATED",
          marksObtained: 85,
          existingIsDraft: false,
        },
      }).allowed
    ).toBe(false);

    // RETURNED_FOR_CORRECTION denies Faculty draft-edit, allows Branch Manager correction with reason
    expect(
      evaluateExamMarkEditPolicy({
        resultStatus: "RETURNED_FOR_CORRECTION",
        operation: "DRAFT_SAVE",
        capabilities: facultyCaps,
      }).allowed
    ).toBe(false);

    expect(
      evaluateExamMarkEditPolicy({
        resultStatus: "RETURNED_FOR_CORRECTION",
        operation: "CORRECT",
        capabilities: facultyCaps,
        correctionReason: "Faculty trying without MARKS_CORRECT",
      }).allowed
    ).toBe(false);

    expect(
      evaluateExamMarkEditPolicy({
        resultStatus: "RETURNED_FOR_CORRECTION",
        operation: "CORRECT",
        capabilities: bmCaps,
        subjectMaxMarks: 100,
        candidateMark: { status: "EVALUATED", marksObtained: 92 },
        correctionReason: "Corrected totaling error",
      })
    ).toEqual({ allowed: true, requiresImmutableHistory: true });

    // Missing correction reason rejected
    expect(
      evaluateExamMarkEditPolicy({
        resultStatus: "MARKS_SUBMITTED",
        operation: "CORRECT",
        capabilities: bmCaps,
        correctionReason: "ok",
      }).allowed
    ).toBe(false);

    // APPROVED and PUBLISHED hard-lock ALL edits and corrections even for Branch Manager / Admin
    for (const lockedStatus of ["APPROVED", "PUBLISHED"] as const) {
      for (const op of ["DRAFT_SAVE", "SUBJECT_SUBMIT", "CORRECT"] as const) {
        expect(
          evaluateExamMarkEditPolicy({
            resultStatus: lockedStatus,
            operation: op,
            capabilities: bmCaps,
            subjectMaxMarks: 100,
            candidateMark: { status: "EVALUATED", marksObtained: 50 },
            correctionReason: "Should never succeed",
          }).allowed
        ).toBe(false);
      }
    }

    // Examination submission readiness + unassigned faculty batch block + review transitions
    const readySubject = evaluateSubjectMarksReadiness({
      registrations: [{ id: REG_1, studentId: STU_1, status: "REGISTERED" }],
      marks: [
        {
          registrationId: REG_1,
          studentId: STU_1,
          status: "EVALUATED",
          marksObtained: 75,
          isDraft: false,
        },
      ],
    });

    expect(
      evaluateExaminationMarksSubmissionReadiness({
        resultStatus: "DRAFT",
        isActive: true,
        capabilities: facultyCaps,
        subjects: [
          { subjectId: SUBJ_1, subjectCode: "GS1", readiness: readySubject },
        ],
        hasUnassignedBatchOutstandingMarks: true,
      }).allowed
    ).toBe(false);

    expect(
      evaluateExaminationMarksSubmissionReadiness({
        resultStatus: "DRAFT",
        isActive: true,
        capabilities: facultyCaps,
        subjects: [
          { subjectId: SUBJ_1, subjectCode: "GS1", readiness: readySubject },
        ],
        hasUnassignedBatchOutstandingMarks: false,
      }).allowed
    ).toBe(true);

    // Review transitions: Principal allowed; Faculty denied
    expect(
      evaluateStartMarksReviewPolicy({
        resultStatus: "MARKS_SUBMITTED",
        capabilities: principalCaps,
      }).allowed
    ).toBe(true);
    expect(
      evaluateStartMarksReviewPolicy({
        resultStatus: "MARKS_SUBMITTED",
        capabilities: facultyCaps,
      }).allowed
    ).toBe(false);

    expect(
      evaluateReturnForCorrectionPolicy({
        resultStatus: "UNDER_REVIEW",
        capabilities: principalCaps,
        reason: "Missing verification on Paper 2",
      }).allowed
    ).toBe(true);
    expect(
      evaluateReturnForCorrectionPolicy({
        resultStatus: "UNDER_REVIEW",
        capabilities: principalCaps,
        reason: "no",
      }).allowed
    ).toBe(false);

    expect(
      evaluateResubmitReturnedMarksPolicy({
        resultStatus: "RETURNED_FOR_CORRECTION",
        isActive: true,
        capabilities: bmCaps,
        subjects: [
          { subjectId: SUBJ_1, subjectCode: "GS1", readiness: readySubject },
        ],
      }).allowed
    ).toBe(true);
  });

  it("rejects stale or mismatched optimistic concurrency updatedAt version tokens", () => {
    const ts = new Date("2027-03-10T09:15:00.123Z");

    // Brand new row without token -> valid; supplying stale token for nonexistent row -> rejected
    expect(
      evaluateOptimisticMarkVersion({
        existingUpdatedAt: null,
        expectedUpdatedAt: null,
      }).valid
    ).toBe(true);
    expect(
      evaluateOptimisticMarkVersion({
        existingUpdatedAt: null,
        expectedUpdatedAt: ts.toISOString(),
      }).valid
    ).toBe(false);

    // Existing row without token or mismatched timestamp -> rejected; exact ISO match -> valid
    expect(
      evaluateOptimisticMarkVersion({
        existingUpdatedAt: ts,
        expectedUpdatedAt: null,
      }).valid
    ).toBe(false);
    expect(
      evaluateOptimisticMarkVersion({
        existingUpdatedAt: ts,
        expectedUpdatedAt: "2027-03-10T09:15:00.000Z",
      }).valid
    ).toBe(false);
    expect(
      evaluateOptimisticMarkVersion({
        existingUpdatedAt: ts,
        expectedUpdatedAt: ts.toISOString(),
      }).valid
    ).toBe(true);
  });
});
