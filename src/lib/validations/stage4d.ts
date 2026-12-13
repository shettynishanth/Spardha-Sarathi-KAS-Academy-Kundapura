import { z } from "zod";
import { isValidCalendarDateString } from "@/lib/validations/stage4b";

export const EXAM_TYPES = [
  "MOCK_TEST",
  "WEEKLY_TEST",
  "MONTHLY_TEST",
  "UNIT_TEST",
  "MID_TERM",
  "FINAL_EXAM",
  "MODEL_EXAM",
  "PRACTICE_TEST",
  "OTHER",
] as const;

export type ExamTypeValue = (typeof EXAM_TYPES)[number];

export const EXAM_TYPE_LABELS: Record<ExamTypeValue, string> = {
  MOCK_TEST: "Mock Test",
  WEEKLY_TEST: "Weekly Test",
  MONTHLY_TEST: "Monthly Test",
  UNIT_TEST: "Unit Test",
  MID_TERM: "Mid-Term",
  FINAL_EXAM: "Final Exam",
  MODEL_EXAM: "Model Exam",
  PRACTICE_TEST: "Practice Test",
  OTHER: "Other",
};

export const EXAM_RESULT_STATUSES = [
  "DRAFT",
  "MARKS_SUBMITTED",
  "UNDER_REVIEW",
  "RETURNED_FOR_CORRECTION",
  "APPROVED",
  "PUBLISHED",
] as const;

export type ExamResultStatusValue = (typeof EXAM_RESULT_STATUSES)[number];

export const EXAM_RESULT_STATUS_LABELS: Record<ExamResultStatusValue, string> = {
  DRAFT: "Draft",
  MARKS_SUBMITTED: "Marks Submitted",
  UNDER_REVIEW: "Under Review",
  RETURNED_FOR_CORRECTION: "Returned for Correction",
  APPROVED: "Approved",
  PUBLISHED: "Published",
};

const EXAM_CODE_REGEX = /^[A-Z0-9-]{3,32}$/;
const SUBJECT_CODE_REGEX = /^[A-Z0-9_-]{2,24}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HH_MM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const MAX_BULK_EXAM_REGISTRATIONS = 500;

export const EXAM_REGISTRATION_STATUSES = ["REGISTERED", "CANCELLED"] as const;
export type ExamRegistrationStatusValue = (typeof EXAM_REGISTRATION_STATUSES)[number];

export function parseTimeMinutes(hhmm: string): number | null {
  const trimmed = hhmm.trim();
  if (!TIME_HH_MM_REGEX.test(trimmed)) return null;
  const [h, m] = trimmed.split(":").map(Number);
  return h * 60 + m;
}

export function formatUtcTimeHhMm(date: Date): string {
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

const requiredTimeHhMmSchema = (label: string) =>
  z
    .string()
    .trim()
    .regex(TIME_HH_MM_REGEX, `${label} must be a valid 24-hour time in HH:mm format.`);

function hasAtMostTwoDecimals(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

const requiredCalendarDateSchema = (label: string) =>
  z
    .string()
    .trim()
    .regex(ISO_DATE_REGEX, `${label} must be in YYYY-MM-DD format.`)
    .refine(isValidCalendarDateString, `${label} must be a valid calendar date.`);

const optionalCalendarDateSchema = (label: string) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))
    .refine(
      (v) => v === undefined || (ISO_DATE_REGEX.test(v) && isValidCalendarDateString(v)),
      `${label} must be a valid calendar date in YYYY-MM-DD format.`
    );

const optionalUuidSchema = (label: string) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))
    .refine(
      (v) => v === undefined || z.string().uuid().safeParse(v).success,
      `Invalid ${label}.`
    );

const baseExaminationObjectSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      EXAM_CODE_REGEX,
      "Examination code must be 3–32 uppercase letters, numbers, or hyphens."
    ),
  name: z
    .string()
    .trim()
    .min(3, "Examination name must be at least 3 characters.")
    .max(160, "Examination name cannot exceed 160 characters."),
  examType: z.enum(EXAM_TYPES, {
    errorMap: () => ({ message: "Select a valid examination type." }),
  }),
  description: z
    .string()
    .trim()
    .max(1000, "Description cannot exceed 1000 characters.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  branchId: z.string().uuid("Select a valid branch."),
  academicYearId: z.string().uuid("Select a valid academic year."),
  courseId: z.string().uuid("Select a valid course."),
  batchId: optionalUuidSchema("batch"),
  startDate: requiredCalendarDateSchema("Start date"),
  endDate: requiredCalendarDateSchema("End date"),
  registrationDeadline: optionalCalendarDateSchema("Registration deadline"),
  isActive: z.boolean().default(true),
});

function validateExaminationDates(
  data: {
    startDate: string;
    endDate: string;
    registrationDeadline?: string;
  },
  ctx: z.RefinementCtx
) {
  if (data.endDate < data.startDate) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["endDate"],
      message: "End date cannot be earlier than start date.",
    });
  }
  if (data.registrationDeadline && data.registrationDeadline > data.endDate) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["registrationDeadline"],
      message: "Registration deadline cannot be after the examination end date.",
    });
  }
}

export const examinationCreateSchema =
  baseExaminationObjectSchema.superRefine(validateExaminationDates);

