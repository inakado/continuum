import { z } from 'zod';
import { FeedbackImageSchema, FeedbackSummarySchema, type FeedbackChange, type FeedbackInput } from '@continuum/shared';
import { apiRequestParsed } from '@/lib/api/client';

const ok = z.object({ ok: z.literal(true) });
export const feedbackKeys = {
  inbox: ['feedback', 'inbox'] as const,
  unread: ['feedback', 'unread'] as const,
  image: (id?: string) => ['feedback', 'image', id] as const,
};
export const feedbackApi = {
  send: (body: FeedbackInput) => apiRequestParsed('/student/feedback', ok, { method: 'POST', body }),
  count: () => apiRequestParsed('/teacher/feedback/unread', z.object({ count: z.number().int().nonnegative() })),
  list: () => apiRequestParsed('/teacher/feedback', z.array(FeedbackSummarySchema)),
  image: (id: string) => apiRequestParsed(`/teacher/feedback/${id}/image`, z.object({ image: FeedbackImageSchema })),
  change: (id: string, body: FeedbackChange) => apiRequestParsed(`/teacher/feedback/${id}`, ok, { method: 'PATCH', body }),
};
