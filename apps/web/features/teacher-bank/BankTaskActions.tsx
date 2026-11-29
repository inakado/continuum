"use client";

import { useRef, useState, type RefObject } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import type { AssessmentTaskView } from '@continuum/shared';
import type { BankDeletion } from './BankDeletionNotice';
import BankTaskMenu from './BankTaskMenu';
import { apiErrorMessage } from '@/lib/api/error-message';
import { useRemoveBankTask } from './use-teacher-bank';
import styles from './teacher-bank.module.css';

export default function BankTaskActions({ task, query, onDeleted, onCorrect }: { task?: AssessmentTaskView; query: string; onDeleted: (deletion: BankDeletion) => void; onCorrect: (task: AssessmentTaskView, trigger: RefObject<HTMLButtonElement | null>) => void }) {
  const [snapshot, setSnapshot] = useState<{ id: string; expectedVersion: number; expectedLifecycleRevision: number; title: string; query: string } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null), cancel = useRef<HTMLButtonElement>(null);
  const remove = useRemoveBankTask((receipt) => { if (snapshot) onDeleted({ ...receipt, title: snapshot.title, query: snapshot.query }); setSnapshot(null); });
  const close = () => { if (!remove.isPending) setSnapshot(null); };
  return <>
    <BankTaskMenu key={task?.id} trigger={trigger} disabled={!task?.lifecycleRevision || remove.isPending}
      onCorrect={() => { if (task) onCorrect(task, trigger); }}
      onDelete={() => {
        if (!task?.lifecycleRevision) return;
        remove.reset();
        setSnapshot({ id: task.id, expectedVersion: task.version, expectedLifecycleRevision: task.lifecycleRevision, title: task.task.title, query });
      }} />
    <Dialog.Root open={snapshot !== null} onOpenChange={(open) => { if (!open) close(); }}>
      <Dialog.Portal><Dialog.Overlay className={styles.deleteOverlay} /><Dialog.Content className={styles.deleteDialog} onOpenAutoFocus={(event) => { event.preventDefault(); cancel.current?.focus(); }} onCloseAutoFocus={(event) => { event.preventDefault(); trigger.current?.focus(); }}>
        <Dialog.Title>Удалить задание из банка?</Dialog.Title>
        <Dialog.Description>«{snapshot?.title}» исчезнет из банка и выбора заданий. В уже собранных работах оно останется. После удаления появится кнопка «Отменить».</Dialog.Description>
        {remove.error && <p className={styles.error} role="alert">{apiErrorMessage(remove.error)}</p>}
        <div className={styles.deleteButtons}><button ref={cancel} type="button" disabled={remove.isPending} onClick={close}>Отмена</button><button className={styles.deleteConfirm} type="button" disabled={remove.isPending} onClick={() => { if (snapshot) remove.mutate({ id: snapshot.id, expectedVersion: snapshot.expectedVersion, expectedLifecycleRevision: snapshot.expectedLifecycleRevision }); }}>{remove.isPending ? 'Удаляем…' : 'Удалить из банка'}</button></div>
      </Dialog.Content></Dialog.Portal>
    </Dialog.Root>
  </>;
}
