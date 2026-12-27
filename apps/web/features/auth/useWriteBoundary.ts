'use client';

import { useCallback, useMemo, useState } from 'react';

type Owner = { id: string; workPath: string | null };
type Visit = { owner: Owner; dirty: boolean; rejected: boolean };

export function useWriteBoundary() {
  const [visit, setVisit] = useState<Visit | null>(null);
  const owner = visit?.owner ?? null;
  const setOwner = useCallback((next: Owner | null) => {
    setVisit(next && { owner: next, dirty: false, rejected: false });
  }, []);

  // Keep callbacks scoped to a single mounted screen, even after returning to the same account.
  const writer = useMemo(() => {
    if (!owner) return null;
    function update(patch: Partial<Pick<Visit, 'dirty' | 'rejected'>>) {
      setVisit(current => current?.owner === owner ? { ...current, ...patch } : current);
    }
    return {
      userId: owner.id,
      onMismatch: () => update({ rejected: true }),
      resume: () => update({ rejected: false }),
      holdDraft: owner.workPath ? () => {
        update({ dirty: true });
        return () => update({ dirty: false });
      } : undefined,
    };
  }, [owner]);

  return { owner, writer, setOwner, dirty: visit?.dirty, rejected: visit?.rejected };
}
