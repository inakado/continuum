"use client";
import { useWriteAction } from '@/lib/api/write-owner';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AssessmentAnswer, AttemptSave, StudentAttemptState, StudentWorkDetail } from '@continuum/shared';
import { studentWorkQueryKeys } from '@/lib/query/keys';
import { studentWorksApi } from './student-works.api';
import { ApiError } from '@/lib/api/client';
import { isWriteUnconfirmed } from '@/lib/api/write-outcome';
import { useCurrentStudentWork } from './use-current-student-work';

const answerSignature = (answer?: AssessmentAnswer | null) => JSON.stringify(answer ?? null);
type Answers = StudentWorkDetail['answers'];
const firstUnsaved = (items: StudentWorkDetail['items'], answers: Answers, saved: Answers) =>
  items.find(({ id }) => answerSignature(answers[id]) !== answerSignature(saved[id]));
const completedConflict = () => new ApiError(409, 'Работа уже завершена. Загрузите её, чтобы увидеть результат.');

export function useStudentAttempt(initial: StudentWorkDetail) {
  const saveRequest = useWriteAction(studentWorksApi.save);
  const finishRequest = useWriteAction(studentWorksApi.finish);
  const cache = useQueryClient();
  const isCurrent = useCurrentStudentWork();
  const [model, setModel] = useState({ answers: initial.answers, saved: initial.answers, state: initial as StudentAttemptState, saving: false, unconfirmed: false, error: null as Error | null });
  const live = useRef(model);
  const [finishCheck, setFinishCheck] = useState<'resume' | 'manual' | null>(null);
  const [finishError, setFinishError] = useState<Error | null>(null);
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  const pending = useRef<{ taskId: string; body: AttemptSave } | null>(null);
  const flight = useRef<Promise<boolean> | null>(null);
  const write = useMutation({ mutationFn: ({ taskId, body }: { taskId: string; body: AttemptSave }) => saveRequest(initial.id, taskId, body), retry: false, networkMode: 'always' });
  const finalize = useMutation({ mutationFn: (revision: number) => finishRequest(initial.id, revision), retry: false, networkMode: 'always' });
  const save = write.mutateAsync;
  const publish = useCallback((patch: Partial<typeof model>) => { live.current = { ...live.current, ...patch }; setModel(live.current); }, []);
  useEffect(() => {
    if (initial.status !== 'completed' || live.current.state.status !== 'completed') return;
    if (JSON.stringify([initial.result, initial.taskResults, initial.answerKeys]) === JSON.stringify([live.current.state.result, live.current.state.taskResults, live.current.state.answerKeys])) return;
    publish({ state: { ...live.current.state, result: initial.result, taskResults: initial.taskResults, answerKeys: initial.answerKeys } });
  }, [initial.status, initial.result, initial.taskResults, initial.answerKeys, publish]);
  const flush = useCallback((): Promise<boolean> => {
    if (!isCurrent()) return Promise.resolve(false);
    if (flight.current) return flight.current;
    if (live.current.state.status !== 'in_progress') return Promise.resolve(true);
    if (!pending.current && !firstUnsaved(initial.items, live.current.answers, live.current.saved)) return Promise.resolve(true);
    publish({ error: null, saving: true });
    const run = async () => {
      try {
        while (isCurrent()) {
          const current = live.current;
          const changed = firstUnsaved(initial.items, current.answers, current.saved);
          if (!pending.current && !changed) return true;
          const request = pending.current ?? { taskId: changed!.id, body: { requestId: crypto.randomUUID(), expectedRevision: current.state.revision, answer: current.answers[changed!.id] ?? null } };
          pending.current = request;
          const result = await save(request);
          if (!isCurrent()) return false;
          const saved = { ...live.current.saved };
          if (request.body.answer) saved[request.taskId] = request.body.answer; else delete saved[request.taskId];
          void cache.invalidateQueries({ queryKey: studentWorkQueryKeys.list() });
          if (result.status === 'completed' && firstUnsaved(initial.items, live.current.answers, saved)) throw completedConflict();
          pending.current = null;
          publish({ saved, state: result });
          cache.setQueryData<StudentWorkDetail>(studentWorkQueryKeys.detail(initial.id), (previous) => previous ? { ...previous, ...result, answers: saved } : previous);
        }
        return false;
      } catch (reason) {
        if (!isCurrent()) return false;
        publish({ error: reason instanceof Error ? reason : new Error('Не удалось сохранить ответ.') });
        return false;
      } finally { flight.current = null; publish({ saving: false, unconfirmed: pending.current !== null }); }
    };
    flight.current = Promise.resolve().then(run);
    return flight.current;
  }, [cache, initial.id, initial.items, isCurrent, publish, save]);
  const changed = model.unconfirmed || Boolean(firstUnsaved(initial.items, model.answers, model.saved));
  const dirty = model.state.status === 'in_progress' && (changed || model.saving || model.error !== null);
  useEffect(() => {
    if (model.state.status !== 'in_progress' || model.error || model.saving || !changed) return;
    const timer = setTimeout(() => void flush(), 400);
    return () => clearTimeout(timer);
  }, [changed, flush, model]);
  useEffect(() => {
    const reconnect = () => { setOnline(true); const error = live.current.error; if (error && !(error instanceof ApiError)) void flush(); };
    const offline = () => setOnline(false);
    window.addEventListener('online', reconnect); window.addEventListener('offline', offline);
    return () => { window.removeEventListener('online', reconnect); window.removeEventListener('offline', offline); };
  }, [flush]);
  async function finish() {
    if (!isCurrent() || finishCheck === 'resume' || dirty || flight.current || model.state.status !== 'in_progress' || finalize.isPending) return;
    setFinishError(null);
    try {
      const expectedRevision = live.current.state.revision;
      const result = await finalize.mutateAsync(expectedRevision);
      if (!isCurrent()) { setFinishCheck('resume'); return; }
      void cache.invalidateQueries({ queryKey: studentWorkQueryKeys.list() });
      // Finish increments once. A replay can return a later result without its answers.
      if (result.revision !== expectedRevision + 1) throw completedConflict();
      setFinishCheck(null);
      publish({ state: result });
      cache.setQueryData<StudentWorkDetail>(studentWorkQueryKeys.detail(initial.id), (previous) => previous ? { ...previous, ...result } : previous);
    } catch (reason) {
      if (!isCurrent()) { setFinishCheck('resume'); return; }
      if (isWriteUnconfirmed(reason)) setFinishCheck('manual');
      setFinishError(reason instanceof Error ? reason : new Error('Не удалось завершить работу.'));
    }
  }
  return { ...model, dirty, online, finishError, finishCheck, finishing: finalize.isPending, finish, flush,
    discard: useCallback(() => { pending.current = null; publish({ answers: live.current.saved, unconfirmed: false, error: null }); }, [publish]),
    change: (id: string, answer: AssessmentAnswer | null) => {
      if (finishCheck || finalize.isPending || live.current.state.status !== 'in_progress') return;
      const answers = { ...live.current.answers };
      if (answer) answers[id] = answer; else delete answers[id];
      publish({ answers });
    },
    retry: () => { setFinishError(null); void flush(); },
  };
}
