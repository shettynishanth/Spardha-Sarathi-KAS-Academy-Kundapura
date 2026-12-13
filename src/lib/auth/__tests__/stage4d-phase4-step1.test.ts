import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "../permissions";
import type { AuthContext } from "../scope";
import {
  MAX_BULK_EXAM_REGISTRATIONS,
  examRegisterBulkSchema,
  examRegisterSingleSchema,
  examRegistrationCancelSchema,
  examSubjectCreateSchema,
  examSubjectReorderSchema,
  examSubjectUpdateSchema,
  formatUtcTimeHhMm,
  parseTimeMinutes,
} from "../../validations/stage4d";
import {
  detectSubjectScheduleOverlaps,
  evaluateExamSubjectEditPolicy,
  evaluateRegistrationCancellationPolicy,
  evaluateRegistrationDeadline,
  evaluateStudentExamRegistrationEligibility,
  resolveExaminationActorCapabilities,
  validateSubjectDurationConsistency,
  validateSubjectExamDateWindow,
  validateSubjectReorderIds,
} from "../../services/examination-scope";

const INST_A = "11111111-1111-4111-8111-111111111111";
const INST_B = "22222222-2222-4222-8222-222222222222";
const BRANCH_A1 = "33333333-3333-4333-8333-333333333331";
const BRANCH_A2 = "33333333-3333-4333-8333-333333333332";
const YEAR_A1 = "44444444-4444-4444-8444-444444444441";
const COURSE_A1 = "55555555-5555-4555-8555-555555555551";
const BATCH_A1 = "66666666-6666-4666-8666-666666666661";
const BATCH_A2 = "66666666-6666-4666-8666-666666666662";
const EXAM_A1 = "77777777-7777-4777-8777-777777777771";
const SUBJ_1 = "88888888-8888-4888-8888-888888888881";
const SUBJ_2 = "88888888-8888-4888-8888-888888888882";
const STU_1 = "99999999-9999-4999-8999-999999999991";
const REG_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";

