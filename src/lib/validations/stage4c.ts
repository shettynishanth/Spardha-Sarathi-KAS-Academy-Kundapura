import { z } from "zod";
import { isValidCalendarDateString } from "@/lib/validations/stage4b";

export const ATTENDANCE_STATUS_VALUES = [
  "PRESENT",
  "ABSENT",
  "LATE",
  "ON_LEAVE",
] as const;

export type AttendanceStatusType = (typeof ATTENDANCE_STATUS_VALUES)[number];

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Returns the current calendar date (`YYYY-MM-DD`) in Asia/Kolkata timezone
 * (used consistently across Takshashila Institute branches).
 */
export function getTodayIsoInKolkata(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function isValidAttendanceDate(
  dateStr: string,
  todayIso: string = getTodayIsoInKolkata()
): { valid: boolean; reason?: string } {
  const trimmed = dateStr.trim();
  if (!ISO_DATE_REGEX.test(trimmed) || !isValidCalendarDateString(trimmed)) {
    return {
      valid: false,
      reason: "Attendance date must be a valid calendar date in YYYY-MM-DD format.",
    };
  }
  if (trimmed < "2000-01-01") {
    return {
      valid: false,
      reason: "Attendance date cannot be earlier than 2000-01-01.",
    };
  }
  if (trimmed > todayIso) {
    return {
      valid: false,
      reason: `Attendance cannot be marked for a future date (${trimmed}).`,
    };
  }
  return { valid: true };
}

export const attendanceStatusSchema = z.enum(ATTENDANCE_STATUS_VALUES);

export const attendanceDateSchema = z
  .string()
  .trim()
  .regex(ISO_DATE_REGEX, "Attendance date must be in YYYY-MM-DD format.")
  .refine(isValidCalendarDateString, "Attendance date must be a valid calendar date.");

export const bulkAttendanceEntrySchema = z.object({
  studentId: z.string().uuid("Invalid student identifier."),
  status: attendanceStatusSchema,
  remarks: z
    .string()
    .trim()
    .max(250, "Remarks cannot exceed 250 characters.")
    .optional()
    .or(z.literal("")),
});

export const bulkSubmitAttendanceSchema = z.object({
  batchId: z.string().uuid("Select a valid batch cohort."),
  attendanceDate: attendanceDateSchema,
  entries: z
    .array(bulkAttendanceEntrySchema)
    .min(1, "Include at least one eligible student attendance entry.")
    .max(500, "Bulk submission cannot exceed 500 students at once."),
  correctionReason: z
    .string()
    .trim()
    .max(300, "Correction reason cannot exceed 300 characters.")
    .optional()
    .or(z.literal("")),
});

export const correctAttendanceRecordSchema = z.object({
  recordId: z.string().uuid("Invalid attendance record identifier."),
  status: attendanceStatusSchema,
  remarks: z
    .string()
    .trim()
    .max(250, "Remarks cannot exceed 250 characters.")
    .optional()
    .or(z.literal("")),
  reason: z
    .string()
    .trim()
    .min(3, "Correction reason must be at least 3 characters.")
    .max(300, "Correction reason cannot exceed 300 characters."),
});
