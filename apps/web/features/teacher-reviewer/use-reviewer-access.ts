"use client";
import { useWriteAction } from '@/lib/api/write-owner';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReviewerKey, ReviewerKeyCreate } from '@continuum/shared';
import { isWriteUnconfirmed } from '@/lib/api/write-outcome';
import { reviewerApi } from '@/lib/assessment/reviewer.api';
import { reviewerQueryKeys } from '@/lib/query/keys';
import { apiErrorMessage } from '@/lib/api/error-message';

export function useReviewerAccess() {
  const revokeKeyRequest = useWriteAction(reviewerApi.revokeKey);
  const client = useQueryClient();
  const keys = useQuery({ queryKey: reviewerQueryKeys.keys(), queryFn: reviewerApi.keys,
    refetchOnMount: 'always', refetchOnWindowFocus: 'always', refetchOnReconnect: 'always' });
  const targets = useQuery({ queryKey: reviewerQueryKeys.targets(), queryFn: reviewerApi.targets });
  async function revokeKey(id: string) {
    try { await revokeKeyRequest(id); }
    catch (error) {
      if (!isWriteUnconfirmed(error)) throw error;
      const result = await keys.refetch();
      if (!result.isSuccess || !result.data.some(key => key.id === id && key.revokedAt)) throw error;
    }
  }
  const revoke = useMutation({ mutationFn: revokeKey, onSuccess: (_, id) => {
    client.setQueryData<ReviewerKey[]>(reviewerQueryKeys.keys(), current => current?.filter(key => key.id !== id));
    void client.invalidateQueries({ queryKey: reviewerQueryKeys.keys() });
  } });
  return { keys, targets, revoke };
}

// The one-time secret and issuance password must never enter a TanStack mutation cache.
export function useReviewerKeyCreation() {
  const createKeyRequest = useWriteAction(reviewerApi.createKey);
  const client = useQueryClient();
  const request = useRef<AbortController | null>(null);
  const [secret, setSecret] = useState<{ id: string; value: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => { request.current?.abort(); request.current = null; }, []);
  const clear = useCallback(() => {
    request.current?.abort(); request.current = null;
    setSecret(null); setError(''); setBusy(false); setUncertain(false);
  }, []);
  function cancelPending() {
    if (!request.current) return;
    request.current.abort();
    setUncertain(true);
  }
  async function create(input: ReviewerKeyCreate) {
    if (request.current || uncertain || secret) return;
    const controller = new AbortController(); request.current = controller;
    setBusy(true); setError('');
    try {
      const result = await createKeyRequest(input, controller.signal);
      if (controller.signal.aborted) return;
      const { entry } = result;
      setSecret({ id: entry.id, value: result.key });
      client.setQueryData<ReviewerKey[]>(reviewerQueryKeys.keys(), current => [entry, ...(current ?? []).filter(key => key.id !== entry.id)]);
    } catch (cause) {
      if (controller.signal.aborted) return;
      if (!isWriteUnconfirmed(cause)) setError(apiErrorMessage(cause));
      else setUncertain(true);
    } finally {
      if (request.current === controller) {
        request.current = null; setBusy(false);
        void client.invalidateQueries({ queryKey: reviewerQueryKeys.keys() });
      }
    }
  }
  return { secret, busy, uncertain, error, create, clear, cancelPending };
}
