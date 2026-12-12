import { z } from "zod";
import { ROLE_CODES } from "@/lib/auth/permissions";

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email address."),
  password: z.string().min(6, "Password must be at least 6 characters."),
  next: z.string().optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid registered email address."),
});

export const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(10, "New password must be at least 10 characters long.")
      .max(128),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const createBranchSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{3,16}$/, "Branch code must be 3–16 alphanumeric/hyphen characters."),
  name: z.string().trim().min(3, "Branch name is required.").max(120),
  city: z.string().trim().min(2, "City is required.").max(80),
  state: z.string().trim().min(2, "State is required.").max(80),
  address: z.string().trim().max(250).optional(),
  phone: z.string().trim().max(30).optional(),
  email: z.string().trim().email("Invalid branch email.").optional().or(z.literal("")),
  isHeadquarters: z.boolean().default(false),
});

export const createAcademicYearSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2,4}$/, "Use format like 2027-28."),
    name: z.string().trim().min(4).max(100),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Valid start date required."),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Valid end date required."),
    isCurrent: z.boolean().default(false),
  })
  .refine((d) => d.endDate > d.startDate, {
    message: "End date must be after start date.",
    path: ["endDate"],
  });

export const assignUserRoleSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter the user's email address."),
  fullName: z.string().trim().min(2, "Full name is required.").max(100),
  roleCode: z.enum(ROLE_CODES),
  branchId: z.string().uuid().nullable().optional(),
  temporaryPassword: z
    .string()
    .min(10, "Initial password must be at least 10 characters.")
    .max(128)
    .optional()
    .or(z.literal("")),
});
