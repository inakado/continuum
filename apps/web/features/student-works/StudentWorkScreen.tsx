"use client";
import { WriteOwnerContext, usePendingWork, useWriteAction } from '@/lib/api/write-owner';
import AutosaveLabel from '@/components/assessment/AutosaveLabel';
import AssessmentHeading from '@/components/assessment/AssessmentHeading';
import { useContext, useEffect, useRef, useState } from 'react';
import { SessionHidden } from '@/components/ui/SessionPortal';
import { ArrowLeft } from 'lucide-react';
import { useStudentMobile } from './use-student-mobile';
import { FeedbackAction } from '@/features/student-feedback/FeedbackAction';
import Link from 'next/link';
import { useMutation, useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { StudentWorkDetail } from '@continuum/shared';
import { ApiError } from '@/lib/api/client';
import { apiErrorMessage } from '@/lib/api/error-message';
import { studentWorkQueryKeys } from '@/lib/query/keys';
import StudentWorksShell from './StudentWorksShell';
import StudentWorkQuestions from './StudentWorkQuestions';
import { studentWorksApi } from './student-works.api';
import { useStudentAttempt } from './use-student-attempt';
import { useStudentLeave } from './use-student-leave';
import StudentLeaveDialog from './StudentLeaveDialog';
import { useAuthSession } from '@/features/auth/useAuthSession';
import { useAnswerDraft } from './use-answer-draft';
import StudentDraftNotice from './StudentDraftNotice';
import StudentReauthenticate from './StudentReauthenticate';
import StudentFinishReview from './StudentFinishReview';
import StudentSolutionUpload from './StudentSolutionUpload';
import { useSolutionPhotos } from './use-solution-photos';
import type { StudentSolutionPhotos } from './use-solution-photos';
import StudentPhotoFeedback from './StudentPhotoFeedback';
import StudentWorkUnavailable from './StudentWorkUnavailable';
import { isWorkUnavailable, useWorkAvailability } from './use-work-availability';
import styles from './student-works.module.css';
import { useConfirmation } from '@/components/ui/useConfirmation';
import { readStudentWork, useCurrentStudentWork } from './use-current-student-work';

function SaveStatus({ attempt }: { attempt: ReturnType<typeof useStudentAttempt> }) {
  return <span role="status" className={styles.autosaveStatus}>
    {!attempt.online ? 'Нет сети' : attempt.error ? 'Не сохранено' : <AutosaveLabel saving={attempt.saving} dirty={attempt.dirty} />}
  </span>;
}

function PlayerStatus({ attempt, photos, onPhotos }: { attempt: ReturnType<typeof useStudentAttempt>; photos: StudentSolutionPhotos; onPhotos: (id: string) => void }) {
  if (photos.error && photos.pendingTaskId) return <button className={styles.textButton} onClick={() => onPhotos(photos.pendingTaskId!)}>Решение не сохранено · К задаче</button>;
  if (photos.busy || photos.error || photos.readError) return <span role="status" className={styles.muted}>{photos.busy ? 'Загружаем фото…' : 'Не удалось обновить фото'}</span>;
  return attempt.state.status !== 'completed' ? <SaveStatus attempt={attempt} /> : null;
}

function FinishBar({ attempt, count, mixed, disabled, open }: { attempt: ReturnType<typeof useStudentAttempt>; count: number; mixed: boolean; disabled: boolean; open: (trigger: HTMLButtonElement) => void }) {
  if (!count || attempt.state.status === 'completed') return null;
  return <div className={styles.finishBar}><span>Сохранено ответов: {attempt.state.answeredCount} из {count}</span><button className={styles.secondary} disabled={disabled} onClick={event => open(event.currentTarget)}>{attempt.finishing ? 'Завершаем…' : mixed ? 'Завершить тестовую часть' : 'Завершить работу'}</button></div>;
}

function SaveError({ attempt, onReload }: { attempt: ReturnType<typeof useStudentAttempt>; onReload: () => Promise<void> }) {
  const confirmation = useConfirmation();
  const error = attempt.error ?? attempt.finishError;
  const retry = attempt.error ? attempt.retry : undefined;
  if (!error || attempt.finishCheck) return null;
  const conflict = error instanceof ApiError && error.status === 409;
  return <div className={styles.error} role="alert"><p>{apiErrorMessage(error, 'Не удалось подтвердить сохранение. Проверьте соединение и повторите попытку.')}</p>
    {conflict ? <button className={styles.secondary} onClick={() => confirmation.ask({ title: 'Загрузить сохранённые ответы?', description: 'Несохранённые ответы в этой вкладке будут потеряны.', confirmText: 'Загрузить ответы', destructive: true }, onReload)}>Загрузить сохранённую работу</button> : retry ? <button className={styles.secondary} onClick={retry}>Повторить сохранение</button> : null}
    {confirmation.dialog}
  </div>;
}

function WorkResult({ result, mixed = false }: { result: StudentWorkDetail['result']; mixed?: boolean }) {
  return <div className={styles.result}><h2>{mixed ? 'Тестовая часть завершена' : 'Работа завершена'}</h2>{!result?.partialCount && <p>Верно: {result?.correctCount} · Неверно: {result?.incorrectCount}</p>}{result?.points !== undefined && result.maxPoints !== undefined && <p data-score={result.points === result.maxPoints ? 'correct' : result.points > 0 ? 'partial' : 'incorrect'}>Баллы: {result.points} из {result.maxPoints}</p>}</div>;
}

type PlayerProps = { initial: StudentWorkDetail; onReload: () => Promise<void>; reloadError: Error | null; onUnavailable: () => void; entry?: 'solutions' | 'result' };

function StudentWorkPlayer({ generation, ...props }: PlayerProps & { generation: number }) {
  const { initial } = props;
  const hasExtended = initial.items.some((item) => item.type === 'extended');
  const photos = useSolutionPhotos(initial.id, hasExtended, initial.presentationRevision);
  // Reloading test answers replaces the attempt, while the work owns its independent photo queue.
  return <StudentAttemptPlayer key={generation} {...props} photos={photos} hasExtended={hasExtended} />;
}

const requiresLogin = (error: Error | null) => error instanceof ApiError && error.status === 401;

function usePlayerAccess(attempt: ReturnType<typeof useStudentAttempt>, photos: StudentSolutionPhotos, onUnavailable: () => void, onReload: PlayerProps['onReload']) {
  const session = useAuthSession();
  const [principal] = useState(() => session.data?.user ?? { id: '', login: '' });
  const { mutate: checkFinish, error: checkError, isPending: checking } = useMutation({ mutationFn: onReload, retry: false });
  const errors = [attempt.error, attempt.finishError, photos.error, photos.readError, checkError];
  const unavailable = errors.some(isWorkUnavailable);
  useEffect(() => { if (unavailable) onUnavailable(); }, [unavailable, onUnavailable]);

  // A verified session can also return after the student signs in from a different tab.
  const [resume, setResume] = useState(false);
  const hidden = useContext(SessionHidden);
  const missing = useRef(false);
  useEffect(() => {
    if (!hidden && missing.current && session.data?.user.id === principal.id) setResume(true);
    missing.current = hidden || session.data === null;
  }, [hidden, principal.id, session.data]);
  useEffect(() => {
    // Do not join a still pending request that was sent with the old session.
    if (hidden || !resume || session.data?.user.id !== principal.id || attempt.saving || attempt.finishing || photos.busy) return;
    setResume(false);
    const error = attempt.error ?? attempt.finishError;
    // A finish has no editable local changes. Only a fresh detail can tell if the server accepted it.
    if (attempt.finishCheck) checkFinish();
    else if (!error || requiresLogin(error)) attempt.retry();
    if (photos.needsRefresh || (!photos.error && photos.pending) || requiresLogin(photos.error) || requiresLogin(photos.readError)) void photos.retry();
  }, [attempt, checkFinish, hidden, photos, principal.id, resume, session.data]);
  const expired = session.data === null || (!resume && errors.some(requiresLogin));
  return { principal, expired, checkFinish, checkError, checking, onReady: () => setResume(true) };
}

function PlayerRecovery({ access, attempt, reloadError }: {
  access: ReturnType<typeof usePlayerAccess>; attempt: ReturnType<typeof useStudentAttempt>; reloadError: Error | null;
}) {
  const { expired, principal, onReady, checkFinish, checkError, checking } = access;
  const canCheck = !checking && (attempt.finishCheck === 'manual' || checkError);
  return <>
    {expired && principal.id && <StudentReauthenticate owner={principal.id} login={principal.login} onReady={onReady} />}
    {attempt.finishCheck && !attempt.finishing && !expired && (canCheck
      ? <div className={styles.error} role="alert"><p>Ответы сохранены. Завершение работы пока не подтверждено.</p>
        {attempt.finishError instanceof ApiError && <p>{apiErrorMessage(attempt.finishError)}</p>}
        <button className={styles.secondary} autoFocus onClick={() => checkFinish()}>Проверить завершение</button></div>
      : <p role="status">Проверяем, завершена ли работа…</p>)}
    {reloadError && <p className={styles.error} role="alert">{apiErrorMessage(reloadError, 'Не удалось загрузить работу. Ваши изменения остались в этой вкладке.')}</p>}
  </>;
}

function StudentAttemptPlayer({ initial, onReload, reloadError, onUnavailable, entry, photos, hasExtended }: PlayerProps & { photos: StudentSolutionPhotos; hasExtended: boolean }) {
  const mobile = useStudentMobile();
  const attempt = useStudentAttempt(initial);
  const automaticCount = initial.items.filter((item) => item.type !== 'extended').length;
  const [review, setReview] = useState(false);
  const finishTrigger = useRef<HTMLButtonElement>(null);
  const [requestedTask, setRequestedTask] = useState<{ id: string; request: number }>();
  const access = usePlayerAccess(attempt, photos, onUnavailable, onReload);
  const { principal, expired } = access;
  const draft = useAnswerDraft(principal.id, initial, attempt.answers, attempt.saved, attempt.state.status === 'completed');
  const dirty = attempt.dirty || photos.dirty;
  usePendingWork(!expired && (dirty || attempt.finishing));
  const leave = useStudentLeave(dirty, async () => (await attempt.flush()) && (await photos.flush()), () => { draft.discard(); attempt.discard(); photos.discard(); });
  const { state } = attempt;
  const blocked = attempt.finishing || attempt.finishCheck === 'resume' || access.checking || leave.leaving || expired || Boolean(draft.candidate);
  const playerStatus = <PlayerStatus attempt={attempt} photos={photos} onPhotos={id => setRequestedTask(previous => ({ id, request: (previous?.request ?? 0) + 1 }))} />;
  return <StudentWorksShell beforeLeave={leave.request} mobileHeader={<header className={styles.mobilePlayerHeader}><Link className={styles.textButton} href="/student/works"><ArrowLeft size={18} aria-hidden="true" />К работам</Link>{playerStatus}<FeedbackAction /><AssessmentHeading as="h1" title={initial.title} /></header>}>
    <StudentLeaveDialog open={leave.failed} decide={leave.decide} />
    {!mobile && <Link className={styles.textButton} href="/student/works">К работам</Link>}
    {!mobile && <div className={styles.heading}><div><h1>{initial.title}</h1><p>Версия {initial.versionNumber} · Заданий: {initial.taskCount}</p></div>
      {playerStatus}
    </div>}
    {state.status === 'completed' && <WorkResult result={state.result} mixed={hasExtended} />}
    {!mobile && initial.instructions && <details className={styles.workInstructions}><summary>Инструкция к работе</summary><p>{initial.instructions}</p></details>}
    {draft.candidate && <StudentDraftNotice draft={draft.candidate} work={initial} compatible={draft.compatible} restore={() => draft.restore(attempt.change)} discard={draft.discard} />}
    <PlayerRecovery access={access} attempt={attempt} reloadError={reloadError} />
    <SaveError attempt={attempt} onReload={onReload} />
    <StudentPhotoFeedback photos={photos} />
    <StudentWorkQuestions work={{ ...initial, status: state.status, taskResults: state.taskResults, answerKeys: state.answerKeys }} answers={attempt.answers} disabled={blocked || photos.busy || Boolean(attempt.finishCheck)} onChange={attempt.change} requestedTask={requestedTask} solutions={photos.answers} entry={entry} solutionsLoading={!photos.ready} automaticCompleted={state.status === 'completed'} renderExtended={(id) => <StudentSolutionUpload key={id} taskId={id} controller={photos} disabled={blocked} />} />
    <FinishBar attempt={attempt} count={automaticCount} mixed={hasExtended} disabled={dirty || blocked} open={trigger => { finishTrigger.current = trigger; setReview(true); }} />
    <StudentFinishReview returnFocus={finishTrigger} open={review} close={() => setReview(false)} work={initial} answers={attempt.answers} disabled={attempt.dirty || blocked} onTask={(id) => setRequestedTask((previous) => ({ id, request: (previous?.request ?? 0) + 1 }))} onFinish={() => void attempt.finish()} />
  </StudentWorksShell>;
}

export default function StudentWorkScreen({ id, entry }: { id: string; entry?: 'solutions' | 'result' }) {
  return <StudentWorkSession key={id} id={id} entry={entry} />;
}

function useWorkEntry(query: UseQueryResult<StudentWorkDetail>) {
  const session = useAuthSession();
  const [owner] = useState(() => session.data?.user);
  const [ready, setReady] = useState<'intro' | 'player'>();
  useEffect(() => {
    if (session.data && query.isSuccess && query.isFetchedAfterMount && !query.isFetching) {
      setReady(query.data.status === 'not_started' ? 'intro' : 'player');
    }
  }, [session.data, query.data, query.isSuccess, query.isFetchedAfterMount, query.isFetching]);
  return { ready, login: session.data === null ? owner : undefined };
}

function StudentWorkSession({ id, entry }: { id: string; entry?: 'solutions' | 'result' }) {
  const owner = useContext(WriteOwnerContext);
  const startRequest = useWriteAction(studentWorksApi.start);
  const isCurrent = useCurrentStudentWork();
  const availability = useWorkAvailability(id);
  const query = useQuery({ queryKey: studentWorkQueryKeys.detail(id), queryFn: ({ signal }) => readStudentWork(signal, () => studentWorksApi.detail(id, owner)), enabled: !availability.unavailable, staleTime: 0, refetchOnMount: 'always', refetchOnWindowFocus: false, refetchOnReconnect: false });
  const presentationCheck = useRef(0);
  useEffect(() => {
    if (!availability.presentationRevision || !query.data?.presentationRevision || availability.presentationRevision === query.data.presentationRevision || query.isFetching || presentationCheck.current === availability.checkedAt) return;
    presentationCheck.current = availability.checkedAt;
    void query.refetch();
  }, [availability.presentationRevision, availability.checkedAt, query.data?.presentationRevision, query.isFetching, query.refetch]);
  const { ready, login } = useWorkEntry(query);
  const [generation, setGeneration] = useState(0);
  const start = useMutation({ mutationFn: () => startRequest(id), onSuccess: () => {
    if (isCurrent() && !availability.unavailable) return query.refetch();
  } });
  useEffect(() => { if (isWorkUnavailable(query.error) || isWorkUnavailable(start.error)) availability.markUnavailable(); }, [query.error, start.error, availability.markUnavailable]);
  if (availability.unavailable || isWorkUnavailable(query.error) || isWorkUnavailable(start.error)) return <StudentWorkUnavailable id={id} />;
  if (ready === 'player' && query.data) return <StudentWorkPlayer generation={generation} initial={query.data} entry={entry} reloadError={query.error} onUnavailable={availability.markUnavailable} onReload={async () => { if (!isCurrent()) return; const result = await query.refetch(); if (!isCurrent()) return; if (result.error) throw result.error; setGeneration((value) => value + 1); }} />;
  if (login) return <StudentWorksShell><StudentReauthenticate owner={login.id} login={login.login} onReady={() => { void query.refetch(); }} /></StudentWorksShell>;
  return <StudentWorksShell><Link href="/student/works" className={styles.textButton}>К работам</Link>
    {!ready && !query.error && <p role="status">Загружаем работу…</p>}
    {query.error && <div role="alert" className={styles.error}><p>{apiErrorMessage(query.error)}</p>{query.error instanceof ApiError && query.error.status === 401 ? <Link href={`/login?returnTo=${encodeURIComponent(`/student/works/${id}`)}`} className={styles.secondary}>Войти и вернуться</Link> : <button className={styles.secondary} onClick={() => void query.refetch()}>Повторить</button>}</div>}
    {ready && query.data && <section className={styles.intro} aria-labelledby="work-intro-title">
      <header className={styles.introHeading}><h1 id="work-intro-title">{query.data.title}</h1><p>Заданий: {query.data.taskCount}</p></header>
      <div className={styles.introBody}>
        {query.data.instructions && <p className={styles.introInstructions}>{query.data.instructions}</p>}
        <div className={styles.introNotes}><p id="work-start-note">Ответы сохраняются автоматически. Можно выйти и продолжить позже.</p><p>{query.data.items.some((item) => item.type === 'extended') ? 'Фотографии решений можно добавлять постепенно. До проверки их можно заменить.' : 'После завершения ответы изменить нельзя.'}</p></div>
        <div className={styles.introActions}><button className={styles.primary} aria-describedby="work-start-note" disabled={start.isPending} onClick={() => start.mutate()}>{start.isPending ? 'Начинаем…' : 'Начать работу'}</button></div>
      </div>
      {start.error && <p role="alert" className={styles.error}>{apiErrorMessage(start.error)}</p>}
    </section>}
  </StudentWorksShell>;
}
