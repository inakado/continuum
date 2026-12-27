import { assertWriteOnline } from '@/lib/api/write-outcome';
import { teacherLibraryQueryKeys } from '@/lib/query/keys';

// Refuse locally instead of resuming an old action when the connection returns.
export const libraryWrite = { networkMode: 'always', retry: false, onMutate: assertWriteOnline } as const;
export const uploadKey = (lessonId: string) => [...teacherLibraryQueryKeys.lesson(lessonId), 'upload'] as const;
