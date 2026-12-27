"use client";
import { useWriteAction } from '@/lib/api/write-owner';
import { useLayoutEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { SessionDialogPortal } from '@/components/ui/SessionDialogPortal';
import { ApiError } from '@/lib/api/client';
import { useWriteVisit } from '@/features/auth/useWriteVisit';
import { apiErrorMessage } from '@/lib/api/error-message';
import { teacherLibraryQueryKeys } from '@/lib/query/keys';
import { teacherLibraryApi, type LibraryDeletion } from './teacher-library.api';
import type { LibrarySection } from '@continuum/shared';
import { assertWriteOnline } from '@/lib/api/write-outcome';
import { libraryWrite } from './library-write';
import { refreshAfterRemoval } from './library-removal';
import { isSectionChange, useRemovalPreview, verifySectionForRemoval } from './section-removal';
import styles from './library-delete.module.css';

type DeletionTarget = { id: string; expectedIds: string[] } & (
  | { kind: 'section'; section: LibrarySection }
  | { kind: Exclude<LibraryDeletion['kind'], 'section'> }
);

const nouns = { section: 'раздел', lesson: 'занятие', pdf: 'конспект PDF', tasks_pdf: 'задачи PDF' };

type Snapshot = DeletionTarget & { title: string; visit?: string };

function useDeletionPreview(snapshot: Snapshot | null) {
  const section = snapshot?.kind === 'section' ? snapshot.section : undefined;
  const preview = useRemovalPreview(section, snapshot?.visit);
  const visit = useWriteVisit(section?.id);
  return {
    ready: !section || preview.isSuccess,
    revision: preview.data?.revision,
    changed: isSectionChange(preview.error),
    check: async () => {
      assertWriteOnline();
      if (!section) return;
      const signal = visit();
      const interrupted = () => new ApiError(0, 'Проверка прервалась. Проверьте раздел и подтвердите удаление заново.', 'REQUEST_NOT_SENT');
      if (!signal) throw interrupted();
      try {
        await verifySectionForRemoval(section, preview.data?.revision, signal);
      } catch (error) {
        if (signal.aborted) throw interrupted();
        throw error;
      }
      if (signal.aborted) throw interrupted();
    },
    status: section && <SectionPreview section={section} preview={preview} />,
  };
}

function SectionPreview({ section, preview }: { section: LibrarySection; preview: ReturnType<typeof useRemovalPreview> }) {
  if (preview.isPending) return <p role="status">Проверяем версии файлов…</p>;
  if (preview.isError) return <p className={styles.error} role="alert">Не удалось сверить файлы. Закройте окно и проверьте раздел.</p>;
  return <p role="status">Занятий — {section.lessons.length}. Версий файлов — {preview.data.versionCount}.</p>;
}

export default function LibraryDeleteAction({ target, title, icon = false, disabled = false }: { target: DeletionTarget; title: string; icon?: boolean; disabled?: boolean }) {
  const deleteRequest = useWriteAction(teacherLibraryApi.delete);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const preview = useDeletionPreview(snapshot);
  const cancel = useRef<HTMLButtonElement>(null);
  const client = useQueryClient();
  const mutation = useMutation({ ...libraryWrite, mutationFn: deleteRequest, onMutate: preview.check, onSuccess: async (_, deletion) => {
    await refreshAfterRemoval(client, deletion);
    setSnapshot(null);
  }, onError: () => { void client.invalidateQueries({ queryKey: teacherLibraryQueryKeys.all() }); } });
  const conflict = snapshot?.kind === 'section' && (preview.changed || isSectionChange(mutation.error));
  useLayoutEffect(() => {
    if (conflict) cancel.current?.focus();
  }, [conflict]);
  function submit() {
    if (!snapshot) return;
    const { kind, id, expectedIds } = snapshot;
    if (kind !== 'section') return mutation.mutate({ kind, id, expectedIds });
    if (preview.revision && !conflict) mutation.mutate({ kind, id, expectedIds, expectedRevision: preview.revision });
  }
  const noun = nouns[snapshot?.kind ?? target.kind];
  const close = () => { if (!mutation.isPending) setSnapshot(null); };
  const name = snapshot?.title ?? title;
  const description = target.kind === 'section'
    ? `«${name}», все занятия и файлы удалятся безвозвратно.`
    : target.kind === 'lesson' ? `«${name}» и все его файлы будут удалены. Восстановить их нельзя.`
      : `Все версии файла «${name}» будут удалены. Занятие и остальные материалы сохранятся.`;
  return <Dialog.Root open={snapshot !== null} onOpenChange={(open) => { if (open) { mutation.reset(); setSnapshot({ ...target, title, visit: target.kind === 'section' ? crypto.randomUUID() : undefined, expectedIds: [...target.expectedIds] }); } else close(); }}>
    <Dialog.Trigger asChild><button data-library-delete type="button" className={icon ? styles.icon : styles.link} disabled={disabled || mutation.isPending} aria-label={`Удалить ${noun} «${title}»`}>
      {icon ? <Trash2 aria-hidden="true" size={16} /> : target.kind === 'lesson' ? 'Удалить занятие' : 'Удалить'}
    </button></Dialog.Trigger>
    <SessionDialogPortal><Dialog.Overlay className={styles.overlay} /><Dialog.Content
      className={styles.dialog}
      onOpenAutoFocus={(event) => { event.preventDefault(); cancel.current?.focus(); }}
      onCloseAutoFocus={(event) => {
        // Radix restores focus asynchronously. A newer dialog may already own it.
        if (document.activeElement !== document.body) event.preventDefault();
      }}
    >
      <Dialog.Title>{conflict ? 'Раздел изменился' : `Удалить ${noun}?`}</Dialog.Title>
      <Dialog.Description role={conflict ? 'alert' : undefined}>
        {conflict ? 'Удаление отменено. Проверьте материалы.' : description}
      </Dialog.Description>
      {!conflict && preview.status}
      {!conflict && mutation.error && <p className={styles.error} role="alert">{apiErrorMessage(mutation.error)}</p>}
      <div className={styles.actions}>
        <button ref={cancel} autoFocus type="button" disabled={mutation.isPending} onClick={close}>{conflict ? 'Закрыть' : 'Отмена'}</button>
        {!conflict && <button type="button" className={styles.confirm} disabled={mutation.isPending || !preview.ready} onClick={submit}>
          {mutation.isPending ? 'Удаляем…' : `Удалить ${noun}`}
        </button>}
      </div>
    </Dialog.Content></SessionDialogPortal>
  </Dialog.Root>;
}
