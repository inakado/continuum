import type { WriteOwner } from '@/lib/api/write-owner';
import { AssignmentCreatedSchema, AssignmentListSchema, AssignmentPrepareSchema, AssignmentReportSchema, AssignmentRevocationPreviewSchema, AssignmentRevocationResultSchema, type AssignmentCreate, type AssignmentRevoke } from '@continuum/shared';
import { apiRequestParsed } from '@/lib/api/client';

const root = '/teacher/assessment-assignments';
export const teacherAssignmentsApi = {
  list: () => apiRequestParsed(root, AssignmentListSchema),
  prepare: (workId: string, version?: number) => apiRequestParsed(`${root}/works/${workId}/prepare${version ? `?version=${version}` : ''}`, AssignmentPrepareSchema),
  assign: (owner: WriteOwner, workId: string, body: AssignmentCreate) => apiRequestParsed(`${root}/works/${workId}`, AssignmentCreatedSchema, { owner, method: 'POST', body }),
  report: (id: string) => apiRequestParsed(`${root}/${id}`, AssignmentReportSchema),
  revocation: (id: string) => apiRequestParsed(`${root}/classes/${id}/revocation`, AssignmentRevocationPreviewSchema),
  revoke: (owner: WriteOwner, { id, input }: { id: string; input: AssignmentRevoke }) => apiRequestParsed(`${root}/classes/${id}`, AssignmentRevocationResultSchema, { owner, method: 'DELETE', body: input }),
};
