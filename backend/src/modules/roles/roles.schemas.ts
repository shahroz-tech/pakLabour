import { z } from 'zod';

export const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(300).optional(),
  permissionKeys: z.array(z.string().min(1)).default([])
});

export const updateRoleSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().max(300).optional()
});

export const updateRolePermissionsSchema = z.object({
  permissionKeys: z.array(z.string().min(1))
});

export const roleParamsSchema = z.object({
  id: z.string().min(1)
});