export const examinationUpdateSchema = baseExaminationObjectSchema
  .extend({
    examinationId: z.string().uuid("Invalid examination identifier."),
  })
  .superRefine(validateExaminationDates);

export const examinationToggleActiveSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  isActive: z.boolean(),
});

export type ExaminationCreateInput = z.infer<typeof examinationCreateSchema>;
export type ExaminationUpdateInput = z.infer<typeof examinationUpdateSchema>;

const baseExamSubjectObjectSchema = z.object({
  subjectCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      SUBJECT_CODE_REGEX,
      "Subject code must be 2–24 uppercase letters, numbers, underscores, or hyphens."
    ),
  subjectName: z
    .string()
    .trim()
    .min(2, "Subject name must be at least 2 characters.")
    .max(140, "Subject name cannot exceed 140 characters."),
  maxMarks: z.coerce
    .number()
    .finite("Maximum marks must be a finite number.")
    .positive("Maximum marks must be greater than zero.")
    .max(10000, "Maximum marks cannot exceed 10,000.")
    .refine(
      hasAtMostTwoDecimals,
      "Maximum marks can have at most 2 decimal places."
    ),
  passingMarks: z.coerce
    .number()
    .finite("Passing marks must be a finite number.")
    .min(0, "Passing marks cannot be negative.")
    .max(10000, "Passing marks cannot exceed 10,000.")
    .refine(
      hasAtMostTwoDecimals,
      "Passing marks can have at most 2 decimal places."
    ),
  examDate: requiredCalendarDateSchema("Subject exam date"),
  startTime: requiredTimeHhMmSchema("Start time"),
  endTime: requiredTimeHhMmSchema("End time"),
  durationMinutes: z.coerce
    .number()
    .int("Duration must be a whole number of minutes.")
    .min(1, "Duration must be at least 1 minute.")
    .max(1440, "Duration cannot exceed 1440 minutes."),
  instructions: z
    .string()
    .trim()
    .max(1000, "Instructions cannot exceed 1000 characters.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  displayOrder: z.coerce
    .number()
    .int("Display order must be a whole integer.")
    .min(1, "Display order must be at least 1.")
    .max(500, "Display order cannot exceed 500.")
    .default(1),
});

function validateExamSubjectConstraints(
  data: {
    maxMarks: number;
    passingMarks: number;
    startTime: string;
    endTime: string;
    durationMinutes: number;
  },
  ctx: z.RefinementCtx
) {
  if (data.passingMarks > data.maxMarks) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["passingMarks"],
      message: "Passing marks cannot exceed maximum marks.",
    });
  }

  const startMin = parseTimeMinutes(data.startTime);
  const endMin = parseTimeMinutes(data.endTime);
  if (startMin !== null && endMin !== null) {
    if (endMin <= startMin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endTime"],
        message: "End time must be later than start time.",
      });
    } else if (data.durationMinutes > endMin - startMin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["durationMinutes"],
        message:
          "Duration cannot exceed the scheduled start-to-end time slot.",
      });
    }
  }
}

export const examSubjectCreateSchema = baseExamSubjectObjectSchema
  .extend({
    examinationId: z.string().uuid("Invalid examination identifier."),
  })
  .superRefine(validateExamSubjectConstraints);

export const examSubjectUpdateSchema = baseExamSubjectObjectSchema
  .extend({
    examinationId: z.string().uuid("Invalid examination identifier."),
    subjectId: z.string().uuid("Invalid subject identifier."),
  })
  .superRefine(validateExamSubjectConstraints);

export const examSubjectReorderSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  orderedSubjectIds: z
    .array(z.string().uuid("Invalid subject identifier."))
    .min(1, "Provide at least one subject to reorder.")
    .max(500, "Cannot reorder more than 500 subjects at once.")
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Duplicate subject identifiers are not permitted when reordering."
    ),
});

export const examRegisterSingleSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  studentId: z.string().uuid("Select a valid student."),
});

export const examRegisterBulkSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  studentIds: z
    .array(z.string().uuid("Invalid student identifier."))
    .min(1, "Select at least one eligible student.")
    .max(
      MAX_BULK_EXAM_REGISTRATIONS,
      `Bulk registration cannot exceed ${MAX_BULK_EXAM_REGISTRATIONS} students at once.`
    )
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Duplicate student identifiers are not permitted in bulk registration."
    ),
});

export const examRegistrationCancelSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  registrationId: z.string().uuid("Invalid registration identifier."),
  reason: z
    .string()
    .trim()
    .min(3, "Cancellation reason must be at least 3 characters.")
    .max(300, "Cancellation reason cannot exceed 300 characters."),
});

export const examRegistrationReactivateSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  registrationId: z.string().uuid("Invalid registration identifier."),
});

export type ExamSubjectCreateInput = z.infer<typeof examSubjectCreateSchema>;
export type ExamSubjectUpdateInput = z.infer<typeof examSubjectUpdateSchema>;
export type ExamSubjectReorderInput = z.infer<typeof examSubjectReorderSchema>;
export type ExamRegisterSingleInput = z.infer<typeof examRegisterSingleSchema>;
export type ExamRegisterBulkInput = z.infer<typeof examRegisterBulkSchema>;
export type ExamRegistrationCancelInput = z.infer<
  typeof examRegistrationCancelSchema
>;
export type ExamRegistrationReactivateInput = z.infer<
  typeof examRegistrationReactivateSchema
>;
