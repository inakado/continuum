import type { WriteOwner } from '@/lib/api/write-owner';
import { StudentAttemptStateSchema, StudentWorkDetailSchema, StudentWorkListSchema, StudentWorkAvailabilitySchema, type AttemptSave } from '@continuum/shared';
import { apiRequestParsed } from '@/lib/api/client';

const root = '/student/assessment-works';
export const studentWorksApi = {
  list: () => apiRequestParsed(root, StudentWorkListSchema),
  detail: (id: string, owner: WriteOwner) => apiRequestParsed(`${root}/${id}`, StudentWorkDetailSchema, { owner }),
  availability: (id: string, owner: WriteOwner) => apiRequestParsed(`${root}/${id}/availability`, StudentWorkAvailabilitySchema, { owner }),
  start: (owner: WriteOwner, id: string) => apiRequestParsed(`${root}/${id}/start`, StudentAttemptStateSchema, { owner, method: 'POST' }),
  save: (owner: WriteOwner, id: string, taskId: string, body: AttemptSave) => apiRequestParsed(`${root}/${id}/answers/${taskId}`, StudentAttemptStateSchema, { owner, method: 'PATCH', body, signal: AbortSignal.timeout(20_000) }),
  finish: (owner: WriteOwner, id: string, expectedRevision: number) => apiRequestParsed(`${root}/${id}/finish`, StudentAttemptStateSchema, { owner, method: 'POST', body: { expectedRevision } }),
};
