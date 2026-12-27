"use client";
import { useWriteVisit } from '@/features/auth/useWriteVisit';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MoreHorizontal } from 'lucide-react';
import type { AssessmentWorkArchive, AssessmentWorkCopy, AssessmentWorkSummary } from '@continuum/shared';
import BloomActionMenu from '@/components/ui/BloomActionMenu';
import { requiresNewWorkRequest } from './work-request';
import { apiErrorMessage } from '@/lib/api/error-message';
import { useArchiveTeacherWork, useCopyTeacherWork } from './use-teacher-works';
import DeleteWorkDialog from './DeleteWorkDialog';
import styles from './teacher-works.module.css';

export type CopyAttempt = { input: AssessmentWorkCopy; error?: Error };

type Props = {
  work: AssessmentWorkSummary;
  onHidden: () => void;
  attempt?: CopyAttempt;
  remember: (attempt?: CopyAttempt) => void;
};

function useWorkActions({ work, onHidden, attempt, remember }: Props) {
  const copy = useCopyTeacherWork();
  const visit = useWriteVisit(work.id);
  const archive = useArchiveTeacherWork(onHidden);
  const archiveRequest = useRef<AssessmentWorkArchive | null>(null);
  const router = useRouter();
  const copying = Boolean(attempt && !attempt.error);
  const busy = useRef(false);
  async function createCopy() {
    if (busy.current || copying) return;
    busy.current = true;
    const signal = visit();
    archive.reset();
    const input = attempt?.input ?? { id: crypto.randomUUID(), expectedRevision: work.revision };
    remember({ input });
    try {
      const result = await copy.mutateAsync({ sourceId: work.id, input });
      remember();
      if (signal && !signal.aborted) router.push(`/teacher/works/${result.id}`);
    } catch (error) {
      remember(requiresNewWorkRequest(error) ? undefined : { input, error: error instanceof Error ? error : new Error() });
    } finally { busy.current = false; }
  }
  async function toggleArchive() {
    if (busy.current || copying) return;
    busy.current = true;
    copy.reset();
    archiveRequest.current ??= { isArchived: !work.isArchived, expectedLifecycleRevision: work.lifecycleRevision ?? 1 };
    try { await archive.mutateAsync({ id: work.id, input: archiveRequest.current }); }
    catch (error) { if (requiresNewWorkRequest(error)) archiveRequest.current = null; }
    finally { busy.current = false; }
  }
  return { createCopy, toggleArchive, copying, copy, archive, copyError: copy.error ?? attempt?.error };
}

export default function WorkActions(props: Props) {
  const { work, onHidden } = props;
  const [deleting, setDeleting] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { createCopy, toggleArchive, copying, copy, archive, copyError } = useWorkActions(props);
  const pending = copying || archive.isPending;
  return <>
    <BloomActionMenu triggerRef={trigger}
      button={{ className: styles.iconButton, disabled: pending, 'aria-busy': pending, 'aria-label': `Действия с работой: ${work.title}` }}
      actions={[
        { label: 'Создать копию', run: () => { void createCopy(); } },
        { label: work.isArchived ? 'Восстановить' : 'В архив', run: () => { void toggleArchive(); onHidden(); } },
        ...(work.canDelete ? [{ label: 'Удалить черновик', danger: true, divider: true, run: () => { copy.reset(); archive.reset(); setDeleting(true); } }] : []),
      ]}><MoreHorizontal size={19} aria-hidden="true" /></BloomActionMenu>
    {copying && <p role="status" className={styles.copyFeedback}>Создаём копию…</p>}
    {archive.isPending && <p role="status" className={styles.copyFeedback}>Сохраняем…</p>}
    {copyError && <div role="alert" className={`${styles.copyFeedback} ${styles.error}`}><p>{apiErrorMessage(copyError, 'Не удалось создать копию. Повторите попытку.')}</p><button type="button" className={styles.textButton} onClick={() => { void createCopy(); }}>Повторить копирование</button></div>}
    {archive.error && <div role="alert" className={`${styles.copyFeedback} ${styles.error}`}><p>{apiErrorMessage(archive.error, 'Не удалось изменить состояние работы. Повторите попытку.')}</p><button type="button" className={styles.textButton} onClick={() => { void toggleArchive(); }}>Повторить</button></div>}
    {deleting && <DeleteWorkDialog work={work} onClose={() => setDeleting(false)} onDeleted={onHidden} returnFocus={() => trigger.current?.focus()} />}
  </>;
}
