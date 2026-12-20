import { z } from 'zod';

export const resourceIdSchema = z.string().uuid();

export const lectureProgressSchema = z.object({
  watched_seconds: z.number().int().min(0).max(2_147_483_647).optional(),
  completed: z.boolean().optional(),
}).strict().refine((value) => value.watched_seconds !== undefined || value.completed !== undefined, {
  message: 'Provide watched_seconds, completed, or both.',
});

export const lectureNoteSchema = z.object({
  timestamp_seconds: z.number().int().min(0).max(2_147_483_647),
  content: z.string().trim().min(1).max(10_000),
}).strict();

export const lectureBookmarkSchema = z.object({
  timestamp_seconds: z.number().int().min(0).max(2_147_483_647),
}).strict();

export type LectureProgressInput = z.infer<typeof lectureProgressSchema>;
export type LectureNoteInput = z.infer<typeof lectureNoteSchema>;
export type LectureBookmarkInput = z.infer<typeof lectureBookmarkSchema>;
