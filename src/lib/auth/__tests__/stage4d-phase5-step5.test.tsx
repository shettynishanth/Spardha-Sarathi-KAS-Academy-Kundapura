import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type {
  ExamMarkRosterRowDto,
  ExamSubjectWorkspaceItem,
} from "@/lib/services/examination-marks";
import type { ExamMarkCorrectionHistoryDto } from "@/lib/services/examination-marks-review";
import type { ExamMarksActorCapabilities } from "@/lib/services/examination-marks-scope";
import type { ExamResultStatusValue } from "@/lib/validations/stage4d";
import {
  buildDirtyDraftEntries,
  buildDraftRowStateMap,
  computeWorkspaceOverallSummary,
  filterMarksRosterRows,
  isRosterRowMissingMark,
  parseDraftMarksInput,
} from "@/components/erp/exams/exam-phase5-utils";
import {
  FacultyMarksEntryPanel,
  type ExamMarksWorkspaceOk,
} from "@/components/erp/exams/FacultyMarksEntryPanel";
import { MarksReviewTab } from "@/components/erp/exams/MarksReviewTab";
import { MarkCorrectionHistoryPanel } from "@/components/erp/exams/MarkCorrectionHistoryPanel";
import { CorrectMarkDialog } from "@/components/erp/exams/CorrectMarkDialog";
import { MarksEvaluationTab } from "@/components/erp/exams/MarksEvaluationTab";
import { ExaminationDetailView } from "@/components/erp/exams/ExaminationDetailView";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock("@/app/erp/exams/actions", () => ({
  toggleExaminationActiveAction: vi.fn(),
  createExaminationAction: vi.fn(),
  updateExaminationAction: vi.fn(),
  createExamSubjectAction: vi.fn(),
  updateExamSubjectAction: vi.fn(),
  deleteExamSubjectAction: vi.fn(),
  reorderExamSubjectsAction: vi.fn(),
  registerExamStudentAction: vi.fn(),
  bulkRegisterExamStudentsAction: vi.fn(),
  cancelExamRegistrationAction: vi.fn(),
  reactivateExamRegistrationAction: vi.fn(),
  saveDraftExamMarksAction: vi.fn(),
  submitSubjectExamMarksAction: vi.fn(),
  submitExaminationMarksAction: vi.fn(),
  startExaminationMarksReviewAction: vi.fn(),
  returnExaminationMarksForCorrectionAction: vi.fn(),
  correctSubmittedExamMarkAction: vi.fn(),
  resubmitReturnedExaminationMarksAction: vi.fn(),
}));

const EXAM_ID = "77777777-7777-4777-8777-777777777771";
const SUBJ_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const SUBJ_2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const REG_1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const REG_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const REG_3 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3";
const STU_1 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const STU_2 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
const STU_3 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc3";
const MARK_1 = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const MARK_2 = "dddddddd-dddd-4ddd-8ddd-ddddddddddd2";
const BATCH_1 = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
const USER_1 = "11111111-1111-4111-8111-111111111111";

const SUBJECTS: ExamSubjectWorkspaceItem[] = [
  {
    id: SUBJ_1,
    subjectCode: "GS1",
    subjectName: "General Studies Paper I",
    maxMarks: 100,
    passingMarks: 35,
    examDate: "2027-03-10",
    displayOrder: 1,
    facultyAllowed: true,
    readiness: {
      progressStatus: "DRAFT_IN_PROGRESS",
      registeredCount: 3,
      recordedCount: 2,
      evaluatedCount: 1,
      absentCount: 1,
      exemptCount: 0,
      draftCount: 2,
      submittedCount: 0,
      missingCount: 1,
      missingRegistrationIds: [REG_3],
      isComplete: false,
      canSubmitSubject: false,
      reason: "1 registered candidate still has missing marks.",
    },
  },
  {
    id: SUBJ_2,
    subjectCode: "CSAT",
    subjectName: "CSAT Paper II",
    maxMarks: 200,
    passingMarks: 66,
    examDate: "2027-03-11",
    displayOrder: 2,
    facultyAllowed: false,
    readiness: {
      progressStatus: "SUBMITTED",
      registeredCount: 3,
      recordedCount: 3,
      evaluatedCount: 3,
      absentCount: 0,
      exemptCount: 0,
      draftCount: 0,
      submittedCount: 3,
      missingCount: 0,
      missingRegistrationIds: [],
      isComplete: true,
      canSubmitSubject: false,
      reason: "Subject marks are already submitted.",
    },
  },
];