function makeCtx(overrides: Partial<AuthContext> = {}): AuthContext {
  return {
    userId: "user-1",
    authUserId: "auth-1",
    email: "actor@inst-a.test",
    fullName: "Actor A",
    instituteId: INST_A,
    instituteName: "Institute A",
    instituteShortName: "InstA",
    defaultBranchId: BRANCH_A1,
    roles: ["INSTITUTE_ADMIN"],
    permissions: [
      PERMISSIONS.EXAMINATIONS_VIEW,
      PERMISSIONS.EXAMINATIONS_MANAGE,
      PERMISSIONS.EXAMINATIONS_REGISTER_STUDENTS,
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

function makeUuid(index: number): string {
  return `10000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

describe("Stage 4D Phase 4 Step 1 — Subject & Timetable Validation", () => {
  it("validates valid subject payloads, normalizes code, and parses/formats HH:mm times", () => {
    expect(parseTimeMinutes("09:30")).toBe(570);
    expect(parseTimeMinutes("24:00")).toBeNull();
    expect(formatUtcTimeHhMm(new Date("1970-01-01T09:05:00.000Z"))).toBe("09:05");

    const parsed = examSubjectCreateSchema.safeParse({
      examinationId: EXAM_A1,
      subjectCode: "  gs_p1 ",
      subjectName: "  General Studies Paper I ",
      maxMarks: 200,
      passingMarks: 66.5,
      examDate: "2027-05-10",
      startTime: "09:30",
      endTime: "11:30",
      durationMinutes: 120,
      instructions: "  ",
      displayOrder: 1,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.subjectCode).toBe("GS_P1");
      expect(parsed.data.subjectName).toBe("General Studies Paper I");
      expect(parsed.data.instructions).toBeUndefined();
    }
  });

  it("rejects invalid marks configuration (<= 0 maxMarks, negative passing, passing > max, > 2 decimals)", () => {
    const base = {
      examinationId: EXAM_A1,
      subjectCode: "GS1",
      subjectName: "GS Paper I",
      examDate: "2027-05-10",
      startTime: "09:00",
      endTime: "11:00",
      durationMinutes: 120,
      displayOrder: 1,
    };

    expect(
      examSubjectCreateSchema.safeParse({ ...base, maxMarks: 0, passingMarks: 0 })
        .success
    ).toBe(false);
    expect(
      examSubjectCreateSchema.safeParse({
        ...base,
        maxMarks: 100,
        passingMarks: -1,
      }).success
    ).toBe(false);
    expect(
      examSubjectCreateSchema.safeParse({
        ...base,
        maxMarks: 100,
        passingMarks: 101,
      }).success
    ).toBe(false);
    expect(
      examSubjectCreateSchema.safeParse({
        ...base,
        maxMarks: 100.125,
        passingMarks: 40,
      }).success
    ).toBe(false);
  });

  it("rejects invalid time formats, endTime <= startTime, excessive duration, and displayOrder < 1", () => {
    const base = {
      examinationId: EXAM_A1,
      subjectCode: "CSAT",
      subjectName: "CSAT Paper II",
      maxMarks: 200,
      passingMarks: 66,
      examDate: "2027-05-10",
      startTime: "14:00",
      endTime: "16:00",
      durationMinutes: 120,
      displayOrder: 1,
    };

    expect(
      examSubjectCreateSchema.safeParse({ ...base, startTime: "25:00" }).success
    ).toBe(false);
    expect(
      examSubjectCreateSchema.safeParse({
        ...base,
        startTime: "14:00",
        endTime: "14:00",
      }).success
    ).toBe(false);
    expect(
      examSubjectCreateSchema.safeParse({
        ...base,
        startTime: "14:00",
        endTime: "13:00",
      }).success
    ).toBe(false);
    expect(
      examSubjectCreateSchema.safeParse({
        ...base,
        durationMinutes: 121,
      }).success
    ).toBe(false);
    expect(
      examSubjectCreateSchema.safeParse({
        ...base,
        durationMinutes: 0,
      }).success
    ).toBe(false);
    expect(
      examSubjectCreateSchema.safeParse({
        ...base,
        displayOrder: 0,
      }).success
    ).toBe(false);

    expect(
      examSubjectUpdateSchema.safeParse({
        ...base,
        subjectId: "bad-id",
      }).success
    ).toBe(false);

    expect(
      examSubjectReorderSchema.safeParse({
        examinationId: EXAM_A1,
        orderedSubjectIds: [SUBJ_1, SUBJ_1],
      }).success
    ).toBe(false);
  });
});

describe("Stage 4D Phase 4 Step 1 — Pure Scheduling & Edit Policy Rules", () => {
  it("validates examination date window and duration consistency", () => {
    expect(
      validateSubjectDurationConsistency({
        startTime: "09:00",
        endTime: "12:00",
        durationMinutes: 180,
      })
    ).toEqual({ valid: true, slotMinutes: 180 });

    expect(
      validateSubjectDurationConsistency({
        startTime: "09:00",
        endTime: "11:00",
        durationMinutes: 150,
      }).valid
    ).toBe(false);

    expect(
      validateSubjectExamDateWindow({
        subjectExamDateIso: "2027-05-10",
        examinationStartDateIso: "2027-05-10",
        examinationEndDateIso: "2027-05-12",
      }).valid
    ).toBe(true);

    expect(
      validateSubjectExamDateWindow({
        subjectExamDateIso: "2027-05-09",
        examinationStartDateIso: "2027-05-10",
        examinationEndDateIso: "2027-05-12",
      }).valid
    ).toBe(false);

    expect(
      validateSubjectExamDateWindow({
        subjectExamDateIso: "2027-05-13",
        examinationStartDateIso: "2027-05-10",
        examinationEndDateIso: "2027-05-12",
      }).valid
    ).toBe(false);

    expect(
      validateSubjectExamDateWindow({
        subjectExamDateIso: "2027-02-29",
        examinationStartDateIso: "2027-02-01",
        examinationEndDateIso: "2027-03-01",
      }).valid
    ).toBe(false);
  });

  it("detects overlapping schedules using half-open [start, end) intervals while allowing touching slots", () => {
    const existing = [
      {
        id: SUBJ_1,
        subjectCode: "GS1",
        subjectName: "GS Paper I",
        examDateIso: "2027-05-10",
        startTime: "09:00",
        endTime: "11:00",
      },
    ];

    // Touching slot [11:00, 13:00) does NOT overlap [09:00, 11:00)
    expect(
      detectSubjectScheduleOverlaps({
        candidate: {
          examDateIso: "2027-05-10",
          startTime: "11:00",
          endTime: "13:00",
        },
        existingSubjects: existing,
      }).hasOverlap
    ).toBe(false);

    // Different calendar date does NOT overlap
    expect(
      detectSubjectScheduleOverlaps({
        candidate: {
          examDateIso: "2027-05-11",
          startTime: "09:30",
          endTime: "10:30",
        },
        existingSubjects: existing,
      }).hasOverlap
    ).toBe(false);

    // Partial overlap [10:30, 12:00) conflicts
    const overlap = detectSubjectScheduleOverlaps({
      candidate: {
        examDateIso: "2027-05-10",
        startTime: "10:30",
        endTime: "12:00",
      },
      existingSubjects: existing,
    });
    expect(overlap.hasOverlap).toBe(true);
    expect(overlap.conflictingSubjects).toHaveLength(1);

    // Updating the same subject excludes itself
    expect(
      detectSubjectScheduleOverlaps({
        candidate: {
          subjectId: SUBJ_1,
          examDateIso: "2027-05-10",
          startTime: "09:30",
          endTime: "11:30",
        },
        existingSubjects: existing,
      }).hasOverlap
    ).toBe(false);
  });

  it("enforces workflow subject edit policies and strict reorder permutations", () => {
    expect(
      evaluateExamSubjectEditPolicy({
        resultStatus: "DRAFT",
        operation: "CREATE",
      }).allowed
    ).toBe(true);

    expect(
      evaluateExamSubjectEditPolicy({
        resultStatus: "DRAFT",
        operation: "UPDATE",
        highestRecordedMark: 88,
        proposedMaxMarks: 80,
      }).allowed
    ).toBe(false);

    expect(
      evaluateExamSubjectEditPolicy({
        resultStatus: "RETURNED_FOR_CORRECTION",
        operation: "CREATE",
      }).allowed
    ).toBe(false);
    expect(
      evaluateExamSubjectEditPolicy({
        resultStatus: "RETURNED_FOR_CORRECTION",
        operation: "UPDATE",
      }).allowed
    ).toBe(false);
    expect(
      evaluateExamSubjectEditPolicy({
        resultStatus: "RETURNED_FOR_CORRECTION",
        operation: "REORDER",
      }).allowed
    ).toBe(false);
    expect(
      evaluateExamSubjectEditPolicy({
        resultStatus: "RETURNED_FOR_CORRECTION",
        operation: "DELETE",
      }).allowed
    ).toBe(false);

    expect(
      evaluateExamSubjectEditPolicy({
        resultStatus: "MARKS_SUBMITTED",
        operation: "CREATE",
      }).allowed
    ).toBe(false);

    expect(
      evaluateExamSubjectEditPolicy({
        resultStatus: "PUBLISHED",
        operation: "REORDER",
      }).allowed
    ).toBe(false);

    expect(
      evaluateExamSubjectEditPolicy({
        resultStatus: "DRAFT",
        operation: "DELETE",
        existingMarkCount: 1,
      }).allowed
    ).toBe(false);

    expect(
      validateSubjectReorderIds({
        currentSubjectIds: [SUBJ_1, SUBJ_2],
        orderedSubjectIds: [SUBJ_2, SUBJ_1],
      }).valid
    ).toBe(true);

    expect(
      validateSubjectReorderIds({
        currentSubjectIds: [SUBJ_1, SUBJ_2],
        orderedSubjectIds: [SUBJ_1],
      }).valid
    ).toBe(false);
  });
});

describe("Stage 4D Phase 4 Step 1 — Registration Schemas, Eligibility & RBAC", () => {
  it("enforces bulk registration max limit of 500 and cancellation reason rules", () => {
    expect(
      examRegisterSingleSchema.safeParse({
        examinationId: EXAM_A1,
        studentId: STU_1,
      }).success
    ).toBe(true);

    const exact500 = Array.from({ length: MAX_BULK_EXAM_REGISTRATIONS }, (_, i) =>
      makeUuid(i + 1)
    );
    expect(
      examRegisterBulkSchema.safeParse({
        examinationId: EXAM_A1,
        studentIds: exact500,
      }).success
    ).toBe(true);

    const over500 = Array.from(
      { length: MAX_BULK_EXAM_REGISTRATIONS + 1 },
      (_, i) => makeUuid(i + 1)
    );
    expect(
      examRegisterBulkSchema.safeParse({
        examinationId: EXAM_A1,
        studentIds: over500,
      }).success
    ).toBe(false);

    expect(
      examRegisterBulkSchema.safeParse({
        examinationId: EXAM_A1,
        studentIds: [STU_1, STU_1],
      }).success
    ).toBe(false);

    expect(
      examRegistrationCancelSchema.safeParse({
        examinationId: EXAM_A1,
        registrationId: REG_1,
        reason: "no",
      }).success
    ).toBe(false);

    expect(
      examRegistrationCancelSchema.safeParse({
        examinationId: EXAM_A1,
        registrationId: REG_1,
        reason: "Student opted out before test window.",
      }).success
    ).toBe(true);
  });

  it("evaluates registration deadlines using null-open and inclusive YYYY-MM-DD boundaries", () => {
    expect(evaluateRegistrationDeadline({ registrationDeadlineIso: null })).toEqual({
      open: true,
    });
    expect(
      evaluateRegistrationDeadline({ registrationDeadlineIso: "2099-12-31" }).open
    ).toBe(true);
    expect(
      evaluateRegistrationDeadline({ registrationDeadlineIso: "2000-01-01" }).open
    ).toBe(false);
    expect(
      evaluateRegistrationDeadline({
        registrationDeadlineIso: "2027-05-05",
        todayIso: "2027-05-05",
      }).open
    ).toBe(true);
    expect(
      evaluateRegistrationDeadline({
        registrationDeadlineIso: "2027-05-05",
        todayIso: "2027-05-06",
      }).open
    ).toBe(false);
  });

  it("evaluates batch-scoped, course-wide, transfer/withdrawal history, inactive/deleted students, branch isolation, and reactivation", () => {
    const batchExam = {
      instituteId: INST_A,
      branchId: BRANCH_A1,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      batchId: BATCH_A1,
      isActive: true,
      resultStatus: "DRAFT" as const,
      startDateIso: "2027-05-10",
      endDateIso: "2027-05-12",
      registrationDeadlineIso: "2027-05-08",
    };

    const courseWideExam = {
      ...batchExam,
      batchId: null,
    };

    const activeStudent = {
      id: STU_1,
      instituteId: INST_A,
      deletedAt: null,
      academicStatus: "ACTIVE",
    };

    const enrollmentInBatch1 = [
      {
        branchId: BRANCH_A1,
        academicYearId: YEAR_A1,
        courseId: COURSE_A1,
        batchId: BATCH_A1,
        effectiveFrom: new Date("2027-04-01T00:00:00.000Z"),
        effectiveTo: null,
        isCurrent: true,
        status: "ACTIVE",
      },
    ];

    // Eligible batch-scoped registration
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: batchExam,
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: enrollmentInBatch1,
      })
    ).toEqual({ eligible: true, mode: "CREATE" });

    // Eligible course-wide registration when student is in BATCH_A2
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: courseWideExam,
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: [
          {
            ...enrollmentInBatch1[0],
            batchId: BATCH_A2,
          },
        ],
      })
    ).toEqual({ eligible: true, mode: "CREATE" });

    // Batch-scoped exam rejects student enrolled only in BATCH_A2
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: batchExam,
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: [
          {
            ...enrollmentInBatch1[0],
            batchId: BATCH_A2,
          },
        ],
      }).eligible
    ).toBe(false);

    // Transfer BEFORE exam start disqualifies old branch exam
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: batchExam,
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: [
          {
            branchId: BRANCH_A1,
            academicYearId: YEAR_A1,
            courseId: COURSE_A1,
            batchId: BATCH_A1,
            effectiveFrom: new Date("2027-04-01T00:00:00.000Z"),
            effectiveTo: new Date("2027-05-05T00:00:00.000Z"),
            isCurrent: false,
            status: "TRANSFERRED",
          },
        ],
      }).eligible
    ).toBe(false);

    // Transfer AFTER exam start preserves historical eligibility for that exam
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: batchExam,
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: [
          {
            branchId: BRANCH_A1,
            academicYearId: YEAR_A1,
            courseId: COURSE_A1,
            batchId: BATCH_A1,
            effectiveFrom: new Date("2027-04-01T00:00:00.000Z"),
            effectiveTo: new Date("2027-06-01T00:00:00.000Z"),
            isCurrent: false,
            status: "TRANSFERRED",
          },
        ],
      })
    ).toEqual({ eligible: true, mode: "CREATE" });

    // Historical INACTIVE enrollment overlapping the examination period is eligible
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: batchExam,
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: [
          {
            branchId: BRANCH_A1,
            academicYearId: YEAR_A1,
            courseId: COURSE_A1,
            batchId: BATCH_A1,
            effectiveFrom: new Date("2027-04-01T00:00:00.000Z"),
            effectiveTo: new Date("2027-05-15T00:00:00.000Z"),
            isCurrent: false,
            status: "INACTIVE",
          },
        ],
      })
    ).toEqual({ eligible: true, mode: "CREATE" });

    // INACTIVE enrollment ending on or before examination start (exclusive effectiveTo) is ineligible
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: batchExam,
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: [
          {
            branchId: BRANCH_A1,
            academicYearId: YEAR_A1,
            courseId: COURSE_A1,
            batchId: BATCH_A1,
            effectiveFrom: new Date("2027-04-01T00:00:00.000Z"),
            effectiveTo: new Date("2027-05-10T00:00:00.000Z"),
            isCurrent: false,
            status: "INACTIVE",
          },
        ],
      }).eligible
    ).toBe(false);

    // TRANSFERRED enrollment ending DURING the examination period overlaps [start, end] and is eligible
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: batchExam,
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: [
          {
            branchId: BRANCH_A1,
            academicYearId: YEAR_A1,
            courseId: COURSE_A1,
            batchId: BATCH_A1,
            effectiveFrom: new Date("2027-04-01T00:00:00.000Z"),
            effectiveTo: new Date("2027-05-11T00:00:00.000Z"),
            isCurrent: false,
            status: "TRANSFERRED",
          },
        ],
      })
    ).toEqual({ eligible: true, mode: "CREATE" });

    // WITHDRAWN enrollment ending before the examination starts is ineligible
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: batchExam,
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: [
          {
            branchId: BRANCH_A1,
            academicYearId: YEAR_A1,
            courseId: COURSE_A1,
            batchId: BATCH_A1,
            effectiveFrom: new Date("2027-04-01T00:00:00.000Z"),
            effectiveTo: new Date("2027-05-09T00:00:00.000Z"),
            isCurrent: false,
            status: "WITHDRAWN",
          },
        ],
      }).eligible
    ).toBe(false);

    // Withdrawn without effectiveTo is ineligible
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: batchExam,
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: [
          {
            ...enrollmentInBatch1[0],
            status: "WITHDRAWN",
            isCurrent: false,
            effectiveTo: null,
          },
        ],
      }).eligible
    ).toBe(false);

    // RETURNED_FOR_CORRECTION blocks both new and reactivated registrations (and cancellations)
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: { ...batchExam, resultStatus: "RETURNED_FOR_CORRECTION" },
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: enrollmentInBatch1,
      }).eligible
    ).toBe(false);
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: { ...batchExam, resultStatus: "RETURNED_FOR_CORRECTION" },
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: enrollmentInBatch1,
        existingRegistration: { id: REG_1, status: "CANCELLED" },
      }).eligible
    ).toBe(false);
    expect(
      evaluateRegistrationCancellationPolicy({
        examResultStatus: "RETURNED_FOR_CORRECTION",
        existingRegistrationStatus: "REGISTERED",
        hasMarks: false,
        hasStudentResults: false,
      }).allowed
    ).toBe(false);

    // Deleted or inactive (SUSPENDED) student rejected
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: batchExam,
        todayIso: "2027-05-01",
        student: { ...activeStudent, deletedAt: new Date() },
        enrollmentHistory: enrollmentInBatch1,
      }).eligible
    ).toBe(false);
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: batchExam,
        todayIso: "2027-05-01",
        student: { ...activeStudent, academicStatus: "SUSPENDED" },
        enrollmentHistory: enrollmentInBatch1,
      }).eligible
    ).toBe(false);

    // Branch isolation and cross-institute isolation
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: false,
        examination: batchExam,
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: enrollmentInBatch1,
      }).eligible
    ).toBe(false);
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_B,
        actorCanAccessExamBranch: true,
        examination: batchExam,
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: enrollmentInBatch1,
      }).eligible
    ).toBe(false);

    // Duplicate REGISTERED blocked; CANCELLED reactivates cleanly
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: batchExam,
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: enrollmentInBatch1,
        existingRegistration: { id: REG_1, status: "REGISTERED" },
      }).eligible
    ).toBe(false);
    expect(
      evaluateStudentExamRegistrationEligibility({
        actorInstituteId: INST_A,
        actorCanAccessExamBranch: true,
        examination: batchExam,
        todayIso: "2027-05-01",
        student: activeStudent,
        enrollmentHistory: enrollmentInBatch1,
        existingRegistration: { id: REG_1, status: "CANCELLED" },
      })
    ).toEqual({ eligible: true, mode: "REACTIVATE" });

    // Cancellation policy
    expect(
      evaluateRegistrationCancellationPolicy({
        examResultStatus: "DRAFT",
        existingRegistrationStatus: "REGISTERED",
        hasMarks: false,
        hasStudentResults: false,
      }).allowed
    ).toBe(true);
    expect(
      evaluateRegistrationCancellationPolicy({
        examResultStatus: "DRAFT",
        existingRegistrationStatus: "REGISTERED",
        hasMarks: true,
        hasStudentResults: false,
      }).allowed
    ).toBe(false);
  });

  it("distinguishes subject management and student registration permissions per role policy", () => {
    // PRINCIPAL: canView + canManage, NO canRegisterStudents
    expect(
      resolveExaminationActorCapabilities(
        makeCtx({
          roles: ["PRINCIPAL"],
          permissions: [
            PERMISSIONS.EXAMINATIONS_VIEW,
            PERMISSIONS.EXAMINATIONS_MANAGE,
            PERMISSIONS.EXAMINATIONS_RESULTS_APPROVE,
          ],
        })
      )
    ).toEqual({
      canView: true,
      canManage: true,
      canRegisterStudents: false,
      isPortalOnlyView: false,
    });

    // BRANCH_MANAGER: has view, manage, and register_students
    expect(
      resolveExaminationActorCapabilities(
        makeCtx({
          roles: ["BRANCH_MANAGER"],
          permissions: [
            PERMISSIONS.EXAMINATIONS_VIEW,
            PERMISSIONS.EXAMINATIONS_MANAGE,
            PERMISSIONS.EXAMINATIONS_REGISTER_STUDENTS,
          ],
          isGlobalScope: false,
        })
      )
    ).toEqual({
      canView: true,
      canManage: true,
      canRegisterStudents: true,
      isPortalOnlyView: false,
    });

    // ACCOUNTANT: no examination permissions
    expect(
      resolveExaminationActorCapabilities(
        makeCtx({
          roles: ["ACCOUNTANT"],
          permissions: [PERMISSIONS.FEES_VIEW, PERMISSIONS.FEES_COLLECT],
          isGlobalScope: false,
        })
      )
    ).toEqual({
      canView: false,
      canManage: false,
      canRegisterStudents: false,
      isPortalOnlyView: false,
    });
  });
});
