import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "../permissions";
import type { AuthContext } from "../scope";
import type { ExamResultStatusValue } from "../../validations/stage4d";

const INST_A = "11111111-1111-4111-8111-111111111111";
const BRANCH_A1 = "33333333-3333-4333-8333-333333333331";
const BRANCH_A2 = "33333333-3333-4333-8333-333333333332";
const YEAR_A1 = "44444444-4444-4444-8444-444444444441";
const COURSE_A1 = "55555555-5555-4555-8555-555555555551";
const BATCH_A1 = "66666666-6666-4666-8666-666666666661";
const EXAM_A1 = "77777777-7777-4777-8777-777777777771";
const EXAM_A2 = "77777777-7777-4777-8777-777777777772";
const SUBJ_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const SUBJ_2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const SUBJ_FOREIGN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9";
const USER_ADMIN = "88888888-8888-4888-8888-888888888881";
const STU_1 = "99999999-9999-4999-8999-999999999991";

const { mockRequireApiPermission, mockRecordAuditLog, mockPrisma } = vi.hoisted(() => ({
  mockRequireApiPermission: vi.fn(),
  mockRecordAuditLog: vi.fn(),
  mockPrisma: {
    examination: {
      findUnique: vi.fn(),
    },
    examSubject: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    examRegistration: {
      findFirst: vi.fn(),
    },
    examMark: {
      count: vi.fn(),
      aggregate: vi.fn(),
    },
    examMarkCorrectionHistory: {
      count: vi.fn(),
    },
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

function makeLockedExamRow(overrides: Record<string, unknown> = {}) {
  return {
    id: EXAM_A1,
    institute_id: INST_A,
    branch_id: BRANCH_A1,
    academic_year_id: YEAR_A1,
    course_id: COURSE_A1,
    batch_id: BATCH_A1,
    code: "UPSC-2027-01",
    name: "UPSC Prelims Test 01",
    start_date: new Date("2027-03-10T00:00:00.000Z"),
    end_date: new Date("2027-03-12T00:00:00.000Z"),
    is_active: true,
    result_status: "DRAFT" as ExamResultStatusValue,
    ...overrides,
  };
}

function makeSubjectDbRow(overrides: Record<string, unknown> = {}) {
  return {
    id: SUBJ_1,
    examinationId: EXAM_A1,
    instituteId: INST_A,
    subjectCode: "GS1",
    subjectName: "General Studies Paper I",
    maxMarks: 200,
    passingMarks: 66,
    examDate: new Date("2027-03-10T00:00:00.000Z"),
    startTime: new Date("1970-01-01T09:00:00.000Z"),
    endTime: new Date("1970-01-01T11:00:00.000Z"),
    durationMinutes: 120,
    instructions: "No calculators allowed.",
    displayOrder: 1,
    createdAt: new Date("2027-01-01T08:00:00.000Z"),
    updatedAt: new Date("2027-01-01T08:00:00.000Z"),
    ...overrides,
  };
}

function buildSubjectFormData(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const base: Record<string, string> = {
    examinationId: EXAM_A1,
    subjectCode: "gs1",
    subjectName: "General Studies Paper I",
    maxMarks: "200",
    passingMarks: "66",
    examDate: "2027-03-10",
    startTime: "09:00",
    endTime: "11:00",
    durationMinutes: "120",
    instructions: "Use black ballpoint pen.",
    displayOrder: "1",
    ...overrides,
  };
  for (const [k, v] of Object.entries(base)) {
    fd.set(k, v);
  }
  return fd;
}

describe("Stage 4D Phase 4 Step 2 — Subject & Timetable Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("creates and updates a subject inside a FOR UPDATE locked transaction with audit logs and back-to-back allowance", async () => {
    const { createExamSubject, updateExamSubject } = await import(
      "@/lib/services/examination-phase4"
    );

    const queryRawCalls: string[] = [];
    const callOrder: string[] = [];
    const createdRow = makeSubjectDbRow({
      id: SUBJ_2,
      subjectCode: "CSAT",
      subjectName: "CSAT Paper II",
      startTime: new Date("1970-01-01T11:00:00.000Z"),
      endTime: new Date("1970-01-01T13:00:00.000Z"),
      displayOrder: 2,
    });

    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
          callOrder.push("FOR_UPDATE_LOCK");
          queryRawCalls.push(strings.join("?"));
          return [makeLockedExamRow()];
        }),
        examSubject: {
          findMany: vi.fn().mockImplementation(async (args) => {
            if (args?.where?.examinationId && typeof args.where.examinationId === "string") {
              callOrder.push("SAME_EXAM_FIND_MANY");
              return [
                makeSubjectDbRow({
                  id: SUBJ_1,
                  subjectCode: "GS1",
                  startTime: new Date("1970-01-01T09:00:00.000Z"),
                  endTime: new Date("1970-01-01T11:00:00.000Z"),
                }),
              ];
            }
            callOrder.push("CROSS_EXAM_FIND_MANY");
            return [];
          }),
          create: vi.fn().mockImplementation(async () => {
            callOrder.push("CREATE_SUBJECT");
            return createdRow;
          }),
        },
      })
    );

    // Back-to-back 11:00-13:00 immediately following 09:00-11:00 must succeed
    const createRes = await createExamSubject(makeCtx(), {
      examinationId: EXAM_A1,
      subjectCode: "csat",
      subjectName: "CSAT Paper II",
      maxMarks: 200,
      passingMarks: 66,
      examDate: "2027-03-10",
      startTime: "11:00",
      endTime: "13:00",
      durationMinutes: 120,
      instructions: undefined,
      displayOrder: 2,
    });

    expect(createRes.subject.subjectCode).toBe("CSAT");
    expect(createRes.subject.startTime).toBe("11:00");
    expect(createRes.subject.endTime).toBe("13:00");
    expect(createRes.conflicts).toEqual([]);
    expect(queryRawCalls[0]).toContain("FOR UPDATE");
    expect(callOrder[0]).toBe("FOR_UPDATE_LOCK");
    expect(callOrder.indexOf("FOR_UPDATE_LOCK")).toBeLessThan(
      callOrder.indexOf("SAME_EXAM_FIND_MANY")
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EXAM_SUBJECT_CREATED",
        entityType: "ExamSubject",
        entityId: SUBJ_2,
      })
    );

    // Update excludes self from overlap check and logs before/after metadata
    const updatedRow = makeSubjectDbRow({
      id: SUBJ_2,
      subjectCode: "CSAT",
      subjectName: "CSAT Updated",
      maxMarks: 250,
      passingMarks: 80,
      startTime: new Date("1970-01-01T11:30:00.000Z"),
      endTime: new Date("1970-01-01T13:30:00.000Z"),
    });

    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examSubject: {
          findUnique: vi.fn().mockResolvedValue(createdRow),
          findMany: vi
            .fn()
            .mockResolvedValueOnce([makeSubjectDbRow(), createdRow])
            .mockResolvedValueOnce([]),
          update: vi.fn().mockResolvedValue(updatedRow),
        },
        examMark: {
          aggregate: vi.fn().mockResolvedValue({ _max: { marksObtained: null } }),
        },
      })
    );

    const updateRes = await updateExamSubject(makeCtx(), {
      examinationId: EXAM_A1,
      subjectId: SUBJ_2,
      subjectCode: "CSAT",
      subjectName: "CSAT Updated",
      maxMarks: 250,
      passingMarks: 80,
      examDate: "2027-03-10",
      startTime: "11:30",
      endTime: "13:30",
      durationMinutes: 120,
      displayOrder: 2,
    });

    expect(updateRes.subject.subjectName).toBe("CSAT Updated");
    expect(updateRes.subject.maxMarks).toBe(250);
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EXAM_SUBJECT_UPDATED",
        entityId: SUBJ_2,
      })
    );
  });

  it("rejects duplicate subject codes, invalid marks, out-of-window dates, and same-exam overlaps", async () => {
    const { createExamSubject, updateExamSubject } = await import(
      "@/lib/services/examination-phase4"
    );

    // Invalid marks (passing > max)
    await expect(
      createExamSubject(makeCtx(), {
        examinationId: EXAM_A1,
        subjectCode: "GS1",
        subjectName: "GS Paper I",
        maxMarks: 100,
        passingMarks: 120,
        examDate: "2027-03-10",
        startTime: "09:00",
        endTime: "11:00",
        durationMinutes: 120,
        displayOrder: 1,
      })
    ).rejects.toThrow(/passing marks cannot exceed maximum marks/i);

    // Date outside exam window (2027-03-15 > 2027-03-12)
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
      })
    );
    await expect(
      createExamSubject(makeCtx(), {
        examinationId: EXAM_A1,
        subjectCode: "GS1",
        subjectName: "GS Paper I",
        maxMarks: 100,
        passingMarks: 40,
        examDate: "2027-03-15",
        startTime: "09:00",
        endTime: "11:00",
        durationMinutes: 120,
        displayOrder: 1,
      })
    ).rejects.toThrow(/examination schedule window/i);

    // Duplicate subject code
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examSubject: {
          findMany: vi.fn().mockResolvedValue([makeSubjectDbRow()]),
        },
      })
    );
    await expect(
      createExamSubject(makeCtx(), {
        examinationId: EXAM_A1,
        subjectCode: "GS1",
        subjectName: "Duplicate GS",
        maxMarks: 100,
        passingMarks: 40,
        examDate: "2027-03-11",
        startTime: "09:00",
        endTime: "11:00",
        durationMinutes: 120,
        displayOrder: 2,
      })
    ).rejects.toThrow(/already exists/i);

    // Overlapping same-exam schedule
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examSubject: {
          findMany: vi.fn().mockResolvedValue([
            makeSubjectDbRow({
              id: SUBJ_1,
              subjectCode: "GS1",
              startTime: new Date("1970-01-01T09:00:00.000Z"),
              endTime: new Date("1970-01-01T11:00:00.000Z"),
            }),
          ]),
        },
      })
    );
    await expect(
      createExamSubject(makeCtx(), {
        examinationId: EXAM_A1,
        subjectCode: "GS2",
        subjectName: "GS Paper II",
        maxMarks: 100,
        passingMarks: 40,
        examDate: "2027-03-10",
        startTime: "10:30",
        endTime: "12:30",
        durationMinutes: 120,
        displayOrder: 2,
      })
    ).rejects.toThrow(/overlaps/i);

    // Update rejects lowering maxMarks below highest recorded mark
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examSubject: {
          findUnique: vi.fn().mockResolvedValue(makeSubjectDbRow()),
        },
        examMark: {
          aggregate: vi.fn().mockResolvedValue({ _max: { marksObtained: 150 } }),
        },
      })
    );
    await expect(
      updateExamSubject(makeCtx(), {
        examinationId: EXAM_A1,
        subjectId: SUBJ_1,
        subjectCode: "GS1",
        subjectName: "GS Paper I",
        maxMarks: 140,
        passingMarks: 50,
        examDate: "2027-03-10",
        startTime: "09:00",
        endTime: "11:00",
        durationMinutes: 120,
        displayOrder: 1,
      })
    ).rejects.toThrow(/cannot be lower than already recorded marks/i);
  });

  it("serializes concurrent subject schedule additions via FOR UPDATE lock so second overlapping writer fails", async () => {
    const { createExamSubject } = await import(
      "@/lib/services/examination-phase4"
    );

    const committedSubjects: ReturnType<typeof makeSubjectDbRow>[] = [];
    let lockChain = Promise.resolve();

    mockPrisma.$transaction.mockImplementation(async (cb) => {
      // Simulate PostgreSQL FOR UPDATE serialization across concurrent transactions
      const prev = lockChain;
      let release!: () => void;
      lockChain = new Promise<void>((res) => {
        release = res;
      });
      await prev;
      try {
        return await cb({
          $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
          examSubject: {
            findMany: vi
              .fn()
              .mockImplementation(async (args) =>
                typeof args?.where?.examinationId === "string"
                  ? [...committedSubjects]
                  : []
              ),
            create: vi.fn().mockImplementation(async ({ data }) => {
              const row = makeSubjectDbRow({
                id: SUBJ_1,
                subjectCode: data.subjectCode,
                subjectName: data.subjectName,
                examDate: data.examDate,
                startTime: data.startTime,
                endTime: data.endTime,
              });
              committedSubjects.push(row);
              return row;
            }),
          },
        });
      } finally {
        release();
      }
    });

    const [first, second] = await Promise.allSettled([
      createExamSubject(makeCtx(), {
        examinationId: EXAM_A1,
        subjectCode: "GS1",
        subjectName: "GS Paper I",
        maxMarks: 100,
        passingMarks: 35,
        examDate: "2027-03-10",
        startTime: "09:00",
        endTime: "11:00",
        durationMinutes: 120,
        displayOrder: 1,
      }),
      createExamSubject(makeCtx(), {
        examinationId: EXAM_A1,
        subjectCode: "GS2",
        subjectName: "GS Paper II",
        maxMarks: 100,
        passingMarks: 35,
        examDate: "2027-03-10",
        startTime: "10:00",
        endTime: "12:00",
        durationMinutes: 120,
        displayOrder: 2,
      }),
    ]);

    expect(first.status).toBe("fulfilled");
    expect(second.status).toBe("rejected");
    if (second.status === "rejected") {
      expect(second.reason.message).toMatch(/overlaps/i);
    }
  });

  it("blocks subject create, update, delete, and reorder across all non-DRAFT workflow statuses", async () => {
    const {
      createExamSubject,
      updateExamSubject,
      deleteExamSubject,
      reorderExamSubjects,
    } = await import("@/lib/services/examination-phase4");

    const lockedStatuses: ExamResultStatusValue[] = [
      "RETURNED_FOR_CORRECTION",
      "MARKS_SUBMITTED",
      "UNDER_REVIEW",
      "APPROVED",
      "PUBLISHED",
    ];

    for (const status of lockedStatuses) {
      mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
        cb({
          $queryRaw: vi
            .fn()
            .mockResolvedValue([makeLockedExamRow({ result_status: status })]),
        })
      );
      await expect(
        createExamSubject(makeCtx(), {
          examinationId: EXAM_A1,
          subjectCode: "GS1",
          subjectName: "GS Paper I",
          maxMarks: 100,
          passingMarks: 35,
          examDate: "2027-03-10",
          startTime: "09:00",
          endTime: "11:00",
          durationMinutes: 120,
          displayOrder: 1,
        })
      ).rejects.toThrow(/DRAFT/i);

      mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
        cb({
          $queryRaw: vi
            .fn()
            .mockResolvedValue([makeLockedExamRow({ result_status: status })]),
          examSubject: {
            findUnique: vi.fn().mockResolvedValue(makeSubjectDbRow()),
          },
          examMark: {
            aggregate: vi.fn().mockResolvedValue({ _max: { marksObtained: null } }),
          },
        })
      );
      await expect(
        updateExamSubject(makeCtx(), {
          examinationId: EXAM_A1,
          subjectId: SUBJ_1,
          subjectCode: "GS1",
          subjectName: "GS Paper I",
          maxMarks: 100,
          passingMarks: 35,
          examDate: "2027-03-10",
          startTime: "09:00",
          endTime: "11:00",
          durationMinutes: 120,
          displayOrder: 1,
        })
      ).rejects.toThrow(/DRAFT/i);

      mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
        cb({
          $queryRaw: vi
            .fn()
            .mockResolvedValue([makeLockedExamRow({ result_status: status })]),
          examSubject: {
            findUnique: vi.fn().mockResolvedValue(makeSubjectDbRow()),
          },
          examMark: { count: vi.fn().mockResolvedValue(0) },
          examMarkCorrectionHistory: { count: vi.fn().mockResolvedValue(0) },
        })
      );
      await expect(
        deleteExamSubject(makeCtx(), EXAM_A1, SUBJ_1)
      ).rejects.toThrow(/DRAFT/i);

      mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
        cb({
          $queryRaw: vi
            .fn()
            .mockResolvedValue([makeLockedExamRow({ result_status: status })]),
        })
      );
      await expect(
        reorderExamSubjects(makeCtx(), {
          examinationId: EXAM_A1,
          orderedSubjectIds: [SUBJ_1],
        })
      ).rejects.toThrow(/DRAFT/i);
    }
  });

  it("blocks subject deletion when ExamMark or ExamMarkCorrectionHistory exists and deletes cleanly when empty", async () => {
    const { deleteExamSubject } = await import(
      "@/lib/services/examination-phase4"
    );

    // Blocked due to existing ExamMark
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examSubject: { findUnique: vi.fn().mockResolvedValue(makeSubjectDbRow()) },
        examMark: { count: vi.fn().mockResolvedValue(1) },
        examMarkCorrectionHistory: { count: vi.fn().mockResolvedValue(0) },
      })
    );
    await expect(
      deleteExamSubject(makeCtx(), EXAM_A1, SUBJ_1)
    ).rejects.toThrow(/recorded marks or mark-correction history/i);

    // Blocked due to existing ExamMarkCorrectionHistory
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examSubject: { findUnique: vi.fn().mockResolvedValue(makeSubjectDbRow()) },
        examMark: { count: vi.fn().mockResolvedValue(0) },
        examMarkCorrectionHistory: { count: vi.fn().mockResolvedValue(2) },
      })
    );
    await expect(
      deleteExamSubject(makeCtx(), EXAM_A1, SUBJ_1)
    ).rejects.toThrow(/recorded marks or mark-correction history/i);

    // Allowed when both are zero
    const deleteMock = vi.fn().mockResolvedValue(makeSubjectDbRow());
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examSubject: {
          findUnique: vi.fn().mockResolvedValue(makeSubjectDbRow()),
          delete: deleteMock,
        },
        examMark: { count: vi.fn().mockResolvedValue(0) },
        examMarkCorrectionHistory: { count: vi.fn().mockResolvedValue(0) },
      })
    );

    const deleted = await deleteExamSubject(makeCtx(), EXAM_A1, SUBJ_1);
    expect(deleted.id).toBe(SUBJ_1);
    expect(deleteMock).toHaveBeenCalledWith({ where: { id: SUBJ_1 } });
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EXAM_SUBJECT_DELETED",
        entityId: SUBJ_1,
      })
    );
  });

  it("reorders subjects safely inside one transaction and rejects duplicates, missing, or foreign subject IDs", async () => {
    const { reorderExamSubjects } = await import(
      "@/lib/services/examination-phase4"
    );

    // Duplicate IDs rejected
    await expect(
      reorderExamSubjects(makeCtx(), {
        examinationId: EXAM_A1,
        orderedSubjectIds: [SUBJ_1, SUBJ_1],
      })
    ).rejects.toThrow(/duplicate/i);

    // Foreign or incomplete IDs rejected
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examSubject: {
          findMany: vi.fn().mockResolvedValue([
            { id: SUBJ_1, subjectCode: "GS1", displayOrder: 1 },
            { id: SUBJ_2, subjectCode: "CSAT", displayOrder: 2 },
          ]),
        },
      })
    );
    await expect(
      reorderExamSubjects(makeCtx(), {
        examinationId: EXAM_A1,
        orderedSubjectIds: [SUBJ_1, SUBJ_FOREIGN],
      })
    ).rejects.toThrow(/every subject belonging to this examination/i);

    // Valid reorder updates displayOrder 1..N sequentially and records audit metadata
    const updateCalls: Array<{ id: string; displayOrder: number }> = [];
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examSubject: {
          findMany: vi.fn().mockResolvedValue([
            { id: SUBJ_1, subjectCode: "GS1", displayOrder: 1 },
            { id: SUBJ_2, subjectCode: "CSAT", displayOrder: 2 },
          ]),
          update: vi.fn().mockImplementation(async ({ where, data }) => {
            updateCalls.push({ id: where.id, displayOrder: data.displayOrder });
            return makeSubjectDbRow({
              id: where.id,
              subjectCode: where.id === SUBJ_2 ? "CSAT" : "GS1",
              displayOrder: data.displayOrder,
            });
          }),
        },
      })
    );

    const reordered = await reorderExamSubjects(makeCtx(), {
      examinationId: EXAM_A1,
      orderedSubjectIds: [SUBJ_2, SUBJ_1],
    });
    expect(updateCalls).toEqual([
      { id: SUBJ_2, displayOrder: 1 },
      { id: SUBJ_1, displayOrder: 2 },
    ]);
    expect(reordered.subjects.map((s) => s.id)).toEqual([SUBJ_2, SUBJ_1]);
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EXAM_SUBJECT_REORDERED",
        entityId: EXAM_A1,
      })
    );
  });

  it("detects cross-examination timetable conflict warnings without blocking creation or timetable view", async () => {
    const { createExamSubject, getExamTimetable } = await import(
      "@/lib/services/examination-phase4"
    );

    const conflictingOtherRow = {
      id: SUBJ_FOREIGN,
      subjectCode: "OPT1",
      subjectName: "Optional Test 1",
      examDate: new Date("2027-03-10T00:00:00.000Z"),
      startTime: new Date("1970-01-01T10:00:00.000Z"),
      endTime: new Date("1970-01-01T12:00:00.000Z"),
      examination: {
        id: EXAM_A2,
        code: "UPSC-OPT-01",
        name: "Optional Mock Series",
        examType: "MOCK_TEST",
        batchId: BATCH_A1,
        batch: { code: "UPSC-B1" },
      },
    };

    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examSubject: {
          findMany: vi
            .fn()
            .mockResolvedValueOnce([]) // existing subjects in EXAM_A1
            .mockResolvedValueOnce([conflictingOtherRow]), // cross-exam check
          create: vi.fn().mockResolvedValue(makeSubjectDbRow()),
        },
      })
    );

    const createRes = await createExamSubject(makeCtx(), {
      examinationId: EXAM_A1,
      subjectCode: "GS1",
      subjectName: "General Studies Paper I",
      maxMarks: 200,
      passingMarks: 66,
      examDate: "2027-03-10",
      startTime: "09:00",
      endTime: "11:00",
      durationMinutes: 120,
      displayOrder: 1,
    });

    expect(createRes.subject.id).toBe(SUBJ_1);
    expect(createRes.conflicts).toHaveLength(1);
    expect(createRes.conflicts[0]).toMatchObject({
      examinationId: EXAM_A2,
      examinationCode: "UPSC-OPT-01",
      subjectCode: "OPT1",
      batchCode: "UPSC-B1",
      examDate: "2027-03-10",
      startTime: "10:00",
      endTime: "12:00",
    });

    // getExamTimetable surfaces conflicts too
    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_A1,
      instituteId: INST_A,
      branchId: BRANCH_A1,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      batchId: BATCH_A1,
      code: "UPSC-2027-01",
      name: "UPSC Prelims Test 01",
      examType: "MOCK_TEST",
      startDate: new Date("2027-03-10T00:00:00.000Z"),
      endDate: new Date("2027-03-12T00:00:00.000Z"),
      isActive: true,
      resultStatus: "DRAFT",
    });
    mockPrisma.examSubject.findMany
      .mockResolvedValueOnce([makeSubjectDbRow()])
      .mockResolvedValueOnce([conflictingOtherRow]);

    const timetable = await getExamTimetable(makeCtx(), EXAM_A1);
    expect(timetable.status).toBe("OK");
    if (timetable.status === "OK") {
      expect(timetable.subjects).toHaveLength(1);
      expect(timetable.crossExamConflicts).toHaveLength(1);
    }
  });

  it("enforces institute isolation, branch isolation, permissions, and portal-user restrictions", async () => {
    const {
      getExamSubjects,
      getExamTimetable,
      createExamSubject,
    } = await import("@/lib/services/examination-phase4");

    // 1. Missing EXAMINATIONS_VIEW permission rejected
    await expect(
      getExamSubjects(makeCtx({ permissions: [] }), EXAM_A1)
    ).rejects.toThrow(/forbidden/i);

    // 2. Non-manager denied create
    await expect(
      createExamSubject(
        makeCtx({
          roles: ["FACULTY"],
          permissions: [PERMISSIONS.EXAMINATIONS_VIEW],
          isGlobalScope: false,
        }),
        {
          examinationId: EXAM_A1,
          subjectCode: "GS1",
          subjectName: "GS Paper I",
          maxMarks: 100,
          passingMarks: 35,
          examDate: "2027-03-10",
          startTime: "09:00",
          endTime: "11:00",
          durationMinutes: 120,
          displayOrder: 1,
        }
      )
    ).rejects.toThrow(/forbidden/i);

    // 3. Portal user denied writes even with tampered permissions
    await expect(
      createExamSubject(
        makeCtx({
          roles: ["STUDENT"],
          permissions: [
            PERMISSIONS.EXAMINATIONS_VIEW,
            PERMISSIONS.EXAMINATIONS_MANAGE,
          ],
          isGlobalScope: false,
          studentId: STU_1,
        }),
        {
          examinationId: EXAM_A1,
          subjectCode: "GS1",
          subjectName: "GS Paper I",
          maxMarks: 100,
          passingMarks: 35,
          examDate: "2027-03-10",
          startTime: "09:00",
          endTime: "11:00",
          durationMinutes: 120,
          displayOrder: 1,
        }
      )
    ).rejects.toThrow(/forbidden/i);

    // 4. Cross-institute examination hidden as NOT_FOUND
    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_A1,
      instituteId: "99999999-1111-4111-8111-111111111111",
      branchId: BRANCH_A1,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      batchId: BATCH_A1,
      code: "OTHER",
      name: "Other Inst Exam",
      examType: "MOCK_TEST",
      startDate: new Date("2027-03-10T00:00:00.000Z"),
      endDate: new Date("2027-03-12T00:00:00.000Z"),
      isActive: true,
      resultStatus: "PUBLISHED",
    });
    expect(await getExamSubjects(makeCtx(), EXAM_A1)).toEqual({
      status: "NOT_FOUND",
    });

    // 5. Branch manager denied foreign branch
    const branchManagerCtx = makeCtx({
      roles: ["BRANCH_MANAGER"],
      isGlobalScope: false,
      allowedBranchIds: [BRANCH_A1],
    });
    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_A2,
      instituteId: INST_A,
      branchId: BRANCH_A2,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      batchId: null,
      code: "B2-EXAM",
      name: "Branch 2 Exam",
      examType: "MOCK_TEST",
      startDate: new Date("2027-03-10T00:00:00.000Z"),
      endDate: new Date("2027-03-12T00:00:00.000Z"),
      isActive: true,
      resultStatus: "DRAFT",
    });
    expect(await getExamSubjects(branchManagerCtx, EXAM_A2)).toEqual({
      status: "FORBIDDEN",
    });

    // 6. Branch manager denied mutating foreign branch after FOR UPDATE lock
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi
          .fn()
          .mockResolvedValue([makeLockedExamRow({ branch_id: BRANCH_A2 })]),
      })
    );
    await expect(
      createExamSubject(branchManagerCtx, {
        examinationId: EXAM_A1,
        subjectCode: "GS1",
        subjectName: "GS Paper I",
        maxMarks: 100,
        passingMarks: 35,
        examDate: "2027-03-10",
        startTime: "09:00",
        endTime: "11:00",
        durationMinutes: 120,
        displayOrder: 1,
      })
    ).rejects.toThrow(/forbidden/i);

    // 7. Portal student only receives published registered exam timetable with zero cross-exam conflict leakage
    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_A1,
      instituteId: INST_A,
      branchId: BRANCH_A1,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      batchId: BATCH_A1,
      code: "UPSC-2027-01",
      name: "UPSC Prelims Test 01",
      examType: "MOCK_TEST",
      startDate: new Date("2027-03-10T00:00:00.000Z"),
      endDate: new Date("2027-03-12T00:00:00.000Z"),
      isActive: true,
      resultStatus: "PUBLISHED",
    });
    mockPrisma.examRegistration.findFirst.mockResolvedValueOnce({ id: "reg-1" });
    mockPrisma.examSubject.findMany.mockResolvedValueOnce([makeSubjectDbRow()]);

    const studentTimetable = await getExamTimetable(
      makeCtx({
        roles: ["STUDENT"],
        permissions: [PERMISSIONS.EXAMINATIONS_VIEW],
        isGlobalScope: false,
        studentId: STU_1,
      }),
      EXAM_A1
    );
    expect(studentTimetable.status).toBe("OK");
    if (studentTimetable.status === "OK") {
      expect(studentTimetable.crossExamConflicts).toEqual([]);
    }
  });
});

