import { z } from "zod";

const EMAIL_MAX = 254;
// bcrypt silently truncates at 72 BYTES; enforce the byte length, not chars.
const PASSWORD_MAX_BYTES = 72;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(EMAIL_MAX)
  .pipe(z.email());

export const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .refine(
    (v) => new TextEncoder().encode(v).length <= PASSWORD_MAX_BYTES,
    "Password is too long (maximum 72 bytes)",
  )
  .refine(
    (v) => /[A-Za-z]/.test(v) && /\d/.test(v),
    "Password must contain at least one letter and one digit",
  );

export const signupSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required"),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const projectNameSchema = z
  .string()
  .trim()
  .min(1, "Project name is required")
  .max(60, "Project name must be 60 characters or fewer");

export const environmentSchema = z.enum([
  "production",
  "staging",
  "development",
]);

export const onboardingSchema = z.object({
  name: projectNameSchema,
  environment: environmentSchema,
});

export const uuidSchema = z.uuid();
