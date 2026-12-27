import type { QueryClient } from '@tanstack/react-query';
import type { AssessmentStatistics, AssignmentReport } from '@continuum/shared';
import { ApiError } from '@/lib/api/client';
import { assignmentQueryKeys, solutionQueryKeys, statisticsQueryKeys } from '@/lib/query/keys';

// A subsequent network failure must not resurrect the last accepted report or photos.
export async function readAvailableAssignment<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof ApiError && [401, 403, 404, 410].includes(error.status)) return null;
    throw error;
  }
}

function cachedRosters(cache: QueryClient, versionId: string) {
  const report = cache.getQueryData<AssignmentReport | null>(assignmentQueryKeys.report(versionId));
  const statistics = cache.getQueryData<AssessmentStatistics>(statisticsQueryKeys.report(versionId));
  return [report?.recipients, statistics?.students];
}

type Recipient = Pick<AssignmentReport['recipients'][number], 'id' | 'assignmentId'>;
export function resetAssignmentViews(cache: QueryClient, versionId: string, removed?: (recipient: Recipient) => boolean) {
  if (removed) {
    const ids = new Set<string>();
    for (const roster of cachedRosters(cache, versionId)) {
      for (const item of roster ?? []) if (removed(item)) ids.add(item.id);
    }
    for (const id of ids) cache.removeQueries({ queryKey: solutionQueryKeys.answers(id), exact: true });
  }
  // Invalidating alone still exposes the old roster and CSV during the next fetch.
  void cache.resetQueries({ queryKey: statisticsQueryKeys.report(versionId) });
  void cache.resetQueries({ queryKey: assignmentQueryKeys.list() });
}

export function recheckAssignment(cache: QueryClient, versionId?: string, assignmentId?: string) {
  if (versionId) resetAssignmentViews(cache, versionId, assignmentId ? item => item.assignmentId === assignmentId : undefined);
  else {
    // A draft or an uncached list may leave the affected version unknown.
    void cache.resetQueries({ queryKey: statisticsQueryKeys.all() });
    void cache.resetQueries({ queryKey: assignmentQueryKeys.list() });
  }
  // Keep the open dialog and its original confirmation. Do not refetch a consumed preview.
  const queryKey = versionId ? assignmentQueryKeys.report(versionId) : assignmentQueryKeys.reports();
  cache.removeQueries({ queryKey, type: 'inactive' });
  void cache.cancelQueries({ queryKey });
  void cache.invalidateQueries({ queryKey });
}

export function reconcileRecipients(cache: QueryClient, versionId: string, report: AssignmentReport | null) {
  if (!report && cache.getQueryData(assignmentQueryKeys.report(versionId)) === null) return;
  const current = new Set(report?.recipients.map((item) => item.id));
  const removed = (item: Recipient) => !current.has(item.id);
  const changed = cachedRosters(cache, versionId).some((roster) => roster && (roster.length !== current.size || roster.some(removed)));
  if (!report || changed) resetAssignmentViews(cache, versionId, removed);
}
