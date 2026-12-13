import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  CrossExamTimetableConflict,
  ExamSubjectDto,
} from "@/lib/services/examination-phase4";
import type { ExamRegistrationDto } from "@/lib/services/examination-registration";
import {
  examRegistrationCancelSchema,
  examSubjectCreateSchema,
  MAX_BULK_EXAM_REGISTRATIONS,
} from "@/lib/validations/stage4d";
import {
  computeSubjectsSummary,
  getChronologicalTimetable,
  groupTimetableByDate,
  mergeBatchFilterOptions,
  moveSubjectIdInOrder,
} from "@/components/erp/exams/exam-phase4-utils";
import { SubjectsTimetableTab } from "@/components/erp/exams/SubjectsTimetableTab";
import { ExamSubjectTable } from "@/components/erp/exams/ExamSubjectTable";
import { ExamTimetableView } from "@/components/erp/exams/ExamTimetableView";
import { ExamRegistrationsTab } from "@/components/erp/exams/ExamRegistrationsTab";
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
}));

const EXAM_ID = "77777777-7777-4777-8777-777777777771";
const SUBJ_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const SUBJ_2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const REG_1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const REG_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";

const SAMPLE_SUBJECTS: ExamSubjectDto[] = [
  {
    id: SUBJ_2,
    examinationId: EXAM_ID,
    subjectCode: "CSAT",
    subjectName: "CSAT Paper II",
    maxMarks: 200,
    passingMarks: 66,
    examDate: "2027-03-10",
    startTime: "14:00",
    endTime: "16:00",
    durationMinutes: 120,
    instructions: "OMR sheet provided.",
    displayOrder: 2,
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
  },
  {
    id: SUBJ_1,
    examinationId: EXAM_ID,
    subjectCode: "GS1",
    subjectName: "General Studies Paper I",
    maxMarks: 200,
    passingMarks: 66,
    examDate: "2027-03-10",
    startTime: "09:30",
    endTime: "11:30",
    durationMinutes: 120,
    instructions: "Black ballpoint pen only.",
    displayOrder: 1,
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
  },
];

const SAMPLE_CONFLICTS: CrossExamTimetableConflict[] = [
  {
    examinationId: "77777777-7777-4777-8777-777777777772",
    examinationCode: "UPSC-OPT-02",
    examinationName: "Optional Test Series 02",
    examType: "MOCK_TEST",
    batchId: "66666666-6666-4666-8666-666666666661",
    batchCode: "UPSC-M1",
    subjectId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9",
    subjectCode: "PSIR-1",
    subjectName: "Political Science Paper I",
    examDate: "2027-03-10",
    startTime: "10:00",
    endTime: "12:00",
    candidateSubjectId: SUBJ_1,
    candidateSubjectCode: "GS1",
  },
];

const SAMPLE_REGISTRATIONS: ExamRegistrationDto[] = [
  {
    id: REG_1,
    examinationId: EXAM_ID,
    branchId: "33333333-3333-4333-8333-333333333331",
    studentId: "99999999-9999-4999-8999-999999999991",
    status: "REGISTERED",
    registeredAt: "2027-02-20T10:00:00.000Z",
    registeredBy: { id: "user-1", fullName: "Branch Manager A" },
    cancelledReason: null,
    cancelledAt: null,
    cancelledBy: null,
    canCancel: true,
    student: {
      id: "99999999-9999-4999-8999-999999999991",
      admissionNumber: "ADM-001",
      rollNumber: "101",
      academicStatus: "ACTIVE",
      fullName: "Aarav Sharma",
      batch: {
        id: "66666666-6666-4666-8666-666666666661",
        code: "UPSC-M1",
        name: "Morning GS Batch",
      },
    },
  },
  {
    id: REG_2,
    examinationId: EXAM_ID,
    branchId: "33333333-3333-4333-8333-333333333331",
    studentId: "99999999-9999-4999-8999-999999999992",
    status: "CANCELLED",
    registeredAt: "2027-02-20T10:00:00.000Z",
    registeredBy: { id: "user-1", fullName: "Branch Manager A" },
    cancelledReason: "Medical exemption requested",
    cancelledAt: "2027-02-25T11:00:00.000Z",
    cancelledBy: { id: "user-1", fullName: "Branch Manager A" },
    canCancel: false,
    student: {
      id: "99999999-9999-4999-8999-999999999992",
      admissionNumber: "ADM-002",
      rollNumber: "102",
      academicStatus: "ACTIVE",
      fullName: "Diya Nair",
      batch: {
        id: "66666666-6666-4666-8666-666666666662",
        code: "UPSC-E1",
        name: "Evening GS Batch",
      },
    },
  },
];

