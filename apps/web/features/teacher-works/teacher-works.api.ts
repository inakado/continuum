import type { WriteOwner } from '@/lib/api/write-owner';
import { AssessmentWorkMutationResultSchema, AssessmentWorkDetailSchema, AssessmentWorkListSchema, AssessmentWorkVersionSchema, type AssessmentWorkArchive, type AssessmentWorkDelete, type AssessmentWorkCopy, type AssessmentWorkCreate, type AssessmentWorkUpdate } from '@continuum/shared';
import { apiRequestParsed } from '@/lib/api/client';
import { AssessmentWorkAnswerCheckResultSchema, type AssessmentWorkAnswerCheck } from '@continuum/shared';

const root = '/teacher/assessment-works';
export const teacherWorksApi = {
  list: () => apiRequestParsed(root, AssessmentWorkListSchema),
  detail: (id: string, signal?: AbortSignal) => apiRequestParsed(`${root}/${id}`, AssessmentWorkDetailSchema, { signal }),
  version: (id: string, number: number) => apiRequestParsed(`${root}/${id}/versions/${number}`, AssessmentWorkVersionSchema),
  create: (owner: WriteOwner, body: AssessmentWorkCreate) => apiRequestParsed(root, AssessmentWorkDetailSchema, { owner, method: 'POST', body }),
  copy: (owner: WriteOwner, { sourceId, input }: { sourceId: string; input: AssessmentWorkCopy }) => apiRequestParsed(`${root}/${sourceId}/copy`, AssessmentWorkDetailSchema, { owner, method: 'POST', body: input }),
  archive: (owner: WriteOwner, { id, input }: { id: string; input: AssessmentWorkArchive }) => apiRequestParsed(`${root}/${id}/archive`, AssessmentWorkMutationResultSchema, { owner, method: 'PATCH', body: input }),
  remove: (owner: WriteOwner, { id, input }: { id: string; input: AssessmentWorkDelete }) => apiRequestParsed(`${root}/${id}`, AssessmentWorkMutationResultSchema, { owner, method: 'DELETE', body: input }),
  update: (owner: WriteOwner, id: string, body: AssessmentWorkUpdate) => apiRequestParsed(`${root}/${id}`, AssessmentWorkDetailSchema, { owner, method: 'PATCH', body }),
  freeze: (owner: WriteOwner, id: string, expectedRevision: number) => apiRequestParsed(`${root}/${id}/versions`, AssessmentWorkVersionSchema, { owner, method: 'POST', body: { expectedRevision } }),
  checkAnswer: (owner: WriteOwner, id: string, body: AssessmentWorkAnswerCheck) => apiRequestParsed(`${root}/${id}/check-answer`, AssessmentWorkAnswerCheckResultSchema, { owner, method: 'POST', body }),
};
