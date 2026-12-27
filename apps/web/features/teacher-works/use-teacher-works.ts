"use client";
import { useWriteAction } from '@/lib/api/write-owner';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { teacherWorkQueryKeys } from '@/lib/query/keys';
import { teacherWorksApi } from './teacher-works.api';

export const useTeacherWorks = () => useQuery({ queryKey: teacherWorkQueryKeys.list(), queryFn: teacherWorksApi.list, refetchOnWindowFocus: true });
export const useTeacherWork = (id: string) => useQuery({
  queryKey: teacherWorkQueryKeys.detail(id),
  queryFn: ({ signal }) => teacherWorksApi.detail(id, signal),
  refetchOnMount: 'always',
  gcTime: 0,
});
export function useCreateTeacherWork(onConfirmed?: (lastListUpdate: number) => void) {
  const createRequest = useWriteAction(teacherWorksApi.create);
  const cache = useQueryClient();
  return useMutation({ mutationFn: createRequest, onSuccess: (work) => {
    cache.setQueryData(teacherWorkQueryKeys.detail(work.id), work);
    const queryKey = teacherWorkQueryKeys.list();
    // An initial GET may still carry a list from before the write, even without cached data.
    void cache.cancelQueries({ queryKey });
    onConfirmed?.(cache.getQueryState(queryKey)?.dataUpdatedAt ?? 0);
    void cache.invalidateQueries({ queryKey });
  } });
}
export function useCopyTeacherWork() {
  const copyRequest = useWriteAction(teacherWorksApi.copy);
  const cache = useQueryClient();
  return useMutation({ mutationFn: copyRequest, retry: false,
    onSuccess: (work) => { cache.setQueryData(teacherWorkQueryKeys.detail(work.id), work); void cache.invalidateQueries({ queryKey: teacherWorkQueryKeys.list() }); },
    onError: () => { void cache.invalidateQueries({ queryKey: teacherWorkQueryKeys.list() }); },
  });
}
export function useArchiveTeacherWork(onHidden: () => void) {
  const archiveRequest = useWriteAction(teacherWorksApi.archive);
  const cache = useQueryClient();
  const refresh = () => { void cache.invalidateQueries({ queryKey: teacherWorkQueryKeys.all() }); };
  return useMutation({ mutationFn: archiveRequest, retry: false, onSuccess: () => { onHidden(); refresh(); }, onError: refresh });
}
export function useRemoveTeacherWork(onRemoved: () => void) {
  const removeRequest = useWriteAction(teacherWorksApi.remove);
  const cache = useQueryClient();
  return useMutation({ mutationFn: removeRequest, retry: false,
    onSuccess: ({ id }) => { onRemoved(); cache.removeQueries({ queryKey: teacherWorkQueryKeys.detail(id) }); cache.removeQueries({ queryKey: teacherWorkQueryKeys.previews(id) }); void cache.invalidateQueries({ queryKey: teacherWorkQueryKeys.all() }); },
    onError: () => { void cache.invalidateQueries({ queryKey: teacherWorkQueryKeys.all() }); },
  });
}
