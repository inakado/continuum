"use client";
import { useCallback, useContext, useState } from 'react';
import { SessionHidden } from '@/components/ui/SessionPortal';
import { WriteOwnerContext } from '@/lib/api/write-owner';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/client';
import { studentWorkQueryKeys } from '@/lib/query/keys';
import { studentWorksApi } from './student-works.api';

export const isWorkUnavailable = (error: Error | null) => error instanceof ApiError && error.status === 404;
export function useWorkAvailability(id: string) {
  const hidden = useContext(SessionHidden);
  const owner = useContext(WriteOwnerContext);
  const [missing, setMissing] = useState(false);
  const query = useQuery({ queryKey: studentWorkQueryKeys.availability(id), queryFn: () => studentWorksApi.availability(id, owner), enabled: !hidden && !missing,
    retry: false, staleTime: 0, refetchInterval: (state) => isWorkUnavailable(state.state.error) ? false : 10000,
    refetchOnWindowFocus: 'always', refetchOnReconnect: 'always', refetchIntervalInBackground: false });
  return { unavailable: missing || isWorkUnavailable(query.error), presentationRevision: query.data?.presentationRevision, checkedAt: query.dataUpdatedAt, markUnavailable: useCallback(() => setMissing(true), []) };
}
