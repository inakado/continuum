import type { LessonSummary, LibrarySection } from '@continuum/shared';
import { useQuery } from '@tanstack/react-query';
import { teacherLibraryQueryKeys } from '@/lib/query/keys';
import { assertWriteOnline } from '@/lib/api/write-outcome';
import { ApiError } from '@/lib/api/client';
import { teacherLibraryApi } from './teacher-library.api';

function sameDetails(before: LessonSummary, current: LessonSummary) {
  return current.title === before.title && current.status === before.status && current.description === before.description;
}

function sameLesson(before: LessonSummary, current: LessonSummary | undefined) {
  return current && sameDetails(before, current) && current.formats.pdf === before.formats.pdf
    && current.formats.tasks === before.formats.tasks && current.formats.interactive === before.formats.interactive;
}

const changed = () => new ApiError(409, 'Раздел изменился. Проверьте материалы.', 'LIBRARY_CONTENT_CHANGED');
export function isSectionChange(error: unknown) {
  return error instanceof ApiError && (error.code === 'LIBRARY_CONTENT_CHANGED' || error.status === 404);
}

// The preview includes every file version, even when the catalog only shows published formats.
async function readPreview(before: LibrarySection, signal: AbortSignal) {
  assertWriteOnline();
  const preview = await teacherLibraryApi.getSectionPreview(before.id, signal);
  signal.throwIfAborted();
  const current = preview.section;
  const lessons = new Map(current.lessons.map((lesson) => [lesson.id, lesson]));
  if (current.id !== before.id || current.gradeBand !== before.gradeBand || current.title !== before.title
    || current.status !== before.status || current.description !== before.description
    || lessons.size !== before.lessons.length || before.lessons.some((lesson) => !sameLesson(lesson, lessons.get(lesson.id)))) {
    throw changed();
  }
  return preview;
}

export function useRemovalPreview(section?: LibrarySection, visit?: string) {
  return useQuery({
    queryKey: teacherLibraryQueryKeys.removal(visit),
    enabled: !!section,
    queryFn: async ({ signal, client }) => {
      if (!section) throw changed();
      try {
        return await readPreview(section, signal);
      } catch (error) {
        if (!signal.aborted && isSectionChange(error)) {
          void client.invalidateQueries({ queryKey: teacherLibraryQueryKeys.all(), exact: true });
        }
        throw error;
      }
    },
    networkMode: 'always', retry: false, gcTime: 0, staleTime: 'static',
  });
}

export async function verifySectionForRemoval(before: LibrarySection, expectedRevision: string | undefined, signal: AbortSignal) {
  if (!expectedRevision) throw changed();
  const actual = await readPreview(before, signal);
  if (actual.revision !== expectedRevision) throw changed();
}
