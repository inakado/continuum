"use client";

import { type FormEvent, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from '@/lib/auth/client';
import { authQueryKeys } from '@/lib/query/keys';
import { ApiError } from '@/lib/api/client';
import { useCurrentWorkOwner, type WorkRole } from './useCurrentWorkOwner';

type Options = {
  role: WorkRole;
  owner: string;
  login: string;
  onReady: () => void;
  onFailure?: () => void;
};

export function useReauthenticateOwner({ role, owner, login, onReady, onFailure }: Options) {
  const cache = useQueryClient();
  const isCurrent = useCurrentWorkOwner(role, owner);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !password || !isCurrent()) return;
    setBusy(true);
    setError('');
    try {
      const session = await authApi.signIn(login, password);
      if (!isCurrent()) return;
      if (session.user.id !== owner || session.user.role !== role) {
        await authApi.signOut(session.user.id);
        throw new Error('ACCOUNT_CHANGED');
      }
      // A check started before sign-in may still be using the expired cookie.
      await cache.cancelQueries({ queryKey: authQueryKeys.session(), exact: true });
      if (!isCurrent()) return;
      cache.setQueryData(authQueryKeys.session(), session);
      onReady();
    } catch (reason) {
      setError(reason instanceof ApiError && reason.status === 401 ? 'Неверный пароль.' : 'Не удалось восстановить вход. Попробуйте ещё раз.');
      onFailure?.();
    } finally {
      setPassword('');
      setBusy(false);
    }
  }

  return { password, setPassword, busy, error, setError, submit };
}
