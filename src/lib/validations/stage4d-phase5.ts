import { z } from "zod";

export const EXAM_MARK_STATUSES = ["EVALUATED", "ABSENT", "EXEMPT"] as const;
export type ExamMarkStatusValue = (typeof EXAM_MARK_STATUSES)[number];

export const EXAM_MARK_STATUS_LABELS: Record<ExamMarkStatusValue, string> = {
  EVALUATED: "Evaluated",
  ABSENT: "Absent",
  EXEMPT: "Exempt",
};

export const MAX_BULK_MARK_ENTRIES = 500;
const MAX_DECIMAL_7_2_MARKS = 99999.99;

function hasAtMostTwoDecimals(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

/**
 * Preserves the strict distinction between `null` / blank (`""`) and numeric `0`:
 * - `null`, `undefined`, or blank string `""` -> `null`
 * - finite numeric string / number -> parsed number
 * - booleans or non-numeric garbage -> rejected by Zod number checks
 */
const nullableMarksObtainedSchema = z.preprocess(
  (raw) => {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === "string") {
      const trimmed = raw.trim();
      return trimmed.length === 0 ? null : Number(trimmed);
    }
    if (typeof raw === "boolean") {
      return Number.NaN;
    }
    return raw;
  },
  z
    .number({ invalid_type_error: "Marks must be a valid number." })
    .finite("Marks must be a finite number.")
    .min(0, "Marks cannot be negative.")
    .max(
      MAX_DECIMAL_7_2_MARKS,
      `Marks cannot exceed ${MAX_DECIMAL_7_2_MARKS}.`
    )
    .refine(
      hasAtMostTwoDecimals,
      "Marks can have at most 2 decimal places."
    )
    .nullable()
);

const optionalRemarksSchema = z
  .string()
  .trim()
  .max(300, "Remarks cannot exceed 300 characters.")
  .optional()
  .transform((v) => (v && v.length > 0 ? v : undefined));

const mandatoryReasonSchema = (label = "Reason") =>
  z
    .string()
    .trim()
    .min(3, `${label} must be at least 3 characters.`)
    .max(300, `${label} cannot exceed 300 characters.`);

const optionalReasonSchema = z
  .string()
  .trim()
  .max(300, "Reason cannot exceed 300 characters.")
  .optional()
  .transform((v) => (v && v.length > 0 ? v : undefined));

const optionalExpectedUpdatedAtSchema = z
  .preprocess(
    (raw) => {
      if (raw === null || raw === undefined) return null;
      if (typeof raw === "string") {
        const trimmed = raw.trim();
        return trimmed.length === 0 ? null : trimmed;
      }
      return raw;
    },
    z
      .string()
      .datetime({
        offset: true,
        message: "Version token must be a valid ISO-8601 timestamp.",
      })
      .nullable()
  )
  .optional();

const optionalUuidFilterSchema = (label: string) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v) => (!v || v.toUpperCase() === "ALL" ? undefined : v))
    .refine(
      (v) => v === undefined || z.string().uuid().safeParse(v).success,
      `Invalid ${label}.`
    );

function validateMarkStatusAndValueConsistency(
  data: {
    status: ExamMarkStatusValue;
    marksObtained: number | null;
  },
  options: { requireMarksWhenEvaluated: boolean },
  ctx: z.RefinementCtx
) {
  if (
    (data.status === "ABSENT" || data.status === "EXEMPT") &&
    data.marksObtained !== null
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["marksObtained"],
      message: `${EXAM_MARK_STATUS_LABELS[data.status]} students cannot have numeric marks; marks must be blank/null.`,
    });
    return;
  }

  if (
    options.requireMarksWhenEvaluated &&
    data.status === "EVALUATED" &&
    data.marksObtained === null
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["marksObtained"],
      message:
        "Submitted EVALUATED marks cannot be blank; enter numeric marks (0 or higher) or mark ABSENT/EXEMPT.",
    });
  }
}

const baseMarkStudentItemSchema = z.object({
  registrationId: z.string().uuid("Invalid exam registration identifier."),
  studentId: z.string().uuid("Invalid student identifier."),
  status: z.enum(EXAM_MARK_STATUSES, {
    errorMap: () => ({
      message: "Mark status must be EVALUATED, ABSENT, or EXEMPT.",
    }),
  }),
  marksObtained: nullableMarksObtainedSchema,
  remarks: optionalRemarksSchema,
  expectedUpdatedAt: optionalExpectedUpdatedAtSchema,
});

export const examMarkDraftItemSchema = baseMarkStudentItemSchema.superRefine(
  (data, ctx) =>
    validateMarkStatusAndValueConsistency(
      data,
      { requireMarksWhenEvaluated: false },
      ctx
    )
);

export const examMarkSubmittedItemSchema = baseMarkStudentItemSchema.superRefine(
  (data, ctx) =>
    validateMarkStatusAndValueConsistency(
      data,
      { requireMarksWhenEvaluated: true },
      ctx
    )
);

export const examMarkSingleEntrySchema = baseMarkStudentItemSchema
  .extend({
    examinationId: z.string().uuid("Invalid examination identifier."),
    examSubjectId: z.string().uuid("Invalid examination subject identifier."),
    isDraft: z.boolean().default(true),
  })
  .superRefine((data, ctx) =>
    validateMarkStatusAndValueConsistency(
      data,
      { requireMarksWhenEvaluated: !data.isDraft },
      ctx
    )
  );

