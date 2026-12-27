"use client";

import { useWriteAction } from '@/lib/api/write-owner';
import { useRef } from 'react';
import type { CreateLessonInput, CreateSectionInput } from '@continuum/shared';
import { useConfirmation } from '@/components/ui/useConfirmation';
import { isWriteUnconfirmed } from '@/lib/api/write-outcome';
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { teacherLibraryQueryKeys } from "@/lib/query/keys";
import { teacherLibraryApi } from "./teacher-library.api";
import { libraryWrite, uploadKey } from './library-write';

const useRefreshTeacherLibrary = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: teacherLibraryQueryKeys.all() });
};

export const useTeacherLibrary = () =>
  useQuery({
    queryKey: teacherLibraryQueryKeys.all(),
    queryFn: () => teacherLibraryApi.getLibrary(),
    refetchOnWindowFocus: true,
  });

export const useTeacherLesson = (lessonId: string | null) =>
  useQuery({
    queryKey: teacherLibraryQueryKeys.lesson(lessonId ?? ""),
    queryFn: () => teacherLibraryApi.getLesson(lessonId ?? ""),
    enabled: Boolean(lessonId),
  });

export const useTeacherInteractiveArtifact = (artifactId: string, actorId: string | undefined) =>
  useQuery({
    queryKey: teacherLibraryQueryKeys.interactiveArtifact(actorId ?? "", artifactId),
    queryFn: ({ signal }) => teacherLibraryApi.getInteractiveArtifact(artifactId, signal),
    enabled: Boolean(artifactId && actorId),
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

type NewEntry = CreateSectionInput | CreateLessonInput;
const entryKey = (input: NewEntry) => JSON.stringify(['sectionId' in input ? input.sectionId : input.gradeBand, input.title]);

function useCreateEntry<Input extends NewEntry, Result>(mutationFn: (input: Input) => Promise<Result>) {
  const refresh = useRefreshTeacherLibrary();
  const confirmation = useConfirmation();
  const sending = useRef(false);
  const unconfirmed = useRef(new Set<string>());
  const mutation = useMutation({
    ...libraryWrite, mutationFn,
    onSuccess: (_, input) => { unconfirmed.current.delete(entryKey(input)); return refresh(); },
    onError: (error, input) => {
      if (!isWriteUnconfirmed(error)) return;
      unconfirmed.current.add(entryKey(input));
      return refresh();
    },
    onSettled: () => { sending.current = false; },
  });
  function submit(input: Input, onSuccess: (result: Result) => void) {
    const send = () => {
      if (sending.current) return;
      sending.current = true;
      mutation.mutate(input, { onSuccess });
    };
    if (!unconfirmed.current.has(entryKey(input))) {
      send();
      return;
    }
    // Titles may repeat. A matching entry does not prove which teacher created it.
    confirmation.ask({
      title: 'Создать ещё раз?',
      description: `Если «${input.title}» уже в списке, появится копия.`,
      confirmText: 'Создать ещё раз',
    }, send);
  }
  const uncertain = mutation.isError && isWriteUnconfirmed(mutation.error);
  return { submit, isPending: mutation.isPending, isError: mutation.isError, uncertain, dialog: confirmation.dialog };
}

export const useCreateSection = () => useCreateEntry(useWriteAction(teacherLibraryApi.createSection));
export const useCreateLesson = () => useCreateEntry(useWriteAction(teacherLibraryApi.createLesson));

export const useUpdateSection = () => {
  const updateSectionRequest = useWriteAction(teacherLibraryApi.updateSection);
  const refresh = useRefreshTeacherLibrary();
  return useMutation({
    ...libraryWrite,
    mutationFn: ({ sectionId, title }: { sectionId: string; title: string }) =>
      updateSectionRequest(sectionId, title),
    onSuccess: refresh,
  });
};

export const useUpdateLesson = () => {
  const updateLessonRequest = useWriteAction(teacherLibraryApi.updateLesson);
  const queryClient = useQueryClient();
  const refresh = useRefreshTeacherLibrary();
  return useMutation({
    ...libraryWrite,
    mutationFn: ({ lessonId, title }: { lessonId: string; title: string }) =>
      updateLessonRequest(lessonId, title),
    onSuccess: async (_, variables) => {
      await refresh();
      await queryClient.invalidateQueries({
        queryKey: teacherLibraryQueryKeys.lesson(variables.lessonId),
      });
    },
  });
};

export const usePublishSection = () => {
  const publishSectionRequest = useWriteAction(teacherLibraryApi.publishSection);
  const refresh = useRefreshTeacherLibrary();
  return useMutation({ ...libraryWrite, mutationFn: publishSectionRequest, onSuccess: refresh });
};

export const useUploadLessonArtifact = (lessonId: string) => {
  const uploadArtifactRequest = useWriteAction(teacherLibraryApi.uploadArtifact);
  const queryClient = useQueryClient();
  const refresh = useRefreshTeacherLibrary();
  return useMutation({
    ...libraryWrite,
    mutationKey: uploadKey(lessonId),
    mutationFn: uploadArtifactRequest,
    onSuccess: async (_, variables) => {
      await refresh();
      await queryClient.invalidateQueries({
        queryKey: teacherLibraryQueryKeys.lesson(variables.lessonId),
      });
    },
  });
};
