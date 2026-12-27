import type { QueryClient } from '@tanstack/react-query';
import type { TeacherLibrary } from '@continuum/shared';
import { teacherLibraryQueryKeys } from '@/lib/query/keys';
import type { LibraryDeletion } from './teacher-library.api';

export function refreshAfterRemoval(client: QueryClient, target: LibraryDeletion) {
  const key = teacherLibraryQueryKeys.all();
  if (target.kind !== 'lesson' && target.kind !== 'section') {
    return client.invalidateQueries({ queryKey: key });
  }

  // Only the catalog survives this operation. A refresh of a deleted lesson would always return 404.
  const removed = target.kind === 'section' ? target.expectedIds : [target.id];
  client.setQueryData<TeacherLibrary>(key, (current) => current && ({
    gradeBands: current.gradeBands.map((band) => ({
      ...band,
      sections: target.kind === 'section'
        ? band.sections.filter((section) => section.id !== target.id)
        : band.sections.map((section) => ({
            ...section, lessons: section.lessons.filter((lesson) => lesson.id !== target.id),
          })),
    })),
  }));
  for (const id of removed) client.removeQueries({ queryKey: teacherLibraryQueryKeys.lesson(id), exact: true });
  return client.invalidateQueries({ queryKey: key, exact: true });
}
