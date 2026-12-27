"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthSession } from '@/features/auth/useAuthSession';
import type { AuthPrincipal } from '@/lib/auth/client';
import { ApiError } from '@/lib/api/client';
import { useTeacherWork } from './use-teacher-works';
import WorkEditor from './WorkEditor';
import WorkReauthenticate from './WorkReauthenticate';
import WorksShell from './WorksShell';
import { apiErrorMessage } from '@/lib/api/error-message';
import styles from './teacher-works.module.css';

export default function TeacherWorkScreen({ id }: { id: string }) {
  return <TeacherWorkSession key={id} id={id} />;
}

function TeacherWorkSession({ id }: { id: string }) {
  const { data } = useAuthSession();
  const [owner] = useState(() => data?.user);
  const [ready, setReady] = useState(false);
  if (!owner || owner.role !== 'teacher') return <WorksShell><Link href="/login">Войти</Link></WorksShell>;
  // Before editing starts, losing the session cancels the opening GET. Keep an open draft mounted.
  if (!ready && !data) return <RestoreOpening owner={owner} />;
  return <TeacherWorkContent id={id} owner={owner} ready={ready} setReady={setReady} />;
}

function RestoreOpening({ owner, onReady }: { owner: AuthPrincipal; onReady?: () => void }) {
  const [login, setLogin] = useState(false);
  return <WorksShell>
    <p role="alert">Сессия завершилась. Войдите, чтобы открыть работу.</p>
    <button className={styles.primary} onClick={() => setLogin(true)}>Войти и открыть</button>
    {login && <WorkReauthenticate opening owner={owner.id} login={owner.login} onClose={() => setLogin(false)}
      onReady={() => { setLogin(false); onReady?.(); }} />}
  </WorksShell>;
}

type ContentProps = { id: string; owner: AuthPrincipal; ready: boolean; setReady: (ready: boolean) => void };
function TeacherWorkContent({ id, owner, ready, setReady }: ContentProps) {
  const work = useTeacherWork(id);
  const [generation, setGeneration] = useState(0);
  // Seed the draft once per visit. Later background refreshes must not replace unsaved input.
  useEffect(() => {
    if (work.isSuccess && work.isFetchedAfterMount && !work.isFetching) setReady(true);
  }, [work.isSuccess, work.isFetchedAfterMount, work.isFetching, setReady]);

  if (ready && work.data) return <>
    {work.isError && <p role="alert">{apiErrorMessage(work.error, 'Не удалось обновить работу.')}</p>}
    <WorkEditor key={generation} initial={work.data} onReload={async () => {
      await work.refetch({ throwOnError: true });
      setGeneration((value) => value + 1);
    }} />
  </>;
  if (work.error instanceof ApiError && work.error.status === 401 && !work.isFetching) {
    return <RestoreOpening owner={owner} onReady={() => void work.refetch()} />;
  }
  if (work.isError && !work.isFetching) return <WorksShell>
    <p role="alert">{apiErrorMessage(work.error, 'Не удалось загрузить работу.')}</p>
    <button className={styles.secondary} onClick={() => void work.refetch()}>Повторить</button>
  </WorksShell>;
  return <WorksShell><p role="status">Загружаем работу…</p></WorksShell>;
}
