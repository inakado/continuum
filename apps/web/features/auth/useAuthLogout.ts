'use client';

import { useContext, useLayoutEffect, useRef } from 'react';
import { SESSION_USER_CHANGED } from '@continuum/shared';
import { ApiError } from '@/lib/api/client';
import { authQueryKeys } from '@/lib/query/keys';
import { WriteOwnerContext } from '@/lib/api/write-owner';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { authApi } from '@/lib/auth/client';
import { clearAnswerDrafts } from '@/lib/assessment/answer-draft';
import { clearReportSearches } from '@/lib/assessment/report-search';

export const useAuthLogout = () => {
  const queryClient = useQueryClient();
  const router = useRouter();

  const owner = useContext(WriteOwnerContext);
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  return async (confirmedUserId?: string) => {
    const expectedUserId = owner?.userId ?? confirmedUserId;
    let confirmed = false;
    try {
      if (expectedUserId) {
        await authApi.signOut(expectedUserId);
        confirmed = true;
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === SESSION_USER_CHANGED) {
        if (active.current) owner?.onMismatch();
        return false;
      }
      // An interrupted request may still have reached the server.
    }
    const current = queryClient.getQueryData<{ user: { id: string } } | null>(authQueryKeys.session());
    if (!active.current || (current && current.user.id !== expectedUserId)) return false;
    clearAnswerDrafts();
    clearReportSearches();
    queryClient.clear();
    router.replace(confirmed ? '/login' : '/login?logout=unconfirmed');
    return confirmed;
  };
};
