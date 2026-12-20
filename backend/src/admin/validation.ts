import { z } from 'zod';

export const adminUserQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  role: z.enum(['student', 'instructor', 'admin']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const adminRoleUpdateSchema = z.object({
  role: z.enum(['student', 'instructor', 'admin']),
  action: z.enum(['assign', 'revoke']),
}).strict();

export const adminUserStatusSchema = z.object({
  suspended: z.boolean(),
}).strict();

export type AdminUserQuery = z.infer<typeof adminUserQuerySchema>;
