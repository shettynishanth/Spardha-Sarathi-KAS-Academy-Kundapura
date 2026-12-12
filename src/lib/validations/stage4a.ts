import { z } from "zod";

export const COURSE_VERTICALS = [
  "UPSC CSE",
  "State PSC",
  "SSC & Railways",
  "Banking & Insurance",
  "Defence",
  "Other Competitive",
] as const;

export type CourseVerticalType = (typeof COURSE_VERTICALS)[number];

export const BATCH_SHIFTS = [
  "MORNING",
  "AFTERNOON",
  "EVENING",
  "WEEKEND",
] as const;

export type BatchShiftType = (typeof BATCH_SHIFTS)[number];

const COURSE_CODE_REGEX = /^[A-Z0-9-]{3,24}$/;
const BATCH_CODE_REGEX = /^[A-Z0-9-]{3,32}$/;

export const courseCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      COURSE_CODE_REGEX,
      "Course code must be 3–24 uppercase letters, numbers, or hyphens."
    ),
  title: z
    .string()
    .trim()
    .min(3, "Course title must be at least 3 characters.")
    .max(160, "Course title cannot exceed 160 characters."),
  vertical: z.enum(COURSE_VERTICALS, {
    errorMap: () => ({ message: "Select a valid competitive exam vertical." }),
  }),
  durationMonths: z.coerce
    .number()
    .int("Duration must be a whole number of months.")
    .min(1, "Duration must be at least 1 month.")
    .max(48, "Duration cannot exceed 48 months."),
  isActive: z.boolean().default(true),
});

export const courseUpdateSchema = courseCreateSchema.extend({
  courseId: z.string().uuid("Invalid course identifier."),
});

export const batchCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      BATCH_CODE_REGEX,
      "Batch code must be 3–32 uppercase letters, numbers, or hyphens."
    ),
  name: z
    .string()
    .trim()
    .min(3, "Batch name must be at least 3 characters.")
    .max(140, "Batch name cannot exceed 140 characters."),
  branchId: z.string().uuid("Select a valid branch."),
  courseId: z.string().uuid("Select a valid course."),
  academicYearId: z.string().uuid("Select a valid academic year."),
  shift: z.enum(BATCH_SHIFTS, {
    errorMap: () => ({ message: "Select a valid batch schedule shift." }),
  }),
  maxCapacity: z.coerce
    .number()
    .int("Capacity must be a whole number.")
    .min(1, "Batch capacity must be at least 1 seat.")
    .max(500, "Batch capacity cannot exceed 500 seats."),
  isActive: z.boolean().default(true),
});

export const batchUpdateSchema = batchCreateSchema.extend({
  batchId: z.string().uuid("Invalid batch identifier."),
});
