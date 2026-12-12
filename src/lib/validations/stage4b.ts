import { z } from "zod";

export const ENROLLMENT_HISTORY_STATUSES = [
  "ACTIVE",
  "TRANSFERRED",
  "WITHDRAWN",
  "COMPLETED",
  "INACTIVE",
  "SUSPENDED",
] as const;

export type EnrollmentHistoryStatusType =
  (typeof ENROLLMENT_HISTORY_STATUSES)[number];

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function isValidCalendarDateString(dateStr: string): boolean {
  if (!ISO_DATE_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

const calendarDateSchema = (label: string) =>
  z
    .string()
    .trim()
    .regex(ISO_DATE_REGEX, `${label} must be in YYYY-MM-DD format.`)
    .refine(isValidCalendarDateString, `${label} must be a valid calendar date.`);

export const enrollStudentSchema = z.object({
  studentId: z.string().uuid("Select a valid student."),
  branchId: z.string().uuid("Select a valid branch."),
  academicYearId: z.string().uuid("Select a valid academic year."),
  courseId: z.string().uuid("Select a valid course."),
  batchId: z.string().uuid("Select a valid batch."),
  effectiveFrom: calendarDateSchema("Enrollment date"),
  status: z.enum(["ACTIVE"]).default("ACTIVE"),
  notes: z.string().trim().max(300, "Notes cannot exceed 300 characters.").optional().or(z.literal("")),
});

export const transferBatchSchema = z.object({
  studentId: z.string().uuid("Invalid student identifier."),
  destinationBatchId: z.string().uuid("Select a valid destination batch."),
  effectiveDate: calendarDateSchema("Transfer effective date"),
  reason: z
    .string()
    .trim()
    .min(3, "Transfer reason must be at least 3 characters.")
    .max(250, "Transfer reason cannot exceed 250 characters."),
  notes: z.string().trim().max(300).optional().or(z.literal("")),
});

export const withdrawEnrollmentSchema = z.object({
  studentId: z.string().uuid("Invalid student identifier."),
  effectiveDate: calendarDateSchema("Withdrawal effective date"),
  reason: z
    .string()
    .trim()
    .min(3, "Withdrawal reason must be at least 3 characters.")
    .max(250, "Withdrawal reason cannot exceed 250 characters."),
});
