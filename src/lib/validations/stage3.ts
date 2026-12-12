import { z } from "zod";

const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;

export const studentAdmissionSchema = z.object({
  admissionNumber: z
    .string()
    .trim()
    .toUpperCase()
    .max(40)
    .optional()
    .or(z.literal("")),
  fullName: z.string().trim().min(2, "Full name is required.").max(120),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Valid date of birth is required.")
    .optional()
    .or(z.literal("")),
  gender: z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]).optional(),
  email: z.string().trim().toLowerCase().email("Valid student email is required.").max(120),
  phone: z
    .string()
    .trim()
    .regex(INDIAN_MOBILE_REGEX, "Enter a valid 10-digit Indian mobile number."),
  alternatePhone: z
    .string()
    .trim()
    .regex(INDIAN_MOBILE_REGEX, "Alternate mobile must be 10 digits.")
    .optional()
    .or(z.literal("")),
  address: z.string().trim().min(4, "Address is required.").max(250),
  city: z.string().trim().min(2, "City is required.").max(80),
  state: z.string().trim().min(2, "State is required.").max(80),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter a valid 6-digit PIN code."),
  branchId: z.string().uuid("Select a valid branch."),
  academicYearId: z.string().uuid("Select a valid academic year."),
  courseId: z.string().uuid("Select a valid course.").optional().or(z.literal("")),
  batchId: z.string().uuid("Select a valid batch.").optional().or(z.literal("")),
  admissionDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Valid admission date is required."),
  previousEducation: z.string().trim().max(150).optional().or(z.literal("")),
  qualification: z.string().trim().max(120).optional().or(z.literal("")),
  targetExam: z.string().trim().max(100).optional().or(z.literal("")),
  academicStatus: z
    .enum(["ACTIVE", "INACTIVE", "COMPLETED", "TRANSFERRED", "SUSPENDED"])
    .default("ACTIVE"),
  initialPassword: z
    .string()
    .min(10, "Portal password must be at least 10 characters.")
    .max(128)
    .optional()
    .or(z.literal("")),
  // Primary Guardian
  guardianFullName: z
    .string()
    .trim()
    .min(2, "Guardian full name is required.")
    .max(120),
  guardianRelationship: z.enum(["FATHER", "MOTHER", "GUARDIAN"]),
  guardianPhone: z
    .string()
    .trim()
    .regex(INDIAN_MOBILE_REGEX, "Guardian mobile must be 10 digits."),
  guardianEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid guardian email.")
    .optional()
    .or(z.literal("")),
  guardianAddress: z.string().trim().max(250).optional().or(z.literal("")),
  guardianIsEmergencyContact: z.boolean().default(true),
  createParentPortalAccount: z.boolean().default(false),
});

export const studentUpdateSchema = z.object({
  studentId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(120),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal("")),
  gender: z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]).optional(),
  phone: z.string().trim().regex(INDIAN_MOBILE_REGEX),
  alternatePhone: z
    .string()
    .trim()
    .regex(INDIAN_MOBILE_REGEX)
    .optional()
    .or(z.literal("")),
  address: z.string().trim().min(4).max(250),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  pincode: z.string().trim().regex(/^\d{6}$/),
  branchId: z.string().uuid(),
  academicYearId: z.string().uuid().optional().or(z.literal("")),
  courseId: z.string().uuid().optional().or(z.literal("")),
  batchId: z.string().uuid().optional().or(z.literal("")),
  previousEducation: z.string().trim().max(150).optional().or(z.literal("")),
  qualification: z.string().trim().max(120).optional().or(z.literal("")),
  targetExam: z.string().trim().max(100).optional().or(z.literal("")),
});

export const studentStatusChangeSchema = z.object({
  studentId: z.string().uuid(),
  newStatus: z.enum([
    "ACTIVE",
    "INACTIVE",
    "COMPLETED",
    "TRANSFERRED",
    "SUSPENDED",
  ]),
  reason: z.string().trim().min(3, "Provide a reason for status change.").max(250),
});

export const guardianLinkSchema = z.object({
  studentId: z.string().uuid(),
  fullName: z.string().trim().min(2, "Guardian name is required.").max(120),
  relationship: z.enum(["FATHER", "MOTHER", "GUARDIAN"]),
  phone: z
    .string()
    .trim()
    .regex(INDIAN_MOBILE_REGEX, "Guardian mobile must be 10 digits."),
  email: z.string().trim().toLowerCase().email("Valid email required.").optional().or(z.literal("")),
  address: z.string().trim().max(250).optional().or(z.literal("")),
  isPrimaryContact: z.boolean().default(false),
  isEmergencyContact: z.boolean().default(true),
  receivesAlerts: z.boolean().default(true),
  createParentPortalAccount: z.boolean().default(false),
  parentPassword: z
    .string()
    .min(10, "Parent portal password must be at least 10 characters.")
    .optional()
    .or(z.literal("")),
});

