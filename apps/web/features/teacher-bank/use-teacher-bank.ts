"use client";

import { useWriteAction } from '@/lib/api/write-owner';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AssessmentBankQuery, AssessmentBankDelete, AssessmentBankDeletion, AssessmentBankCorrection } from '@continuum/shared';
import { assignmentQueryKeys, teacherBankQueryKeys, teacherWorkQueryKeys, statisticsQueryKeys } from '@/lib/query/keys';
import { isWriteUnconfirmed } from '@/lib/api/write-outcome';
import { teacherBankApi } from './teacher-bank.api';

export function useTeacherBank(query: AssessmentBankQuery) {
  const [settledSearch, setSettledSearch] = useState(query.search);
  useEffect(() => {
    const timer = setTimeout(() => setSettledSearch(query.search), 300);
    return () => clearTimeout(timer);
  }, [query.search]);
  return useQuery({
    queryKey: teacherBankQueryKeys.list(query),
    refetchOnWindowFocus: true,
    queryFn: ({ signal }) => teacherBankApi.list(query, signal),
    enabled: !query.search || query.search === settledSearch,
  });
}
export const useTeacherBankTask = (id: string | null, version?: number) => useQuery({ queryKey: teacherBankQueryKeys.task(id ?? '', version), queryFn: () => teacherBankApi.view(id!, version), enabled: Boolean(id), refetchOnWindowFocus: true });
export const useBankImportTask = (id: string | null, stableId: string | null) => useQuery({ queryKey: teacherBankQueryKeys.importTask(id ?? '', stableId ?? ''), queryFn: () => teacherBankApi.previewTask(id!, stableId!), enabled: Boolean(id && stableId), gcTime: 0, retry: false });
export const useBankDuplicateHints = (id: string | null) => useQuery({ queryKey: teacherBankQueryKeys.duplicates(id ?? ''), queryFn: () => teacherBankApi.duplicates(id!), enabled: Boolean(id), gcTime: 0, retry: false, refetchOnWindowFocus: false });
export const usePreviewBankImport = () => useMutation({ mutationFn: useWriteAction(teacherBankApi.preview), retry: false, gcTime: 0 });
export const useBankCorrectionImpact = (id: string, importId: string | null, version: number, enabled: boolean) => {
  const correctionPreviewRequest = useWriteAction(teacherBankApi.correctionPreview);
  return useQuery({
    queryKey: teacherBankQueryKeys.correctionImpact(id, importId ?? '', version), queryFn: () => correctionPreviewRequest(id, { importId: importId!, expectedVersion: version }),
    enabled: enabled && Boolean(importId), gcTime: 0, retry: false, refetchOnWindowFocus: false,
  });
};
export function useCorrectBankTask() {
  const correctRequest = useWriteAction(teacherBankApi.correct);
  const cache = useQueryClient();
  return useMutation({ mutationFn: ({ id, ...input }: AssessmentBankCorrection & { id: string }) => correctRequest(id, input), retry: false,
    onSettled: async (_, error) => {
      if (error && !isWriteUnconfirmed(error)) return;
      // The correction response does not enumerate every affected version.
      // Drop old grades and in-flight reads before any report can be exported.
      await Promise.all([
        cache.resetQueries({ queryKey: statisticsQueryKeys.all() }),
        cache.resetQueries({ queryKey: assignmentQueryKeys.all() }),
        cache.invalidateQueries({ queryKey: teacherBankQueryKeys.catalog() }),
        cache.invalidateQueries({ queryKey: teacherWorkQueryKeys.all() }),
      ]);
    },
  });
}
export function useConfirmBankImport() {
  const confirmRequest = useWriteAction(teacherBankApi.confirm);
  const cache = useQueryClient();
  return useMutation({ mutationFn: confirmRequest, retry: false, onSuccess: () => cache.invalidateQueries({ queryKey: teacherBankQueryKeys.catalog() }) });
}

export function useRemoveBankTask(onDeleted: (receipt: AssessmentBankDeletion) => void) {
  const removeRequest = useWriteAction(teacherBankApi.remove);
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: AssessmentBankDelete & { id: string }) => removeRequest(id, input),
    retry: false,
    onSuccess: async (receipt) => { onDeleted(receipt); await cache.invalidateQueries({ queryKey: teacherBankQueryKeys.all() }); },
    onError: () => { void cache.invalidateQueries({ queryKey: teacherBankQueryKeys.all() }); },
  });
}
