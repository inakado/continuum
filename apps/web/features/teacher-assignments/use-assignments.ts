"use client";
import { useWriteAction } from '@/lib/api/write-owner';
import { useWriteVisit } from '@/features/auth/useWriteVisit';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { assignmentQueryKeys, teacherWorkQueryKeys } from '@/lib/query/keys';
import { isWriteUnconfirmed } from '@/lib/api/write-outcome';
import type { AssignmentCreate, AssignmentReport, AssignmentRevocationPreview, AssignmentSummary } from '@continuum/shared';
import { teacherAssignmentsApi } from './teacher-assignments.api';
import { readAvailableAssignment, recheckAssignment, reconcileRecipients, resetAssignmentViews } from './assignment-cache';

export const useAssignments = () => useQuery({ queryKey: assignmentQueryKeys.list(), queryFn: teacherAssignmentsApi.list, refetchOnWindowFocus: true, refetchInterval: 10000, refetchIntervalInBackground: false });
export function useAssignmentReport(id: string) {
  const cache = useQueryClient();
  return useQuery({
    queryKey: assignmentQueryKeys.report(id),
    queryFn: async ({ signal }) => {
      const report = await readAvailableAssignment(() => teacherAssignmentsApi.report(id));
      if (!signal.aborted) reconcileRecipients(cache, id, report);
      return report;
    },
    refetchOnWindowFocus: true, refetchInterval: 10000, refetchIntervalInBackground: false,
  });
}
export const useAssignmentPrepare = (id: string, version?: number) => useQuery({ queryKey: assignmentQueryKeys.prepare(id, version), queryFn: () => teacherAssignmentsApi.prepare(id, version), staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false });
export const useRevocationPreview = (id: string) => useQuery({ queryKey: assignmentQueryKeys.revocation(id), queryFn: () => teacherAssignmentsApi.revocation(id), gcTime: 0, retry: false, refetchOnWindowFocus: false });
export function useRevokeAssignment(onRemoved: () => void) {
  const revokeRequest = useWriteAction(teacherAssignmentsApi.revoke);
  const cache = useQueryClient();
  const visit = useWriteVisit('revocation');
  return useMutation({ mutationFn: revokeRequest, retry: false, onMutate: visit,
    onError: (error, { id }) => {
      if (!isWriteUnconfirmed(error)) return;
      const preview = cache.getQueryData<AssignmentRevocationPreview>(assignmentQueryKeys.revocation(id));
      recheckAssignment(cache, preview?.versionId, id);
    },
    onSuccess: (result, _, signal) => {
      const key = assignmentQueryKeys.report(result.versionId);
      void cache.cancelQueries({ queryKey: key });
      resetAssignmentViews(cache, result.versionId, (recipient) => recipient.assignmentId === result.id);
      cache.setQueryData<AssignmentReport | null>(key, (previous) => previous ? withoutClass(previous, result.id) : previous);
      cache.removeQueries({ queryKey: assignmentQueryKeys.revocation(result.id) });
      if (signal && !signal.aborted) onRemoved();
      void cache.invalidateQueries({ queryKey: assignmentQueryKeys.all() });
      void cache.invalidateQueries({ queryKey: teacherWorkQueryKeys.all() });
    } });
}
export function useAssignWork(id: string) {
  const assignRequest = useWriteAction(teacherAssignmentsApi.assign);
  const cache = useQueryClient();
  return useMutation({ mutationFn: (input: AssignmentCreate) => assignRequest(id, input), retry: false,
    onError: (error, { selection }) => {
      if (!isWriteUnconfirmed(error)) return;
      const list = cache.getQueryData<AssignmentSummary[]>(assignmentQueryKeys.list());
      const version = selection.kind === 'version'
        ? list?.find(item => item.workId === id && item.versionNumber === selection.number)
        : undefined;
      recheckAssignment(cache, version?.versionId);
    },
    onSuccess: ({ versionId }) => {
      resetAssignmentViews(cache, versionId);
      void cache.resetQueries({ queryKey: assignmentQueryKeys.report(versionId) });
      void cache.invalidateQueries({ queryKey: assignmentQueryKeys.all() });
      void cache.invalidateQueries({ queryKey: teacherWorkQueryKeys.list() });
    } });
}

function withoutClass(previous: AssignmentReport, assignmentId: string): AssignmentReport | null {
  const classes = previous.classes.filter((item) => item.id !== assignmentId);
  if (!classes.length) return null;
  const recipients = previous.recipients.filter((item) => item.assignmentId !== assignmentId);
  return { ...previous, classes, recipients, studentCount: recipients.length, completedCount: recipients.filter((item) => item.status === 'completed').length,
    allPhotosCount: previous.extendedTaskCount ? recipients.filter((item) => item.progress.photoTaskCount === previous.extendedTaskCount).length : 0,
    allReviewsPublishedCount: previous.extendedTaskCount ? recipients.filter((item) => item.progress.publishedReviewTaskCount === previous.extendedTaskCount).length : 0 };
}
