import { z } from 'zod';

export const announcementCreateSchema = z.object({
  title: z.string().trim().min(3).max(180),
  content: z.string().trim().min(1).max(10_000),
}).strict();

export const communicationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const notificationListQuerySchema = z.object({
  status: z.enum(['all', 'read', 'unread']).default('all'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export type AnnouncementCreateInput = z.infer<typeof announcementCreateSchema>;
export type CommunicationListQuery = z.infer<typeof communicationListQuerySchema>;
export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;
