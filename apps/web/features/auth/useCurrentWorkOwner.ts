"use client";
import { useCallback, useContext, useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { AuthPrincipal } from '@/lib/auth/client';
import { SessionHidden } from '@/components/ui/SessionPortal';
import { authQueryKeys } from '@/lib/query/keys';

export type WorkRole = 'student' | 'teacher';

const session = (cache: QueryClient) => cache.getQueryData<{ user: AuthPrincipal } | null>(authQueryKeys.session());

// The session cache can change before RoleGuard unmounts the old editor.
export function useCurrentWorkOwner(role: WorkRole, recoveringOwner?: string) {
  const cache = useQueryClient();
  const hidden = useContext(SessionHidden);
  const [owner] = useState(() => recoveringOwner ?? session(cache)?.user.id);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = !hidden;
    return () => { mounted.current = false; };
  }, [hidden]);

  return useCallback(() => {
    if (!mounted.current || hidden || cache.getQueryState(authQueryKeys.session())?.isInvalidated) return false;
    const current = session(cache);
    if (!current) {
      if (role === 'student') return !owner || Boolean(recoveringOwner);
      return current === null && Boolean(recoveringOwner);
    }
    return current.user.role === role && current.user.id === owner;
  }, [cache, hidden, owner, recoveringOwner, role]);
}
