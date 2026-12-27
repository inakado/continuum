"use client";

import { useWriteAction } from '@/lib/api/write-owner';
import { useWriteVisit } from '@/features/auth/useWriteVisit';
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import type { LessonArtifact, LessonArtifactType, TeacherLessonDetail } from '@continuum/shared';
import { ApiError } from '@/lib/api/client';
import { teacherLibraryQueryKeys } from '@/lib/query/keys';
import { assertWriteOnline } from '@/lib/api/write-outcome';
import { libraryWrite, uploadKey } from './library-write';
import { teacherLibraryApi } from './teacher-library.api';

export function latestArtifacts(artifacts: LessonArtifact[]) {
  const latest: Partial<Record<LessonArtifactType, LessonArtifact>> = {};
  for (const artifact of artifacts) {
    const previous = latest[artifact.type];
    if (!previous || artifact.version > previous.version) latest[artifact.type] = artifact;
  }
  return latest;
}

function samePublication(shown: TeacherLessonDetail, current: TeacherLessonDetail) {
  if (shown.id !== current.id || shown.title !== current.title || shown.status !== current.status) return false;
  const before = latestArtifacts(shown.artifacts);
  const after = latestArtifacts(current.artifacts);
  return (['pdf', 'interactive', 'tasks_pdf'] as const).every(type =>
    before[type]?.id === after[type]?.id && before[type]?.status === after[type]?.status);
}

const changed = 'Материалы занятия изменились. Проверьте их перед публикацией.';
const interrupted = 'Проверка прервалась. Проверьте соединение и материалы.';

export function usePublishLesson(shown: TeacherLessonDetail | undefined) {
  const publishLessonRequest = useWriteAction(teacherLibraryApi.publishLesson);
  const client = useQueryClient();
  const uploading = useIsMutating({ mutationKey: uploadKey(shown?.id ?? '') }) > 0;
  const visit = useWriteVisit(shown?.id);

  const refresh = () => client.invalidateQueries({ queryKey: teacherLibraryQueryKeys.all() });
  const publication = useMutation({
    ...libraryWrite,
    mutationFn: publishLessonRequest,
    onMutate: async (lessonId) => {
      assertWriteOnline();
      const start = visit();
      if (!shown || !start || shown.id !== lessonId || client.isMutating({ mutationKey: uploadKey(lessonId) })) {
        throw new ApiError(0, changed);
      }
      // The PATCH publishes the latest files. Check the teacher's view with a fresh read, never a cached one.
      const fresh = await teacherLibraryApi.getLesson(lessonId, start).catch(() => null);
      if (start.aborted) throw new ApiError(0, interrupted);
      if (!fresh || fresh.id !== lessonId) throw new ApiError(0, 'Не удалось проверить материалы. Повторите публикацию.');
      const key = teacherLibraryQueryKeys.lesson(lessonId);
      const cached = client.getQueryData<TeacherLessonDetail>(key);
      if (!cached || !samePublication(shown, cached)) throw new ApiError(0, changed);
      if (!samePublication(shown, fresh)) {
        client.setQueryData(key, fresh);
        throw new ApiError(0, changed);
      }
    },
    onSuccess: refresh,
    onError: async error => {
      if (error instanceof ApiError && error.code === 'LIBRARY_CONTENT_CHANGED') await refresh();
    },
  });
  const error = publication.error;
  const message = error instanceof ApiError && error.code === 'LIBRARY_CONTENT_CHANGED' ? changed
    : error instanceof ApiError && error.status === 0 ? error.message : 'Не удалось опубликовать занятие.';
  return { publish: publication.mutate, isPending: publication.isPending, uploading, error: error && message };
}
