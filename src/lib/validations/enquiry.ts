import { z } from "zod";

export const enquirySchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Please enter your full name (at least 2 characters).")
    .max(100, "Name cannot exceed 100 characters."),
  phone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, "Please enter a valid 10-digit Indian mobile number."),
  email: z
    .string()
    .trim()
    .email("Please enter a valid email address.")
    .max(120),
  targetExam: z.enum(
    ["UPSC CSE", "State PSC", "SSC & Railways", "Banking & Insurance", "Defence"],
    {
      required_error: "Please select a target examination.",
    }
  ),
  preferredMode: z.enum(["Offline Classroom", "Live Online", "Hybrid"], {
    required_error: "Please select a preferred learning mode.",
  }),
  preferredBranch: z.string().trim().min(1, "Please select a study centre."),
  message: z
    .string()
    .trim()
    .max(600, "Message cannot exceed 600 characters.")
    .optional(),
  consent: z.boolean().refine((val) => val === true, {
    message: "Please accept the contact consent notice to proceed.",
  }),
  // Honeypot field for spam bots (must remain empty)
  website: z.string().max(0).optional(),
});

export type EnquiryFormValues = z.infer<typeof enquirySchema>;
