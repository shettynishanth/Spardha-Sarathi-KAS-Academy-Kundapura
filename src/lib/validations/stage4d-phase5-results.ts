import { z } from "zod";

export const EXAM_RESULT_OUTCOMES = [
  "PASS",
  "FAIL",
  "ABSENT",
  "EXEMPT",
] as const;

export type ExamResultOutcomeValue = (typeof EXAM_RESULT_OUTCOMES)[number];

export const EXAM_RESULT_OUTCOME_LABELS: Record<
  ExamResultOutcomeValue,
  string
> = {
  PASS: "Pass",
  FAIL: "Fail",
  ABSENT: "Absent",
  EXEMPT: "Exempt",
};

export const EXAM_RESULT_CALCULATION_STATES = [
  "NOT_CALCULATED",
  "CALCULATED_CURRENT",
  "STALE",
] as const;

export type ExamResultCalculationState =
  (typeof EXAM_RESULT_CALCULATION_STATES)[number];

export const EXAM_RESULTS_PREVIEW_SORT_FIELDS = [
  "totalObtained",
  "percentage",
  "studentName",
  "admissionNumber",
] as const;

export type ExamResultsPreviewSortBy =
  (typeof EXAM_RESULTS_PREVIEW_SORT_FIELDS)[number];

const optionalReasonSchema = z
  .string()
  .trim()
  .max(300, "Reason cannot exceed 300 characters.")
  .optional()
  .transform((v) => (v && v.length > 0 ? v : undefined));

export const calculateExamResultsSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  reason: optionalReasonSchema,
});

export const examResultsPreviewQuerySchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  search: z
    .string()
    .trim()
    .max(120, "Search query cannot exceed 120 characters.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  batchId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (!v || v.toUpperCase() === "ALL" ? undefined : v))
    .refine(
      (v) => v === undefined || z.string().uuid().safeParse(v).success,
      "Invalid batch filter."
    ),
  outcome: z
    .string()
    .trim()
    .optional()
    .transform((v) => {
      const upper = v?.toUpperCase();
      if (!upper || upper === "ALL") return "ALL";
      return upper;
    })
    .pipe(
      z.enum(["ALL", ...EXAM_RESULT_OUTCOMES], {
        errorMap: () => ({ message: "Invalid result outcome filter." }),
      })
    ),
  sortBy: z.enum(EXAM_RESULTS_PREVIEW_SORT_FIELDS).default("totalObtained"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce
    .number()
    .int("Page must be a whole number.")
    .min(1, "Page must be at least 1.")
    .default(1),
  pageSize: z.coerce
    .number()
    .int("Page size must be a whole number.")
    .min(1, "Page size must be at least 1.")
    .max(100, "Page size cannot exceed 100.")
    .default(25),
});

export type CalculateExamResultsInput = z.infer<
  typeof calculateExamResultsSchema
>;
export type ExamResultsPreviewQueryInput = z.infer<
  typeof examResultsPreviewQuerySchema
>;
