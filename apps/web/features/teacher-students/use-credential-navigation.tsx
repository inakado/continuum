"use client";

import { useEffect, type MouseEvent } from 'react';
import { useRouter } from 'next/navigation';
import AlertDialog from '@/components/ui/AlertDialog';
import { useSaveBeforeLeave } from '@/lib/navigation/use-save-before-leave';

export const leavePrompts = {
  draft: {
    title: 'Закрыть создание учеников?', description: 'Введённые данные и изменения в списке не сохранятся.',
    confirmText: 'Закрыть без сохранения', cancelText: 'Вернуться', destructive: true,
  },
  creatingUnknown: {
    title: 'Закрыть создание учеников?',
    description: 'Пароли могут стать недоступны. Вернитесь и повторите создание без дубликатов.',
    confirmText: 'Всё равно закрыть', cancelText: 'Вернуться', destructive: true,
  },
  resetUnknown: {
    title: 'Покинуть страницу?', description: 'Сброс пароля не подтверждён. Повторите его на этой странице.',
    confirmText: 'Всё равно уйти', cancelText: 'Вернуться', destructive: true,
  },
  passwords: {
    title: 'Закрыть доступы?', description: 'Сохраните логины и пароли. Пароли видны только сейчас.',
    confirmText: 'Доступы сохранены', cancelText: 'Вернуться',
  },
  password: {
    title: 'Закрыть доступы?', description: 'Сохраните логин и пароль. Повторно посмотреть пароль нельзя.',
    confirmText: 'Доступы сохранены', cancelText: 'Вернуться',
  },
};
export type AccessPhase = 'idle' | 'blocked' | keyof typeof leavePrompts;

export function useCredentialNavigation(wizard: AccessPhase, reset: AccessPhase, confirming: boolean, discard: () => void) {
  const router = useRouter();
  const phase = wizard === 'idle' ? reset : wizard;
  const dirty = phase !== 'idle';
  const prompt = confirming || phase === 'idle' || phase === 'blocked' ? null : leavePrompts[phase];
  // There is no automatic save for one-time credentials. Only their owner can confirm leaving.
  const { request, failed, decide } = useSaveBeforeLeave(dirty, async () => false, discard);
  useEffect(() => {
    // Back/Forward restores the current entry first. Do not queue a departure during a write.
    if (failed && !prompt) decide('stay');
  }, [decide, failed, prompt]);
  const beforeLogout = () => prompt ? request() : Promise.resolve(!dirty);
  function onClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (!dirty || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    event.preventDefault();
    if (!prompt) return;
    const destination = new URL(link.href);
    void request().then((allowed) => {
      if (!allowed) return;
      if (destination.origin === window.location.origin) router.push(destination.pathname + destination.search + destination.hash);
      else window.location.assign(destination.href);
    });
  }
  return {
    beforeLogout, onClickCapture,
    dialog: failed && prompt && <AlertDialog open {...prompt} onOpenChange={(open) => { if (!open) decide('stay'); }} onConfirm={() => decide('discard')} />,
  };
}
