import type { WriteOwner } from '@/lib/api/write-owner';
import { z } from 'zod';
import { ReviewerKeysSchema, ReviewerKeyCreatedSchema, ReviewerTargetsSchema, type ReviewerKeyCreate } from '@continuum/shared';
import { apiRequestParsed } from '@/lib/api/client';

const root = '/teacher/reviewer-access';
const ok = z.strictObject({ ok: z.literal(true) });
export const reviewerApi = {
  keys: () => apiRequestParsed(`${root}/keys`, ReviewerKeysSchema),
  targets: () => apiRequestParsed(`${root}/targets`, ReviewerTargetsSchema),
  createKey: (owner: WriteOwner, body: ReviewerKeyCreate, signal: AbortSignal) => apiRequestParsed(`${root}/keys`, ReviewerKeyCreatedSchema, { owner, method: 'POST', body, signal }),
  revokeKey: (owner: WriteOwner, id: string) => apiRequestParsed(`${root}/keys/${id}`, ok, { owner, method: 'DELETE' }),
};
