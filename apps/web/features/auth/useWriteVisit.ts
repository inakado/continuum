"use client";

import { useCallback, useContext, useLayoutEffect, useRef } from 'react';
import { onlineManager } from '@tanstack/react-query';
import { SessionHidden } from '@/components/ui/SessionPortal';

// An asynchronous precondition belongs to one uninterrupted visit to the same resource.
// Returning to the same screen or reconnecting requires a fresh confirmation.
export function useWriteVisit(id: string | undefined) {
  const hidden = useContext(SessionHidden);
  const current = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    if (hidden || !id) return;
    const reset = (online: boolean) => {
      current.current?.abort();
      current.current = online ? new AbortController() : null;
    };
    reset(onlineManager.isOnline());
    const unsubscribe = onlineManager.subscribe(reset);
    return () => { unsubscribe(); reset(false); };
  }, [hidden, id]);
  return useCallback(() => current.current?.signal, []);
}