export const facultyRegistrationSchema = z.object({
  employeeCode: z
    .string()
    .trim()
    .toUpperCase()
    .max(40)
    .optional()
    .or(z.literal("")),
  fullName: z.string().trim().min(2, "Full name is required.").max(120),
  email: z.string().trim().toLowerCase().email("Valid email is required.").max(120),
  phone: z
    .string()
    .trim()
    .regex(INDIAN_MOBILE_REGEX, "Enter a valid 10-digit mobile number."),
  alternatePhone: z
    .string()
    .trim()
    .regex(INDIAN_MOBILE_REGEX)
    .optional()
    .or(z.literal("")),
  address: z.string().trim().max(250).optional().or(z.literal("")),
  designation: z.string().trim().min(2, "Designation is required.").max(100),
  department: z.string().trim().max(100).optional().or(z.literal("")),
  qualifications: z.string().trim().min(2, "Qualifications required.").max(160),
  specialization: z.string().trim().min(2, "Specialization required.").max(160),
  subjectsCsv: z.string().trim().min(2, "Enter at least one subject."),
  experienceYears: z.coerce.number().int().min(0).max(60).default(0),
  joiningDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Valid joining date is required."),
  branchId: z.string().uuid("Select a primary branch."),
  employmentType: z.enum(["FULL_TIME", "PART_TIME", "VISITING"]).default("FULL_TIME"),
  status: z.enum(["ACTIVE", "ON_LEAVE", "RESIGNED", "TERMINATED"]).default("ACTIVE"),
  bioPublic: z.string().trim().max(1000).optional().or(z.literal("")),
  isFeaturedPublic: z.boolean().default(false),
  initialPassword: z
    .string()
    .min(10, "Portal password must be at least 10 characters.")
    .optional()
    .or(z.literal("")),
});

export const facultyUpdateSchema = z.object({
  facultyId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(INDIAN_MOBILE_REGEX),
  alternatePhone: z
    .string()
    .trim()
    .regex(INDIAN_MOBILE_REGEX)
    .optional()
    .or(z.literal("")),
  address: z.string().trim().max(250).optional().or(z.literal("")),
  designation: z.string().trim().min(2).max(100),
  department: z.string().trim().max(100).optional().or(z.literal("")),
  qualifications: z.string().trim().min(2).max(160),
  specialization: z.string().trim().min(2).max(160),
  subjectsCsv: z.string().trim().min(2),
  experienceYears: z.coerce.number().int().min(0).max(60),
  branchId: z.string().uuid(),
  employmentType: z.enum(["FULL_TIME", "PART_TIME", "VISITING"]),
  status: z.enum(["ACTIVE", "ON_LEAVE", "RESIGNED", "TERMINATED"]),
  bioPublic: z.string().trim().max(1000).optional().or(z.literal("")),
  isFeaturedPublic: z.boolean().default(false),
});

export const staffRegistrationSchema = z.object({
  employeeCode: z
    .string()
    .trim()
    .toUpperCase()
    .max(40)
    .optional()
    .or(z.literal("")),
  fullName: z.string().trim().min(2, "Full name is required.").max(120),
  email: z.string().trim().toLowerCase().email("Valid email is required.").max(120),
  phone: z
    .string()
    .trim()
    .regex(INDIAN_MOBILE_REGEX, "Enter a valid 10-digit mobile number."),
  alternatePhone: z
    .string()
    .trim()
    .regex(INDIAN_MOBILE_REGEX)
    .optional()
    .or(z.literal("")),
  address: z.string().trim().max(250).optional().or(z.literal("")),
  staffType: z.enum(["ADMIN", "COUNSELOR", "ACCOUNTS", "MANAGEMENT", "FACULTY"]),
  department: z.string().trim().min(2, "Department is required.").max(100),
  designation: z.string().trim().min(2, "Designation is required.").max(100),
  joiningDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Valid joining date is required."),
  branchId: z.string().uuid("Select a branch."),
  employmentType: z.enum(["FULL_TIME", "PART_TIME", "VISITING"]).default("FULL_TIME"),
  status: z.enum(["ACTIVE", "ON_LEAVE", "RESIGNED", "TERMINATED"]).default("ACTIVE"),
  initialPassword: z
    .string()
    .min(10, "Portal password must be at least 10 characters.")
    .optional()
    .or(z.literal("")),
});

export const staffUpdateSchema = z.object({
  staffId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(INDIAN_MOBILE_REGEX),
  alternatePhone: z
    .string()
    .trim()
    .regex(INDIAN_MOBILE_REGEX)
    .optional()
    .or(z.literal("")),
  address: z.string().trim().max(250).optional().or(z.literal("")),
  staffType: z.enum(["ADMIN", "COUNSELOR", "ACCOUNTS", "MANAGEMENT", "FACULTY"]),
  department: z.string().trim().min(2).max(100),
  designation: z.string().trim().min(2).max(100),
  branchId: z.string().uuid(),
  employmentType: z.enum(["FULL_TIME", "PART_TIME", "VISITING"]),
  status: z.enum(["ACTIVE", "ON_LEAVE", "RESIGNED", "TERMINATED"]),
  statusReason: z.string().trim().max(250).optional().or(z.literal("")),
});
