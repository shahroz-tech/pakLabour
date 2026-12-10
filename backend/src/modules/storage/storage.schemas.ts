import { z } from 'zod';
import { STORAGE_CATEGORY_KEYS } from './storage.constants';

const categoryEnum = z.enum(STORAGE_CATEGORY_KEYS as [string, ...string[]]);

export const createUploadSchema = z.object({
  category: categoryEnum,
  filename: z.string().trim().min(1).max(255),
  contentType: z.string().trim().min(3).max(120),
  sizeBytes: z.coerce.number().int().positive(),
  entityType: z.string().trim().max(60).optional(),
  entityId: z.string().trim().max(64).optional()
});

export const fileIdParamsSchema = z.object({
  fileId: z.string().trim().min(1).max(64)
});

export const listFilesQuerySchema = z.object({
  entityType: z.string().trim().max(60).optional(),
  entityId: z.string().trim().max(64).optional(),
  category: categoryEnum.optional()
});

export type CreateUploadInput = z.infer<typeof createUploadSchema>;
