import { z } from "zod";

const optionalDecisionNoteSchema = z
  .string()
  .trim()
  .max(300, "Decision note cannot exceed 300 characters.")
  .optional()
  .transform((v) => (v && v.length > 0 ? v : undefined));

const mandatoryDecisionReasonSchema = (label: string) =>
  z
    .string()
    .trim()
    .min(3, `${label} must be at least 3 characters.`)
    .max(300, `${label} cannot exceed 300 characters.`);

export const examResultsApproveSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  reason: optionalDecisionNoteSchema,
});

export const examResultsRejectApprovalSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  reason: mandatoryDecisionReasonSchema("Rejection reason"),
});

export const examResultsPublishSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  reason: optionalDecisionNoteSchema,
});

export const examResultsReopenSchema = z.object({
  examinationId: z.string().uuid("Invalid examination identifier."),
  reason: mandatoryDecisionReasonSchema("Reopening reason"),
});

export const portalStudentResultsQuerySchema = z.object({
  studentId: z.string().uuid("Invalid student identifier."),
  search: z
    .string()
    .trim()
    .max(120, "Search query cannot exceed 120 characters.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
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
    .default(10),
});

export type ExamResultsApproveInput = z.infer<typeof examResultsApproveSchema>;
export type ExamResultsRejectApprovalInput = z.infer<
  typeof examResultsRejectApprovalSchema
>;
export type ExamResultsPublishInput = z.infer<typeof examResultsPublishSchema>;
export type ExamResultsReopenInput = z.infer<typeof examResultsReopenSchema>;
export type PortalStudentResultsQueryInput = z.infer<
  typeof portalStudentResultsQuerySchema
>;
