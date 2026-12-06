import { z } from 'zod';
import { validatePasswordPolicy } from '../../utils/jwt';

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
  mfaCode: z.string().trim().length(6).optional()
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1).optional()
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase()
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16, 'Valid reset token is required'),
  newPassword: z.string().superRefine((val, ctx) => {
    const policy = validatePasswordPolicy(val);
    if (!policy.valid) {
      for (const err of policy.errors) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
      }
    }
  })
});

export const sessionParamsSchema = z.object({
  sessionId: z.string().min(1)
});
