"use client";

import { useRef, useState, type RefObject } from 'react';
import AlertDialog from '@/components/ui/AlertDialog';
import type { AssessmentTaskView } from '@continuum/shared';
import type { BankDeletion } from './BankDeletionNotice';
import BankTaskMenu from './BankTaskMenu';
import { apiErrorMessage } from '@/lib/api/error-message';
import { useRemoveBankTask } from './use-teacher-bank';

export default function BankTaskActions({ task, query, onDeleted, onCorrect }: { task?: AssessmentTaskView; query: string; onDeleted: (deletion: BankDeletion) => void; onCorrect: (task: AssessmentTaskView, trigger: RefObject<HTMLButtonElement | null>) => void }) {
  const [snapshot, setSnapshot] = useState<{ id: string; expectedVersion: number; expectedLifecycleRevision: number; title: string; query: string } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const remove = useRemoveBankTask((receipt) => { if (snapshot) onDeleted({ ...receipt, title: snapshot.title, query: snapshot.query }); setSnapshot(null); });
  return <>
    <BankTaskMenu key={task?.id} trigger={trigger} disabled={!task?.lifecycleRevision || remove.isPending}
      onCorrect={() => { if (task) onCorrect(task, trigger); }}
      onDelete={() => {
        if (!task?.lifecycleRevision) return;
        remove.reset();
        setSnapshot({ id: task.id, expectedVersion: task.version, expectedLifecycleRevision: task.lifecycleRevision, title: task.task.title, query });
      }} />
    <AlertDialog open={snapshot !== null} onOpenChange={open => { if (!open) setSnapshot(null); }}
      title="Удалить задание из банка?"
      description={`«${snapshot?.title ?? ''}» исчезнет из банка и выбора заданий. В уже собранных работах оно останется. После удаления появится кнопка «Отменить».`}
      confirmText="Удалить из банка" busyText="Удаляем…" destructive busy={remove.isPending}
      error={remove.error ? apiErrorMessage(remove.error) : undefined}
      returnFocus={() => trigger.current?.focus()}
      onConfirm={() => { if (snapshot) remove.mutate({ id: snapshot.id, expectedVersion: snapshot.expectedVersion, expectedLifecycleRevision: snapshot.expectedLifecycleRevision }); }}
    />
  </>;
}
