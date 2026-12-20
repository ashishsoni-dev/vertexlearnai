import { z } from 'zod';

export const discussionThreadCreateSchema = z.object({
  title: z.string().trim().min(3).max(200),
  content: z.string().trim().min(1).max(10_000),
}).strict();

export const discussionReplyCreateSchema = z.object({
  content: z.string().trim().min(1).max(10_000),
  parent_post_id: z.string().uuid(),
}).strict();

export const discussionListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export type DiscussionThreadCreateInput = z.infer<typeof discussionThreadCreateSchema>;
export type DiscussionReplyCreateInput = z.infer<typeof discussionReplyCreateSchema>;
export type DiscussionListQuery = z.infer<typeof discussionListQuerySchema>;
