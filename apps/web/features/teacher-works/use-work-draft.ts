"use client";
import { usePendingWork, useWriteAction } from '@/lib/api/write-owner';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AssessmentWorkDetail, AssessmentWorkUpdate } from '@continuum/shared';
import { teacherWorkQueryKeys } from '@/lib/query/keys';
import { teacherWorksApi } from './teacher-works.api';
import { ApiError } from '@/lib/api/client';
import { useCurrentWorkOwner } from '@/features/auth/useCurrentWorkOwner';

type WorkDraft = Pick<AssessmentWorkDetail, 'title' | 'instructions' | 'gradeBand' | 'items'>;
const isRejectedDraft = (error: unknown) => error instanceof ApiError && error.status === 400;
const editable = (draft: WorkDraft) => ({ title: draft.title, instructions: draft.instructions, gradeBand: draft.gradeBand, items: draft.items.map((item) => ({ taskId: item.id, version: item.version })) });

export function useWorkDraft(initial: AssessmentWorkDetail) {
  const updateRequest = useWriteAction(teacherWorksApi.update);
  const cache = useQueryClient();
  const isCurrent = useCurrentWorkOwner('teacher');
  const [model, setModel] = useState(() => ({ draft: { title: initial.title, instructions: initial.instructions, gradeBand: initial.gradeBand, items: initial.items } as WorkDraft, saved: JSON.stringify(editable(initial)), revision: initial.revision, saving: false, unconfirmed: false, error: null as Error | null }));
  const live = useRef(model);
  const pending = useRef<{ body: AssessmentWorkUpdate; signature: string } | null>(null);
  const flight = useRef<Promise<boolean> | null>(null);
  const stopped = useRef(false);
  const requireOwner = useCallback(() => {
    if (stopped.current || !isCurrent()) throw new ApiError(401, 'Сессия завершилась. Войдите, чтобы сохранить изменения.');
  }, [isCurrent]);
  const mutation = useMutation({
    mutationFn: (body: AssessmentWorkUpdate) => {
      requireOwner();
      return updateRequest(initial.id, body);
    },
    retry: false, networkMode: 'always',
  });
  const save = mutation.mutateAsync;
  const publish = useCallback((patch: Partial<typeof model>) => { live.current = { ...live.current, ...patch }; setModel(live.current); }, []);
  const flush = useCallback((): Promise<boolean> => {
    if (flight.current) return flight.current;
    if (stopped.current) return Promise.resolve(true);
    if (live.current.error instanceof ApiError && live.current.error.status === 409) return Promise.resolve(false);
    if (!pending.current && !live.current.error && JSON.stringify(editable(live.current.draft)) === live.current.saved) return Promise.resolve(true);
    if (!isCurrent()) return Promise.resolve(false);
    const run = async () => {
      publish({ saving: true, error: null });
      try {
        while (!stopped.current && isCurrent()) {
          const current = live.current;
          const signature = JSON.stringify(editable(current.draft));
          if (!pending.current && signature === current.saved) return true;
          if (!pending.current && !current.draft.title.trim()) throw new ApiError(400, 'Введите название работы перед сохранением.');
          const request = pending.current ?? { body: { ...editable(current.draft), expectedRevision: current.revision, requestId: crypto.randomUUID() }, signature };
          pending.current = request;
          const work = await save(request.body);
          // The tab may be verifying its owner. Keep the idempotent request for the same owner.
          if (stopped.current || !isCurrent()) return false;
          pending.current = null;
          publish({ revision: work.revision, saved: request.signature });
          cache.setQueryData(teacherWorkQueryKeys.detail(initial.id), work);
          void cache.invalidateQueries({ queryKey: teacherWorkQueryKeys.list() });
        }
        return false;
      } catch (reason) {
        if (isRejectedDraft(reason)) {
          pending.current = null;
          if (!stopped.current && JSON.stringify(editable(live.current.draft)) === live.current.saved) return isCurrent();
        }
        if (!stopped.current) publish({ error: reason instanceof Error ? reason : new Error('Не удалось сохранить работу.') });
        return false;
      } finally { flight.current = null; if (!stopped.current) publish({ saving: false, unconfirmed: pending.current !== null }); }
    };
    flight.current = Promise.resolve().then(run);
    return flight.current;
  }, [cache, initial.id, isCurrent, publish, requireOwner, save]);
  const dirty = JSON.stringify(editable(model.draft)) !== model.saved || model.saving || model.unconfirmed || model.error !== null;
  usePendingWork(dirty && !(model.error instanceof ApiError && model.error.status === 401));
  useEffect(() => {
    if (!dirty || model.error || model.saving || !model.draft.title.trim()) return;
    const timer = setTimeout(() => void flush(), 400);
    return () => clearTimeout(timer);
  }, [dirty, flush, model]);
  useEffect(() => { stopped.current = false; return () => { stopped.current = true; }; }, []);
  return {
    ...model, dirty, flush,
    change: (patch: Partial<WorkDraft>) => {
      const { draft, error } = live.current;
      publish({ draft: { ...draft, ...patch }, error: isRejectedDraft(error) ? null : error });
    },
    retry: () => { void flush(); },
    discard: useCallback(() => { stopped.current = true; pending.current = null; }, []),
  };
}
