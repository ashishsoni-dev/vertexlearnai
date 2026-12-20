import { z } from 'zod';
import { passwordByteLength } from './password.js';

const passwordSchema = z
  .string()
  .min(12, 'Password must contain at least 12 characters.')
  .refine((value) => passwordByteLength(value) <= 72, 'Password must not exceed 72 UTF-8 bytes.');

export const registerSchema = z.object({
  full_name: z.string().trim().min(2).max(150),
  email: z.string().trim().email().max(180).transform((value) => value.toLowerCase()),
  password: passwordSchema,
}).strict();

export const loginSchema = z.object({
  email: z.string().trim().email().max(180).transform((value) => value.toLowerCase()),
  password: z.string().min(1).refine((value) => passwordByteLength(value) <= 72, 'Password is too long.'),
}).strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