describe("Stage 4D Phase 4 Step 4 — UI Presentation Helpers & Validation", () => {
  it("computes subject summary, chronological timetable groups, reorder moves, and merged batch options", () => {
    const summary = computeSubjectsSummary(SAMPLE_SUBJECTS);
    expect(summary).toEqual({
      totalSubjects: 2,
      totalMaxMarks: 400,
      scheduledDays: 1,
      totalScheduledMinutes: 240,
      totalScheduledHoursLabel: "4 hrs",
    });

    const chronological = getChronologicalTimetable(SAMPLE_SUBJECTS);
    expect(chronological.map((s) => s.subjectCode)).toEqual(["GS1", "CSAT"]);

    const grouped = groupTimetableByDate(SAMPLE_SUBJECTS);
    expect(grouped).toHaveLength(1);
    expect(grouped[0]?.subjects.map((s) => s.subjectCode)).toEqual(["GS1", "CSAT"]);

    expect(moveSubjectIdInOrder([SUBJ_1, SUBJ_2], 0, "down")).toEqual([
      SUBJ_2,
      SUBJ_1,
    ]);
    expect(moveSubjectIdInOrder([SUBJ_1, SUBJ_2], 0, "up")).toEqual([
      SUBJ_1,
      SUBJ_2,
    ]);

    const mergedBatches = mergeBatchFilterOptions({
      examBatches: [
        { id: "66666666-6666-4666-8666-666666666661", code: "UPSC-M1", name: "Morning GS Batch" },
      ],
      registrations: SAMPLE_REGISTRATIONS,
    });
    expect(mergedBatches.map((b) => b.code)).toEqual(["UPSC-E1", "UPSC-M1"]);
  });

  it("enforces client-aligned Zod validation rules for subject forms, bulk cap 500, and cancellation reasons", () => {
    expect(MAX_BULK_EXAM_REGISTRATIONS).toBe(500);

    const invalidSubject = examSubjectCreateSchema.safeParse({
      examinationId: EXAM_ID,
      subjectCode: "GS1",
      subjectName: "GS Paper I",
      maxMarks: 100,
      passingMarks: 150,
      examDate: "2027-03-10",
      startTime: "10:00",
      endTime: "09:00",
      durationMinutes: 60,
      displayOrder: 1,
    });
    expect(invalidSubject.success).toBe(false);

    const invalidCancel = examRegistrationCancelSchema.safeParse({
      examinationId: EXAM_ID,
      registrationId: REG_1,
      reason: "no",
    });
    expect(invalidCancel.success).toBe(false);
  });
});