describe("Stage 4D Phase 4 Step 2 — Server Actions & API Routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL =
      "postgresql://postgres:password@localhost:5432/postgres";
  });

  it("executes subject server actions cleanly with permission checks and validation", async () => {
    const {
      createExamSubjectAction,
      updateExamSubjectAction,
      deleteExamSubjectAction,
      reorderExamSubjectsAction,
    } = await import("@/app/erp/exams/actions");

    mockRequireApiPermission.mockResolvedValue(makeCtx());

    // Invalid UUID on delete/reorder rejected cleanly
    const badDelete = await deleteExamSubjectAction("bad-id", SUBJ_1);
    expect(badDelete.ok).toBe(false);
    expect(badDelete.message).toMatch(/invalid examination/i);

    const badReorder = await reorderExamSubjectsAction(EXAM_A1, [SUBJ_1, SUBJ_1]);
    expect(badReorder.ok).toBe(false);
    expect(badReorder.message).toMatch(/duplicate/i);

    // Valid createExamSubjectAction surfaces cross-exam conflict warning count
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examSubject: {
          findMany: vi
            .fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([
              {
                id: SUBJ_FOREIGN,
                subjectCode: "OPT1",
                subjectName: "Optional",
                examDate: new Date("2027-03-10T00:00:00.000Z"),
                startTime: new Date("1970-01-01T10:00:00.000Z"),
                endTime: new Date("1970-01-01T12:00:00.000Z"),
                examination: {
                  id: EXAM_A2,
                  code: "OPT-27",
                  name: "Optional Series",
                  examType: "MOCK_TEST",
                  batchId: BATCH_A1,
                  batch: { code: "B1" },
                },
              },
            ]),
          create: vi.fn().mockResolvedValue(makeSubjectDbRow()),
        },
      })
    );

    const createActionRes = await createExamSubjectAction(
      { ok: false },
      buildSubjectFormData()
    );
    expect(createActionRes.ok).toBe(true);
    expect(createActionRes.createdId).toBe(SUBJ_1);
    expect(createActionRes.warnings).toHaveLength(1);

    // Valid updateExamSubjectAction
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examSubject: {
          findUnique: vi.fn().mockResolvedValue(makeSubjectDbRow()),
          findMany: vi
            .fn()
            .mockResolvedValueOnce([makeSubjectDbRow()])
            .mockResolvedValueOnce([]),
          update: vi.fn().mockResolvedValue(makeSubjectDbRow({ maxMarks: 250 })),
        },
        examMark: {
          aggregate: vi.fn().mockResolvedValue({ _max: { marksObtained: null } }),
        },
      })
    );
    const updateActionRes = await updateExamSubjectAction(
      { ok: false },
      buildSubjectFormData({ subjectId: SUBJ_1, maxMarks: "250" })
    );
    expect(updateActionRes.ok).toBe(true);

    // Valid reorderExamSubjectsAction
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examSubject: {
          findMany: vi.fn().mockResolvedValue([
            { id: SUBJ_1, subjectCode: "GS1", displayOrder: 1 },
          ]),
          update: vi.fn().mockResolvedValue(makeSubjectDbRow()),
        },
      })
    );
    const reorderActionRes = await reorderExamSubjectsAction(EXAM_A1, [SUBJ_1]);
    expect(reorderActionRes.ok).toBe(true);
  });

  it("enforces same-origin, UUID, branch scope, and no-store headers on all subject API routes", async () => {
    const { GET: getSubjects, POST: postSubject } = await import(
      "@/app/api/erp/exams/[id]/subjects/route"
    );
    const { PATCH: patchSubject, DELETE: deleteSubject } = await import(
      "@/app/api/erp/exams/[id]/subjects/[subjectId]/route"
    );
    const { POST: postReorder } = await import(
      "@/app/api/erp/exams/[id]/subjects/reorder/route"
    );

    mockRequireApiPermission.mockResolvedValue(makeCtx());

    // Cross-origin writes rejected with 403 and no-store
    const crossPost = await postSubject(
      new Request(`https://erp.academy.edu/api/erp/exams/${EXAM_A1}/subjects`, {
        method: "POST",
        headers: { origin: "https://evil.test" },
      }),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(crossPost.status).toBe(403);
    expect(crossPost.headers.get("cache-control")).toContain("no-store");

    // Missing Origin and Referer rejected with 403
    const missingOriginPatch = await patchSubject(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/subjects/${SUBJ_1}`,
        { method: "PATCH" }
      ),
      { params: Promise.resolve({ id: EXAM_A1, subjectId: SUBJ_1 }) }
    );
    expect(missingOriginPatch.status).toBe(403);
    expect(missingOriginPatch.headers.get("cache-control")).toContain("no-store");

    const crossDelete = await deleteSubject(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/subjects/${SUBJ_1}`,
        {
          method: "DELETE",
          headers: { origin: "http://erp.academy.edu" }, // HTTP vs HTTPS rejected
        }
      ),
      { params: Promise.resolve({ id: EXAM_A1, subjectId: SUBJ_1 }) }
    );
    expect(crossDelete.status).toBe(403);
    expect(crossDelete.headers.get("cache-control")).toContain("no-store");

    const crossReorder = await postReorder(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/subjects/reorder`,
        {
          method: "POST",
          headers: { origin: "https://attacker.test" },
        }
      ),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(crossReorder.status).toBe(403);
    expect(crossReorder.headers.get("cache-control")).toContain("no-store");

    // Invalid UUIDs return 400 with no-store
    const badGet = await getSubjects(
      new Request("https://erp.academy.edu/api/erp/exams/not-a-uuid/subjects"),
      { params: Promise.resolve({ id: "not-a-uuid" }) }
    );
    expect(badGet.status).toBe(400);
    expect(badGet.headers.get("cache-control")).toContain("no-store");

    const badSubjectUuid = await patchSubject(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/subjects/bad-id`,
        {
          method: "PATCH",
          headers: {
            origin: "https://erp.academy.edu",
            "content-type": "application/json",
          },
          body: JSON.stringify({}),
        }
      ),
      { params: Promise.resolve({ id: EXAM_A1, subjectId: "bad-id" }) }
    );
    expect(badSubjectUuid.status).toBe(400);
    expect(badSubjectUuid.headers.get("cache-control")).toContain("no-store");

    // Valid GET ?view=timetable returns 200 with no-store
    mockPrisma.examination.findUnique.mockResolvedValueOnce({
      id: EXAM_A1,
      instituteId: INST_A,
      branchId: BRANCH_A1,
      academicYearId: YEAR_A1,
      courseId: COURSE_A1,
      batchId: BATCH_A1,
      code: "UPSC-2027-01",
      name: "UPSC Prelims Test 01",
      examType: "MOCK_TEST",
      startDate: new Date("2027-03-10T00:00:00.000Z"),
      endDate: new Date("2027-03-12T00:00:00.000Z"),
      isActive: true,
      resultStatus: "DRAFT",
    });
    mockPrisma.examSubject.findMany
      .mockResolvedValueOnce([makeSubjectDbRow()])
      .mockResolvedValueOnce([]);

    const okGet = await getSubjects(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/subjects?view=timetable`
      ),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(okGet.status).toBe(200);
    expect(okGet.headers.get("cache-control")).toContain("no-store");

    // Same-origin POST subject returns 201 with no-store
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examSubject: {
          findMany: vi
            .fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([]),
          create: vi.fn().mockResolvedValue(makeSubjectDbRow()),
        },
      })
    );
    const okPost = await postSubject(
      new Request(`https://erp.academy.edu/api/erp/exams/${EXAM_A1}/subjects`, {
        method: "POST",
        headers: {
          origin: "https://erp.academy.edu",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          subjectCode: "GS1",
          subjectName: "General Studies Paper I",
          maxMarks: 200,
          passingMarks: 66,
          examDate: "2027-03-10",
          startTime: "09:00",
          endTime: "11:00",
          durationMinutes: 120,
          displayOrder: 1,
        }),
      }),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(okPost.status).toBe(201);
    expect(okPost.headers.get("cache-control")).toContain("no-store");

    // Same-origin POST reorder returns 200 with no-store
    mockPrisma.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([makeLockedExamRow()]),
        examSubject: {
          findMany: vi.fn().mockResolvedValue([
            { id: SUBJ_1, subjectCode: "GS1", displayOrder: 1 },
          ]),
          update: vi.fn().mockResolvedValue(makeSubjectDbRow()),
        },
      })
    );
    const okReorder = await postReorder(
      new Request(
        `https://erp.academy.edu/api/erp/exams/${EXAM_A1}/subjects/reorder`,
        {
          method: "POST",
          headers: {
            origin: "https://erp.academy.edu",
            "content-type": "application/json",
          },
          body: JSON.stringify({ orderedSubjectIds: [SUBJ_1] }),
        }
      ),
      { params: Promise.resolve({ id: EXAM_A1 }) }
    );
    expect(okReorder.status).toBe(200);
    expect(okReorder.headers.get("cache-control")).toContain("no-store");
  });
});
