'use client';

import { createContext, useCallback, useContext, useLayoutEffect } from 'react';

export type WriteOwner = { userId: string; onMismatch: () => void; holdDraft?: () => () => void } | null;
export const WriteOwnerContext = createContext<WriteOwner>(null);

// Protect pending input if a different account is verified before the server replies.
export function usePendingWork(pending: boolean) {
  const owner = useContext(WriteOwnerContext);
  useLayoutEffect(() => pending ? owner?.holdDraft?.() : undefined, [pending, owner]);
}

// Capture the owner of the mounted screen. A delayed mutation must not consult the newer session cache.
export function useWriteAction<Args extends unknown[], Result>(action: (owner: WriteOwner, ...args: Args) => Result) {
  const owner = useContext(WriteOwnerContext);
  return useCallback((...args: Args) => action(owner, ...args), [action, owner]);
}