const SAMPLE_ROSTER: ExamMarkRosterRowDto[] = [
  {
    registrationId: REG_1,
    studentId: STU_1,
    admissionNumber: "ADM-2027-001",
    rollNumber: "101",
    studentName: "Aarav Sharma",
    batch: { id: BATCH_1, code: "B1", name: "Morning Batch" },
    mark: {
      id: MARK_1,
      status: "EVALUATED",
      marksObtained: 0,
      remarks: "Attempted all sections cleanly",
      isDraft: true,
      enteredBy: { id: USER_1, fullName: "Prof. Nair" },
      submittedBy: null,
      submittedAt: null,
      lastCorrectedBy: null,
      lastCorrectionReason: null,
      lastCorrectedAt: null,
      updatedAt: "2027-03-12T10:15:00.000Z",
    },
  },
  {
    registrationId: REG_2,
    studentId: STU_2,
    admissionNumber: "ADM-2027-002",
    rollNumber: "102",
    studentName: "Meera Joshi",
    batch: { id: BATCH_1, code: "B1", name: "Morning Batch" },
    mark: {
      id: MARK_2,
      status: "ABSENT",
      marksObtained: null,
      remarks: "Medical leave",
      isDraft: false,
      enteredBy: { id: USER_1, fullName: "Prof. Nair" },
      submittedBy: { id: USER_1, fullName: "Prof. Nair" },
      submittedAt: "2027-03-12T11:00:00.000Z",
      lastCorrectedBy: null,
      lastCorrectionReason: null,
      lastCorrectedAt: null,
      updatedAt: "2027-03-12T11:00:00.000Z",
    },
  },
  {
    registrationId: REG_3,
    studentId: STU_3,
    admissionNumber: "ADM-2027-003",
    rollNumber: "103",
    studentName: "Rohan Verma",
    batch: { id: BATCH_1, code: "B1", name: "Morning Batch" },
    mark: null,
  },
];

const SAMPLE_CORRECTION_HISTORY: ExamMarkCorrectionHistoryDto[] = [
  {
    id: "ffffffff-ffff-4fff-8fff-fffffffffff1",
    examMarkId: MARK_1,
    examinationId: EXAM_ID,
    examSubjectId: SUBJ_1,
    subjectCode: "GS1",
    subjectName: "General Studies Paper I",
    studentId: STU_1,
    admissionNumber: "ADM-2027-001",
    rollNumber: "101",
    studentName: "Aarav Sharma",
    previousMarks: 54,
    newMarks: 58.5,
    previousStatus: "EVALUATED",
    newStatus: "EVALUATED",
    reason: "Question 4 totaling error verified on re-check.",
    correctedBy: {
      id: USER_1,
      fullName: "Controller Deshmukh",
      email: "controller@takshashila.test",
    },
    correctedAt: "2027-03-13T09:40:00.000Z",
  },
];

function makeCapabilities(
  overrides: Partial<ExamMarksActorCapabilities> = {}
): ExamMarksActorCapabilities {
  return {
    hasAnyRole: true,
    canViewMarks: true,
    canEnterMarks: true,
    canCorrectMarks: false,
    canReviewMarks: false,
    canApproveResults: false,
    canPublishResults: false,
    isPortalOnlyView: false,
    requiresFacultyAssignmentFilter: false,
    ...overrides,
  };
}

function makeWorkspace(params: {
  resultStatus?: ExamResultStatusValue;
  isActive?: boolean;
  capabilities?: Partial<ExamMarksActorCapabilities>;
  isFacultyRestricted?: boolean;
  hasUnassignedBatchOutstandingMarks?: boolean;
  roster?: ExamMarkRosterRowDto[];
} = {}): ExamMarksWorkspaceOk {
  return {
    status: "OK",
    examination: {
      id: EXAM_ID,
      code: "PRELIMS-2027",
      name: "UPSC Prelims Mock Test 2027",
      examType: "MOCK_TEST",
      startDate: "2027-03-10",
      endDate: "2027-03-12",
      isActive: params.isActive ?? true,
      resultStatus: params.resultStatus ?? "DRAFT",
      branch: { id: BATCH_1, code: "DEL", name: "Delhi Main" },
      academicYear: { id: BATCH_1, code: "AY27", name: "2026-27" },
      course: { id: BATCH_1, code: "UPSC", title: "UPSC CSE Integrated" },
      batch: null,
    },
    capabilities: makeCapabilities(params.capabilities),
    facultyScope: {
      isFacultyRestricted: params.isFacultyRestricted ?? false,
      assignedBatchIds: params.isFacultyRestricted ? [BATCH_1] : null,
      hasUnassignedBatchOutstandingMarks:
        params.hasUnassignedBatchOutstandingMarks ?? false,
    },
    subjects: SUBJECTS,
    selectedSubjectId: SUBJ_1,
    selectedSubjectReadiness: SUBJECTS[0].readiness,
    missingMarksCount: 1,
    canSubmitExamination: false,
    examSubmissionBlockReason:
      "Subject GS1 still has 1 candidate(s) with missing marks.",
    roster: params.roster ?? SAMPLE_ROSTER,
  };
}