function ensureUniqueStudentsAndRegistrations(
  entries: Array<{ registrationId: string; studentId: string }>,
  ctx: z.RefinementCtx
) {
  const regIds = new Set<string>();
  const stuIds = new Set<string>();
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (regIds.has(entry.registrationId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [i, "registrationId"],
        message: "Duplicate exam registration entries are not permitted.",
      });
    }
    regIds.add(entry.registrationId);

    if (stuIds.has(entry.studentId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [i, "studentId"],
        message: "Duplicate student entries are not permitted.",
      });
    }
    stuIds.add(entry.studentId);
  }
}

export const examMarksBulkDraftSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  examSubjectId: z.string().uuid("Invalid examination subject identifier."),
  entries: z
    .array(examMarkDraftItemSchema)
    .min(1, "Provide at least one student mark entry to save.")
    .max(
      MAX_BULK_MARK_ENTRIES,
      `Cannot save more than ${MAX_BULK_MARK_ENTRIES} mark entries at once.`
    )
    .superRefine(ensureUniqueStudentsAndRegistrations),
});

export const examSubjectMarksSubmitSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  examSubjectId: z.string().uuid("Invalid examination subject identifier."),
  entries: z
    .array(examMarkSubmittedItemSchema)
    .min(1, "Provide at least one student mark entry when submitting inline.")
    .max(
      MAX_BULK_MARK_ENTRIES,
      `Cannot submit more than ${MAX_BULK_MARK_ENTRIES} mark entries at once.`
    )
    .superRefine(ensureUniqueStudentsAndRegistrations)
    .optional(),
});

export const examMarksSubmitSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  reason: optionalReasonSchema,
});

export const examStartReviewSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  reason: optionalReasonSchema,
});

export const examReturnForCorrectionSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  reason: mandatoryReasonSchema("Return-for-correction reason"),
});

export const examMarkCorrectionSchema = z
  .object({
    examinationId: z.string().uuid("Invalid examination identifier."),
    examSubjectId: z.string().uuid("Invalid examination subject identifier."),
    markId: z.string().uuid("Invalid mark record identifier."),
    status: z.enum(EXAM_MARK_STATUSES, {
      errorMap: () => ({
        message: "Mark status must be EVALUATED, ABSENT, or EXEMPT.",
      }),
    }),
    marksObtained: nullableMarksObtainedSchema,
    remarks: optionalRemarksSchema,
    reason: mandatoryReasonSchema("Correction reason"),
    expectedUpdatedAt: optionalExpectedUpdatedAtSchema,
  })
  .superRefine((data, ctx) =>
    validateMarkStatusAndValueConsistency(
      data,
      { requireMarksWhenEvaluated: true },
      ctx
    )
  );

export const examMarkHistoryFilterSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  examSubjectId: optionalUuidFilterSchema("subject identifier"),
  studentId: optionalUuidFilterSchema("student identifier"),
  correctedById: optionalUuidFilterSchema("reviewer/corrector identifier"),
  page: z.coerce
    .number()
    .int("Page must be a whole number.")
    .min(1, "Page must be at least 1.")
    .default(1),
  pageSize: z.coerce
    .number()
    .int("Page size must be a whole number.")
    .min(1, "Page size must be at least 1.")
    .max(50, "Page size cannot exceed 50.")
    .default(25),
});

export function validateMarksAgainstSubjectMax(
  marksObtained: number | null,
  subjectMaxMarks: number
): { valid: boolean; reason?: string } {
  if (marksObtained === null) {
    return { valid: true };
  }
  if (!Number.isFinite(marksObtained) || marksObtained < 0) {
    return { valid: false, reason: "Marks must be a non-negative finite number." };
  }
  if (!hasAtMostTwoDecimals(marksObtained)) {
    return {
      valid: false,
      reason: "Marks can have at most 2 decimal places.",
    };
  }
  if (marksObtained > subjectMaxMarks) {
    return {
      valid: false,
      reason: `Marks obtained (${marksObtained}) cannot exceed subject maximum marks (${subjectMaxMarks}).`,
    };
  }
  return { valid: true };
}

export type ExamMarkDraftItemInput = z.infer<typeof examMarkDraftItemSchema>;
export type ExamMarkSubmittedItemInput = z.infer<
  typeof examMarkSubmittedItemSchema
>;
export type ExamMarkSingleEntryInput = z.infer<
  typeof examMarkSingleEntrySchema
>;
export type ExamMarksBulkDraftInput = z.infer<typeof examMarksBulkDraftSchema>;
export type ExamSubjectMarksSubmitInput = z.infer<
  typeof examSubjectMarksSubmitSchema
>;
export type ExamMarksSubmitInput = z.infer<typeof examMarksSubmitSchema>;
export type ExamStartReviewInput = z.infer<typeof examStartReviewSchema>;
export type ExamReturnForCorrectionInput = z.infer<
  typeof examReturnForCorrectionSchema
>;
export type ExamMarkCorrectionInput = z.infer<typeof examMarkCorrectionSchema>;
export type ExamMarkHistoryFilterInput = z.infer<
  typeof examMarkHistoryFilterSchema
>;
