import { z } from 'zod';
import { validatePasswordPolicy } from '../../utils/jwt';

export const staffQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  roleId: z.string().optional(),
  isActive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true'))
});

export const createStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().min(7).max(20).optional(),
  roleId: z.string().min(1),
  department: z.string().trim().max(80).optional(),
  password: z.string().superRefine((val, ctx) => {
    const policy = validatePasswordPolicy(val);
    if (!policy.valid) {
      for (const err of policy.errors) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
      }
    }
  })
});

export const updateStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  department: z.string().trim().max(80).nullable().optional(),
  roleId: z.string().min(1).optional(),
  isActive: z.boolean().optional()
});

export const staffParamsSchema = z.object({
  id: z.string().min(1)
});