describe("Stage 4D Phase 4 Step 4 — Component Rendering, Permissions & Portal Isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders SubjectsTimetableTab with summary metrics, reorder bar, conflict warning banner, and empty state", () => {
    const html = renderToStaticMarkup(
      React.createElement(SubjectsTimetableTab, {
        examinationId: EXAM_ID,
        examCode: "UPSC-2027-01",
        examStartDate: "2027-03-10",
        examEndDate: "2027-03-12",
        resultStatus: "DRAFT",
        canManage: true,
        isPortalOnlyView: false,
        initialSubjects: SAMPLE_SUBJECTS,
        initialCrossExamConflicts: SAMPLE_CONFLICTS,
      })
    );

    expect(html).toContain("Total Subjects");
    expect(html).toContain("400");
    expect(html).toContain("4 hrs");
    expect(html).toContain("GS1");
    expect(html).toContain("General Studies Paper I");
    expect(html).toContain("09:30 – 11:30");
    expect(html).toContain("Add Subject");
    expect(html).toContain("Advisory Warning: Cross-Examination Timetable Conflicts");
    expect(html).toContain("UPSC-OPT-02");

    // Reorder dirty state renders Save Order bar and lock banner when non-DRAFT
    const dirtyTableHtml = renderToStaticMarkup(
      React.createElement(ExamSubjectTable, {
        subjects: SAMPLE_SUBJECTS,
        crossExamConflicts: SAMPLE_CONFLICTS,
        canManage: true,
        isDraft: true,
        hasOrderChanges: true,
        isReordering: false,
        onMove: vi.fn(),
        onSaveOrder: vi.fn(),
        onResetOrder: vi.fn(),
        onEdit: vi.fn(),
        onDelete: vi.fn(),
      })
    );
    expect(dirtyTableHtml).toContain("Save Order");
    expect(dirtyTableHtml).toContain("Move GS1 up");

    // Timetable view hides advisory cross-exam conflicts in portal view
    const portalTimetableHtml = renderToStaticMarkup(
      React.createElement(ExamTimetableView, {
        subjects: SAMPLE_SUBJECTS,
        crossExamConflicts: SAMPLE_CONFLICTS,
        isPortalOnlyView: true,
      })
    );
    expect(portalTimetableHtml).toContain("09:30 – 11:30");
    expect(portalTimetableHtml).not.toContain("UPSC-OPT-02");

    // Empty state + non-DRAFT lock
    const emptyLockedHtml = renderToStaticMarkup(
      React.createElement(SubjectsTimetableTab, {
        examinationId: EXAM_ID,
        examCode: "UPSC-2027-01",
        examStartDate: "2027-03-10",
        examEndDate: "2027-03-12",
        resultStatus: "PUBLISHED",
        canManage: true,
        isPortalOnlyView: false,
        initialSubjects: [],
        initialCrossExamConflicts: [],
      })
    );
    expect(emptyLockedHtml).toContain("No Subjects Configured Yet");
    expect(emptyLockedHtml).toContain("Subjects and timetable modifications are locked");
  });

  it("enforces separate canRegisterStudents vs canManage (PRINCIPAL) and isolates portal roster views", () => {
    const basePayload = {
      items: SAMPLE_REGISTRATIONS,
      totalCount: 2,
      page: 1,
      pageSize: 25,
      totalPages: 2,
      summary: { registeredCount: 1, cancelledCount: 1 },
    };

    // 1. Registrar sees Register Student, Bulk Register, Cancel, Reactivate, cancellation reason, and pagination
    const registrarHtml = renderToStaticMarkup(
      React.createElement(ExamRegistrationsTab, {
        examinationId: EXAM_ID,
        examCode: "UPSC-2027-01",
        resultStatus: "DRAFT",
        canRegisterStudents: true,
        isPortalOnlyView: false,
        examBatches: [
          {
            id: "66666666-6666-4666-8666-666666666661",
            code: "UPSC-M1",
            name: "Morning GS Batch",
          },
        ],
        initialData: basePayload,
      })
    );
    expect(registrarHtml).toContain("Register Student");
    expect(registrarHtml).toContain("Bulk Register");
    expect(registrarHtml).toContain("Medical exemption requested");
    expect(registrarHtml).toContain("Reactivate");
    expect(registrarHtml).toContain("Page 1 of 2");

    // 2. PRINCIPAL (canManage=true, canRegisterStudents=false) NEVER sees registration mutation controls
    const principalRegHtml = renderToStaticMarkup(
      React.createElement(ExamRegistrationsTab, {
        examinationId: EXAM_ID,
        examCode: "UPSC-2027-01",
        resultStatus: "DRAFT",
        canRegisterStudents: false,
        isPortalOnlyView: false,
        examBatches: [],
        initialData: basePayload,
      })
    );
    expect(principalRegHtml).toContain("Aarav Sharma");
    expect(principalRegHtml).not.toContain("Register Student");
    expect(principalRegHtml).not.toContain("Bulk Register");
    expect(principalRegHtml).not.toContain("Reactivate");

    // 3. Portal STUDENT / PARENT never sees full roster controls, filters, or other students
    const portalRegHtml = renderToStaticMarkup(
      React.createElement(ExamRegistrationsTab, {
        examinationId: EXAM_ID,
        examCode: "UPSC-2027-01",
        resultStatus: "PUBLISHED",
        canRegisterStudents: false,
        isPortalOnlyView: true,
        examBatches: [],
        initialData: {
          items: [SAMPLE_REGISTRATIONS[0]],
          totalCount: 1,
          page: 1,
          pageSize: 25,
          totalPages: 1,
          summary: { registeredCount: 1, cancelledCount: 0 },
        },
      })
    );
    expect(portalRegHtml).toContain("Your Examination Registration");
    expect(portalRegHtml).toContain("Aarav Sharma");
    expect(portalRegHtml).not.toContain("Diya Nair");
    expect(portalRegHtml).not.toContain("Search registered students");
    expect(portalRegHtml).not.toContain("Register Student");
    expect(portalRegHtml).not.toContain("Bulk Register");

    // 4. ExaminationDetailView renders expected Phase 4 tabs and hides admin tabs for portal users
    const detailHtml = renderToStaticMarkup(
      React.createElement(ExaminationDetailView, {
        examination: {
          id: EXAM_ID,
          code: "UPSC-2027-01",
          name: "UPSC Prelims Mock 01",
          examType: "MOCK_TEST",
          description: null,
          startDate: "2027-03-10",
          endDate: "2027-03-12",
          registrationDeadline: null,
          isActive: true,
          resultStatus: "PUBLISHED",
          createdAt: "2027-01-01T00:00:00.000Z",
          updatedAt: "2027-01-01T00:00:00.000Z",
          submittedAt: null,
          reviewedAt: null,
          approvedAt: null,
          publishedAt: null,
          lastDecisionReason: null,
          branch: {
            id: "33333333-3333-4333-8333-333333333331",
            code: "DEL",
            name: "Delhi HQ",
            city: "New Delhi",
            isActive: true,
          },
          academicYear: {
            id: "44444444-4444-4444-8444-444444444441",
            code: "AY-27",
            name: "2026-27",
            startDate: "2026-04-01",
            endDate: "2027-03-31",
            isCurrent: true,
            isActive: true,
          },
          course: {
            id: "55555555-5555-4555-8555-555555555551",
            code: "UPSC-GS",
            title: "UPSC Foundation",
            vertical: "UPSC",
            isActive: true,
          },
          batch: null,
          createdBy: { fullName: "Admin", email: "admin@test.edu" },
          submittedBy: null,
          reviewedBy: null,
          approvedBy: null,
          publishedBy: null,
          counts: { subjects: 2, registrations: 1, marks: 0, studentResults: 0 },
          auditLogs: [],
        },
        branches: [],
        academicYears: [],
        courses: [],
        batches: [],
        examBatches: [],
        initialSubjects: SAMPLE_SUBJECTS,
        initialCrossExamConflicts: SAMPLE_CONFLICTS,
        initialRegistrations: basePayload,
        canManage: true,
        canRegisterStudents: false,
        canAudit: true,
        hierarchyLocked: true,
        isPortalOnlyView: false,
      })
    );

    expect(detailHtml).toContain("Overview");
    expect(detailHtml).toContain("Subjects &amp; Timetable (2)");
    expect(detailHtml).toContain("Registered Students (1)");
    expect(detailHtml).toContain("Edit Definition");
    expect(detailHtml).toContain("Audit History");
  });
});
