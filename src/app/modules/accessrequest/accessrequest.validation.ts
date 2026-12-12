import { z } from 'zod'

const email = (field: string) =>
  z
    .string({ required_error: `${field} is required` })
    .trim()
    .toLowerCase()
    .email(`${field} must be a valid email address`)

// Digits plus the separators people actually type; 6–20 chars. Kept loose
// on purpose: createUser accepts any phone string, and the company can
// correct it before approving.
const phone = z
  .string({ required_error: 'Phone is required' })
  .trim()
  .regex(/^\+?[0-9\s\-()]{6,20}$/, 'Phone number is not valid')

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be at most ${max} characters`)
    .optional()
    .transform(v => (v ? v : undefined))

export const AccessRequestValidations = {
  submit: z.object({
    body: z.object({
      companyEmail: email('Company email'),
      name: z
        .string({ required_error: 'Name is required' })
        .trim()
        .min(2, 'Name is too short')
        .max(100, 'Name is too long'),
      email: email('Email'),
      phone,
      designation: optionalText(100),
      message: optionalText(500),
    }),
  }),

  verify: z.object({
    body: z.object({
      email: email('Email'),
      otp: z
        .string({ required_error: 'Code is required' })
        .trim()
        .regex(/^\d{6}$/, 'Code must be 6 digits'),
    }),
  }),

  resendOtp: z.object({
    body: z.object({
      email: email('Email'),
    }),
  }),

  approve: z.object({
    body: z.object({
      name: z.string().trim().min(2).max(100).optional(),
      phone: phone.optional(),
      designation: optionalText(100),
      address: optionalText(300),
      // Same rule as POST /auth/signup (createUserZodSchema).
      password: z
        .string({ required_error: 'Password is required' })
        .min(6, 'Password must be at least 6 characters'),
    }),
  }),

  reject: z.object({
    body: z.object({
      reason: optionalText(500),
      block: z.boolean().optional(),
    }),
  }),

  block: z.object({
    body: z.object({
      email: email('Email'),
      reason: optionalText(500),
    }),
  }),
}
