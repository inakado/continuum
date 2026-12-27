"use client";
import { WriteOwnerContext, useWriteAction } from '@/lib/api/write-owner';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { SessionHidden } from '@/components/ui/SessionPortal';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SolutionAnswer } from '@continuum/shared';
import { solutionQueryKeys } from '@/lib/query/keys';
import { solutionsApi } from '@/lib/assessment/solutions.api';
import { ApiError } from '@/lib/api/client';
import { apiErrorMessage } from '@/lib/api/error-message';
import { readStudentWork, useCurrentStudentWork } from './use-current-student-work';

type Job = { taskId: string; id: string; file: File; replaceId?: string } | { taskId: string; id: string; remove: true };
export type PhotoUploadItem = { id: string; taskId: string; name: string; status: 'waiting' | 'uploading' | 'uploaded' | 'error'; error?: string };
export function useSolutionPhotos(recipientId: string, enabled: boolean, presentationRevision?: string) {
  const hidden = useContext(SessionHidden);
  const owner = useContext(WriteOwnerContext);
  const removeRequest = useWriteAction(solutionsApi.remove);
  const uploadRequest = useWriteAction(solutionsApi.upload);
  const cache = useQueryClient();
  const isCurrent = useCurrentStudentWork();
  const key = solutionQueryKeys.studentAnswers(recipientId, presentationRevision);
  const activeRevision = useRef(presentationRevision);
  useLayoutEffect(() => { activeRevision.current = presentationRevision; }, [presentationRevision]);
  const pending = useRef<Job[]>([]);
  const flight = useRef<Promise<boolean> | null>(null);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [uploads, setUploads] = useState<PhotoUploadItem[]>([]);
  const updateUpload = (id: string, patch: Partial<PhotoUploadItem>) => setUploads((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item));
  const canRefresh = () => pending.current.length === 0 && !flight.current;
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => readStudentWork(signal, () => solutionsApi.list(recipientId, owner)), enabled: enabled && !hidden, refetchOnMount: 'always', refetchOnWindowFocus: canRefresh, refetchOnReconnect: canRefresh,
    refetchInterval: ({ state }) => canRefresh() && state.data?.some(answer => answer.photos.length > 0 && !answer.publishedReview) ? 15000 : false,
    refetchIntervalInBackground: false,
  });
  const mutation = useMutation({ retry: false, networkMode: 'always', mutationFn: async () => {
    if (!isCurrent()) return false;
    await cache.cancelQueries({ queryKey: key });
    while (pending.current.length) {
      if (!isCurrent()) return false;
      const job = pending.current[0];
      if ('file' in job) updateUpload(job.id, { status: 'uploading', error: undefined });
      try {
        const current = cache.getQueryData<SolutionAnswer[]>(key)?.find((item) => item.taskId === job.taskId);
        if (!current) throw new Error('Не удалось загрузить фотографии. Обновите список и повторите.');
        // После потери ответа на PUT свежий список уже может подтверждать этот лист.
        if ('remove' in job || !current.photos.some(photo => photo.id === job.id)) {
          const result = 'remove' in job ? await removeRequest(recipientId, job.taskId, job.id, current.revision)
            : await uploadRequest(recipientId, job.taskId, job.id, job.file, { revision: current.revision, replaceId: job.replaceId });
          if (!isCurrent()) return false;
          cache.setQueryData(key, result);
        }
        pending.current.shift();
        if ('file' in job) updateUpload(job.id, { status: 'uploaded' });
      } catch (error) {
        if (!isCurrent()) return false;
        if ('file' in job) updateUpload(job.id, { status: 'error', error: apiErrorMessage(error, 'Не удалось загрузить. Файл остался в очереди.') });
        throw error;
      }
    }
    return true;
  } });
  // The dialog can outlive the render that opened it. Use the latest list both
  // before a DELETE and before offering the same action again after a failed read.
  function removalState(taskId: string, id: string) {
    if (!isCurrent() || activeRevision.current !== presentationRevision) return 'unavailable';
    const list = cache.getQueryState<SolutionAnswer[]>(key);
    if (!list) return 'unavailable';
    if (list.fetchStatus !== 'idle') return 'refreshing';
    if (list.status !== 'success' || list.isInvalidated) return 'unavailable';
    const answer = list.data?.find(item => item.taskId === taskId);
    return answer && !answer.locked && answer.photos.some(photo => photo.id === id) ? 'ready' : 'unavailable';
  }
  function flush(): Promise<boolean> {
    if (!isCurrent()) return Promise.resolve(false);
    if (flight.current) return flight.current;
    if (!pending.current.length) return Promise.resolve(true);
    flight.current = mutation.mutateAsync().catch(() => false).then(async (saved) => {
      const failed = pending.current[0];
      if (!saved && failed && 'remove' in failed) {
        // Только повторное подтверждение разрешает новый DELETE. При потере ответа сверяем список с сервером.
        pending.current.shift();
        if (isCurrent()) {
          mutation.reset();
          const read = await query.refetch();
          const answer = read.data?.find(item => item.taskId === failed.taskId);
          if (read.isSuccess && answer && !answer.photos.some(photo => photo.id === failed.id)) return true;
        }
        if (!isCurrent()) setNeedsRefresh(true);
      } else if (isCurrent() && activeRevision.current !== presentationRevision) {
        // A new presentation could have read an empty gallery while this PUT was pending.
        // Cancel that read and request its own metadata, never copy the old title or review.
        void cache.resetQueries({
          queryKey: solutionQueryKeys.studentAnswers(recipientId, activeRevision.current), exact: true,
        });
      }
      return saved;
    }).finally(() => { flight.current = null; });
    return flight.current;
  }
  async function retry() {
    if (!isCurrent()) return false;
    if (mutation.error instanceof ApiError && mutation.error.status === 401) {
      const first = pending.current[0];
      if (first && 'file' in first) updateUpload(first.id, { error: undefined });
      mutation.reset();
    }
    setNeedsRefresh(false);
    const result = await query.refetch();
    return result.isSuccess ? flush() : false;
  }
  const ready = query.isSuccess && !query.isFetching && !needsRefresh;
  const canEdit = ready && !mutation.isPending && !pending.current.length;
  return { answers: query.data ?? [], loading: enabled && query.isPending, ready, canEdit, needsRefresh, readError: query.error, error: mutation.error, busy: mutation.isPending,
    uploads, pendingTaskId: pending.current[0]?.taskId, refreshing: query.isFetching, pending: pending.current.length > 0, dirty: mutation.isPending || pending.current.length > 0, reload: query.refetch, flush,
    retry,
    add: (taskId: string, files: File[], replaceId?: string) => {
      if (pending.current.length) return;
      pending.current = files.map((file) => ({ taskId, id: crypto.randomUUID(), file, replaceId }));
      setUploads(pending.current.map((job, index) => ({ id: job.id, taskId, name: files[index].name, status: 'waiting' })));
      void flush();
    },
    remove: async (taskId: string, id: string) => {
      const state = removalState(taskId, id);
      if (state === 'refreshing') throw new ApiError(0, 'Список фотографий обновляется. Повторите удаление позже.');
      if (pending.current.length || state !== 'ready') return;
      pending.current = [{ taskId, id, remove: true }];
      if (!await flush() && removalState(taskId, id) === 'ready') throw new Error('Не удалось удалить фото. Проверьте соединение и повторите попытку.');
    },
    discard: () => { if (!flight.current) { pending.current = []; setUploads((items) => items.filter((item) => item.status === 'uploaded')); mutation.reset(); } },
  };
}
export type StudentSolutionPhotos = ReturnType<typeof useSolutionPhotos>;
