import { z } from 'zod';

const difficultySchema = z.enum(['beginner', 'intermediate', 'advanced']);
const optionalText = () => z.string().trim().nullable().optional();

export const courseCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: optionalText(),
  category: z.string().trim().max(80).nullable().optional(),
  difficulty: difficultySchema.nullable().optional(),
  price: z.number().finite().min(0).max(99_999_999.99).default(0),
}).strict();

export const courseUpdateSchema = courseCreateSchema.partial().extend({
  price: z.number().finite().min(0).max(99_999_999.99).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field must be provided.');

export const moduleCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: optionalText(),
  order_index: z.number().int().min(0).max(2_147_483_647),
}).strict();

export const moduleUpdateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: optionalText(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field must be provided.');

export const lectureCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: optionalText(),
  duration_seconds: z.number().int().min(0).max(2_147_483_647).nullable().optional(),
  transcript: z.string().trim().nullable().optional(),
  order_index: z.number().int().min(0).max(2_147_483_647),
}).strict();

export const lectureUpdateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: optionalText(),
  duration_seconds: z.number().int().min(0).max(2_147_483_647).nullable().optional(),
  transcript: z.string().trim().nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field must be provided.');

export const reorderSchema = z.object({
  ordered_ids: z.array(z.string().uuid()).min(1).max(200),
}).strict().refine((value) => new Set(value.ordered_ids).size === value.ordered_ids.length, {
  message: 'ordered_ids must not contain duplicates.',
  path: ['ordered_ids'],
});

const pageSchema = z.coerce.number().int().min(1).max(2_147_483_647).default(1);
const limitSchema = z.coerce.number().int().min(1).max(50).default(12);

export const courseListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  difficulty: difficultySchema.optional(),
  min_rating: z.coerce.number().min(1).max(5).multipleOf(0.5).optional(),
  unrated: z.enum(['true', 'false']).optional().transform((value) => value === 'true'),
  page: pageSchema,
  limit: limitSchema,
  sort: z.enum(['newest', 'title_asc', 'title_desc']).default('newest'),
}).strict().refine((value) => !(value.min_rating !== undefined && value.unrated === true), {
  message: 'min_rating and unrated cannot be used together.',
  path: ['min_rating'],
});

export const courseRatingSchema = z.object({
  rating: z.number().int().min(1).max(5),
}).strict();

export const managedCourseListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  difficulty: difficultySchema.optional(),
  page: pageSchema,
  limit: limitSchema,
  sort: z.enum(['newest', 'title_asc', 'title_desc']).default('newest'),
}).strict();

export const pendingCourseQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
}).strict();

export const courseApprovalSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  comment: z.string().trim().max(2_000).optional(),
}).strict();

export type CourseCreateInput = z.infer<typeof courseCreateSchema>;
export type CourseUpdateInput = z.infer<typeof courseUpdateSchema>;
export type ModuleCreateInput = z.infer<typeof moduleCreateSchema>;
export type ModuleUpdateInput = z.infer<typeof moduleUpdateSchema>;
export type LectureCreateInput = z.infer<typeof lectureCreateSchema>;
export type LectureUpdateInput = z.infer<typeof lectureUpdateSchema>;
export type CourseListQuery = z.infer<typeof courseListQuerySchema>;
export type ManagedCourseListQuery = z.infer<typeof managedCourseListQuerySchema>;
