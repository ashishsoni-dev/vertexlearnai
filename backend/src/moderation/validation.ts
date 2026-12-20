import { z } from 'zod';

export const discussionPostReportCreateSchema = z.object({
  reason: z.string().trim().min(1).max(1000),
}).strict();

export const moderationReportListQuerySchema = z.object({
  status: z.enum(['pending', 'resolved', 'dismissed']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const moderationReportReviewSchema = z.object({
  decision: z.enum(['resolve', 'dismiss']),
  resolution_note: z.string().trim().min(1).max(2000).optional(),
}).strict();

export type DiscussionPostReportCreateInput = z.infer<typeof discussionPostReportCreateSchema>;
export type ModerationReportListQuery = z.infer<typeof moderationReportListQuerySchema>;
export type ModerationReportReviewInput = z.infer<typeof moderationReportReviewSchema>;