describe("Stage 4D Phase 5 Step 5: Marks Management Frontend", () => {
  it("preserves numeric 0 vs blank null and validates dirty draft payloads cleanly", () => {
    expect(parseDraftMarksInput("", "EVALUATED")).toEqual({
      ok: true,
      value: null,
    });
    expect(parseDraftMarksInput("0", "EVALUATED")).toEqual({
      ok: true,
      value: 0,
    });
    expect(parseDraftMarksInput("45", "ABSENT")).toEqual({
      ok: true,
      value: null,
    });
    expect(parseDraftMarksInput("abc", "EVALUATED").ok).toBe(false);

    const rowStates = buildDraftRowStateMap(SAMPLE_ROSTER);
    expect(isRosterRowMissingMark(SAMPLE_ROSTER[0], rowStates[REG_1])).toBe(
      false
    );
    expect(isRosterRowMissingMark(SAMPLE_ROSTER[1], rowStates[REG_2])).toBe(
      false
    );
    expect(isRosterRowMissingMark(SAMPLE_ROSTER[2], rowStates[REG_3])).toBe(
      true
    );

    // Modify REG_3 to invalid score > maxMarks
    rowStates[REG_3] = {
      ...rowStates[REG_3],
      marksInput: "105",
    };
    const invalidBuilt = buildDirtyDraftEntries(SAMPLE_ROSTER, rowStates, 100);
    expect(invalidBuilt.ok).toBe(false);
    if (!invalidBuilt.ok) {
      expect(invalidBuilt.errorsByRegId[REG_3]).toMatch(/exceed/i);
    }

    // Valid edit on REG_3 preserving expectedUpdatedAt on REG_1 and null on REG_3
    rowStates[REG_3] = {
      ...rowStates[REG_3],
      marksInput: "72.5",
      remarksInput: "Verified",
    };
    rowStates[REG_1] = {
      ...rowStates[REG_1],
      marksInput: "0",
      remarksInput: "Zero confirmed",
    };
    const validBuilt = buildDirtyDraftEntries(SAMPLE_ROSTER, rowStates, 100);
    expect(validBuilt.ok).toBe(true);
    if (validBuilt.ok) {
      expect(validBuilt.entries).toHaveLength(2);
      expect(validBuilt.entries[0].marksObtained).toBe(0);
      expect(validBuilt.entries[0].expectedUpdatedAt).toBe(
        "2027-03-12T10:15:00.000Z"
      );
      expect(validBuilt.entries[1].marksObtained).toBe(72.5);
    }
  });

  it("filters roster by search/status/batch and computes workspace summary", () => {
    const rowStates = buildDraftRowStateMap(SAMPLE_ROSTER);
    const missingOnly = filterMarksRosterRows(SAMPLE_ROSTER, rowStates, {
      search: "",
      status: "MISSING",
      batchId: "ALL",
    });
    expect(missingOnly.map((r) => r.registrationId)).toEqual([REG_3]);

    const searchByAdm = filterMarksRosterRows(SAMPLE_ROSTER, rowStates, {
      search: "ADM-2027-001",
      status: "ALL",
      batchId: "ALL",
    });
    expect(searchByAdm.map((r) => r.registrationId)).toEqual([REG_1]);

    const summary = computeWorkspaceOverallSummary(SUBJECTS);
    expect(summary.totalSubjects).toBe(2);
    expect(summary.submittedSubjects).toBe(1);
    expect(summary.totalMissingSlots).toBe(1);
  });

  it("renders faculty marks entry panel with batch restriction notice and disabled submit when missing > 0", () => {
    const ws = makeWorkspace({
      resultStatus: "DRAFT",
      isFacultyRestricted: true,
      hasUnassignedBatchOutstandingMarks: true,
      capabilities: {
        canEnterMarks: true,
        requiresFacultyAssignmentFilter: true,
      },
    });

    const html = renderToStaticMarkup(
      <FacultyMarksEntryPanel
        workspace={ws}
        subjectTimingsById={{
          [SUBJ_1]: {
            startTime: "09:30",
            endTime: "11:30",
            durationMinutes: 120,
          },
        }}
        isSwitchingSubject={false}
        onSelectSubject={vi.fn()}
        onWorkspaceRefreshNeeded={vi.fn()}
      />
    );

    expect(html).toContain("Batch-Scoped Faculty Marks Access Active");
    expect(html).toContain("General Studies Paper I");
    expect(html).toContain("09:30–11:30");
    expect(html).toContain("Aarav Sharma");
    expect(html).toContain("Missing Marks");
    expect(html).toContain("Submit Subject Marks");
    expect(html).toContain("disabled");
  });

  it("locks faculty draft entry inputs when workflow status is RETURNED_FOR_CORRECTION", () => {
    const ws = makeWorkspace({
      resultStatus: "RETURNED_FOR_CORRECTION",
      capabilities: {
        canEnterMarks: true,
        canCorrectMarks: false,
      },
    });

    const html = renderToStaticMarkup(
      <FacultyMarksEntryPanel
        workspace={ws}
        subjectTimingsById={{}}
        isSwitchingSubject={false}
        onSelectSubject={vi.fn()}
        onWorkspaceRefreshNeeded={vi.fn()}
      />
    );

    expect(html).toContain(
      "Regular draft marks entry stays locked for faculty"
    );
    expect(html).not.toContain('type="number"');
    expect(html).not.toContain("Correct</button>");
  });

  it("enforces role boundaries on MarksReviewTab for reviewer vs corrector vs locked statuses", () => {
    // 1. Reviewer (PRINCIPAL / REVIEWER) on MARKS_SUBMITTED
    const reviewerWs = makeWorkspace({
      resultStatus: "MARKS_SUBMITTED",
      capabilities: {
        canEnterMarks: false,
        canReviewMarks: true,
        canCorrectMarks: false,
      },
    });
    const reviewerHtml = renderToStaticMarkup(
      <MarksReviewTab
        workspace={reviewerWs}
        subjectTimingsById={{}}
        correctionCount={1}
        onInspectSubject={vi.fn()}
        onWorkspaceRefreshNeeded={vi.fn()}
        onOpenCorrectionDialog={vi.fn()}
        onOpenRowHistory={vi.fn()}
      />
    );
    expect(reviewerHtml).toContain("Start Review");
    expect(reviewerHtml).toContain("Return for Correction");
    expect(reviewerHtml).not.toContain("Resubmit Marks for Review");
    expect(reviewerHtml).not.toContain("Correct</button>");

    // 2. Authorized Corrector on RETURNED_FOR_CORRECTION
    const correctorWs = makeWorkspace({
      resultStatus: "RETURNED_FOR_CORRECTION",
      capabilities: {
        canEnterMarks: true,
        canReviewMarks: false,
        canCorrectMarks: true,
      },
    });
    const correctorHtml = renderToStaticMarkup(
      <MarksReviewTab
        workspace={correctorWs}
        subjectTimingsById={{}}
        correctionCount={1}
        onInspectSubject={vi.fn()}
        onWorkspaceRefreshNeeded={vi.fn()}
        onOpenCorrectionDialog={vi.fn()}
        onOpenRowHistory={vi.fn()}
      />
    );
    expect(correctorHtml).toContain("Resubmit Marks for Review");
    expect(correctorHtml).toContain("Correct");
    expect(correctorHtml).not.toContain("Start Review");

    // 3. APPROVED / PUBLISHED locked read-only and never exposes Phase 6 actions
    const approvedWs = makeWorkspace({
      resultStatus: "APPROVED",
      capabilities: {
        canEnterMarks: true,
        canReviewMarks: true,
        canCorrectMarks: true,
        canApproveResults: true,
        canPublishResults: true,
      },
    });
    const approvedHtml = renderToStaticMarkup(
      <MarksReviewTab
        workspace={approvedWs}
        subjectTimingsById={{}}
        correctionCount={1}
        onInspectSubject={vi.fn()}
        onWorkspaceRefreshNeeded={vi.fn()}
        onOpenCorrectionDialog={vi.fn()}
        onOpenRowHistory={vi.fn()}
      />
    );
    expect(approvedHtml).toContain("Locked (APPROVED)");
    expect(approvedHtml).not.toContain("Start Review");
    expect(approvedHtml).not.toContain("Return for Correction");
    expect(approvedHtml).not.toContain("Resubmit Marks for Review");
    expect(approvedHtml).not.toContain("Correct</button>");
    expect(approvedHtml).not.toContain("Publish Results");
  });

  it("renders CorrectMarkDialog safely for authorized correctors and handles immutable correction history", () => {
    const dialogHtml = renderToStaticMarkup(
      <CorrectMarkDialog
        open={false}
        onOpenChange={vi.fn()}
        examinationId={EXAM_ID}
        examSubjectId={SUBJ_1}
        subjectLabel="GS1 — General Studies Paper I"
        subjectMaxMarks={100}
        targetRow={SAMPLE_ROSTER[0]}
        onSuccess={vi.fn()}
      />
    );
    expect(dialogHtml).toBe("");

    const emptyNullHtml = renderToStaticMarkup(
      <CorrectMarkDialog
        open={true}
        onOpenChange={vi.fn()}
        examinationId={EXAM_ID}
        examSubjectId={SUBJ_1}
        subjectLabel="GS1 — General Studies Paper I"
        subjectMaxMarks={100}
        targetRow={null}
        onSuccess={vi.fn()}
      />
    );
    expect(emptyNullHtml).toBe("");

    const historyHtml = renderToStaticMarkup(
      <MarkCorrectionHistoryPanel
        examinationId={EXAM_ID}
        subjects={SUBJECTS}
        historyEntries={SAMPLE_CORRECTION_HISTORY}
        focusedMark={null}
        onClearFocusedMark={vi.fn()}
      />
    );
    expect(historyHtml).toContain("Immutable Mark Correction History");
    expect(historyHtml).toContain("Question 4 totaling error verified on re-check.");
    expect(historyHtml).toContain("Controller Deshmukh");
    expect(historyHtml).toContain("58.5");
    expect(historyHtml).not.toContain("Delete");
    expect(historyHtml).not.toContain("Edit Correction");
  });

  it("blocks portal users from viewing Marks & Evaluation tab and shows it only to authorized non-portal staff", () => {
    const portalBlockedHtml = renderToStaticMarkup(
      <MarksEvaluationTab
        examinationId={EXAM_ID}
        capabilities={makeCapabilities({
          canViewMarks: false,
          canEnterMarks: false,
          isPortalOnlyView: true,
        })}
        isPortalOnlyView={true}
        initialWorkspace={makeWorkspace()}
        initialCorrectionHistory={SAMPLE_CORRECTION_HISTORY}
        subjectTimingsById={{}}
      />
    );
    expect(portalBlockedHtml).toContain("Marks Management Access Restricted");
    expect(portalBlockedHtml).not.toContain("Aarav Sharma");
    expect(portalBlockedHtml).not.toContain("Controller Deshmukh");

    const baseExamDetailProps = {
      examination: {
        id: EXAM_ID,
        code: "PRELIMS-2027",
        name: "UPSC Prelims Mock Test 2027",
        examType: "MOCK_TEST" as const,
        description: null,
        startDate: "2027-03-10",
        endDate: "2027-03-12",
        registrationDeadline: null,
        isActive: true,
        resultStatus: "DRAFT" as const,
        lastDecisionReason: null,
        branch: {
          id: BATCH_1,
          code: "DEL",
          name: "Delhi Main",
          city: "New Delhi",
          isActive: true,
        },
        academicYear: {
          id: BATCH_1,
          code: "AY27",
          name: "2026-27",
          startDate: "2026-04-01",
          endDate: "2027-03-31",
          isCurrent: true,
          isActive: true,
        },
        course: {
          id: BATCH_1,
          code: "UPSC",
          title: "UPSC CSE Integrated",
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
          subjects: 2,
          registrations: 3,
          marks: 2,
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
      canManage: true,
      canRegisterStudents: true,
      canAudit: false,
      hierarchyLocked: false,
    };

    const portalDetailHtml = renderToStaticMarkup(
      <ExaminationDetailView
        {...baseExamDetailProps}
        canManage={false}
        canRegisterStudents={false}
        isPortalOnlyView={true}
        marksCapabilities={makeCapabilities({
          canViewMarks: false,
          canEnterMarks: false,
          isPortalOnlyView: true,
        })}
        initialMarksWorkspace={makeWorkspace()}
        initialCorrectionHistory={SAMPLE_CORRECTION_HISTORY}
      />
    );
    expect(portalDetailHtml).not.toContain("Marks &amp; Evaluation (2)");

    const staffDetailHtml = renderToStaticMarkup(
      <ExaminationDetailView
        {...baseExamDetailProps}
        isPortalOnlyView={false}
        marksCapabilities={makeCapabilities({
          canViewMarks: true,
          canEnterMarks: true,
        })}
        initialMarksWorkspace={makeWorkspace()}
        initialCorrectionHistory={SAMPLE_CORRECTION_HISTORY}
      />
    );
    expect(staffDetailHtml).toContain("Marks &amp; Evaluation (2)");
    expect(staffDetailHtml).toContain("Results &amp; Approval");
    expect(staffDetailHtml).toContain("Upcoming Phase");
  });
});
